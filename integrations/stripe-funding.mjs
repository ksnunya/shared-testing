// Sandbox-only checkout domain adapter. Inject official Stripe SDK and durable store.
// No API credentials, public endpoints or production activation in this module.
export function fundingQuote(principal) {
  if (!Number.isSafeInteger(principal) || principal < 50 || principal > 99999999) throw new RangeError("Invalid USD principal in cents");
  const fee = Math.floor((principal * 1086 + 5000) / 10000);
  return { principal, fee, total: principal + fee, currency: "usd" };
}
export function assertSandboxKey(key) {
  if (!/^(sk|rk)_test_/.test(key || "")) throw new Error("Sandbox key required");
}
export function sessionParameters(order, returnOrigin, taxEnabled) {
  if (typeof taxEnabled !== "boolean") throw new Error("Explicit tax policy required");
  const origin = new URL(returnOrigin);
  if (origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "localhost")) throw new Error("Secure return origin required");
  if (!order.id || !order.campaignId || !order.developerId) throw new Error("Invalid order");
  const q = fundingQuote(order.principal);
  const items = [["Tester compensation budget",q.principal],["Shared Testing fee",q.fee]];
  return { mode:"payment", ui_mode:"elements", currency:"usd",
    line_items:items.map(([name,unit_amount])=>({quantity:1,price_data:{currency:"usd",unit_amount,product_data:{name}}})),
    automatic_tax:{enabled:taxEnabled}, adaptive_pricing:{enabled:false},
    client_reference_id:order.id, metadata:{funding_order_id:order.id,campaign_id:order.campaignId},
    return_url:origin.origin+"/funding-return?session_id={CHECKOUT_SESSION_ID}" };
}
// Store must atomically reserve exactly one immutable order per campaign funding version,
// authenticate developer ownership and independent assessment, and prevent funding twice.
export async function createSandboxCheckout({stripe,store,actor,campaignId,returnOrigin,taxEnabled}) {
  if (actor?.role !== "developer" || !actor.id) throw new Error("Forbidden");
  const order = await store.reserveEligibleFundingOrder({campaignId,developerId:actor.id});
  if (!order || order.developerId !== actor.id || order.campaignId !== campaignId || order.status !== "awaiting_payment") throw new Error("Campaign not eligible");
  const params = sessionParameters(order,returnOrigin,taxEnabled);
  const session = await stripe.checkout.sessions.create(params,{idempotencyKey:"st-funding-"+order.id});
  if (session.livemode !== false || !session.client_secret || session.currency !== "usd") throw new Error("Unexpected checkout session");
  await store.bindSession(order.id,session.id);
  return {clientSecret:session.client_secret,quote:fundingQuote(order.principal)};
}
// Called only with verified Stripe webhook event. Store applies event and ledger changes
// in one transaction, uniquely constrained by event ID AND funding order/session ID.
export function classifyFundingEvent(event, order) {
  if (event.livemode !== false) throw new Error("Live event rejected");
  const types=["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired"];
  if (!types.includes(event.type)) return null;
  const s=event.data.object, q=fundingQuote(order.principal);
  if (s.livemode !== false || s.id!==order.sessionId || s.metadata?.funding_order_id!==order.id || s.metadata?.campaign_id!==order.campaignId || s.currency!=="usd" || s.amount_subtotal!==q.total) throw new Error("Checkout mismatch");
  if (s.amount_total!==q.total+(s.total_details?.amount_tax??0) || (s.total_details?.amount_discount??0)!==0 || (s.total_details?.amount_shipping??0)!==0) throw new Error("Checkout total mismatch");
  const status=s.payment_status==="paid" && (event.type==="checkout.session.completed"||event.type==="checkout.session.async_payment_succeeded")?"paid":event.type==="checkout.session.async_payment_failed"?"failed":event.type==="checkout.session.expired"?"expired":"pending";
  return {eventId:event.id,sessionId:s.id,orderId:order.id,status,principal:q.principal,fee:q.fee,tax:s.total_details?.amount_tax??0,total:s.amount_total};
}
export async function handleSandboxWebhook({stripe,store,rawBody,signature,webhookSecret}) {
  if (!webhookSecret || !signature) throw new Error("Missing signature configuration");
  const event=stripe.webhooks.constructEvent(rawBody,signature,webhookSecret);
  if (event.livemode !== false) throw new Error("Live event rejected");
  if (!["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired"].includes(event.type)) return {ignored:true};
  const order=await store.findFundingOrderBySession(event.data.object.id);
  if (!order) throw new Error("Unknown session; retry after order binding");
  const change=classifyFundingEvent(event,order);
  // Store MUST never downgrade a paid order on late/duplicate events; record principal and fee once.
  return store.applyFundingEventAtomically(change);
}
