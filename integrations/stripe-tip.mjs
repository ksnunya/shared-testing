// Sandbox tip adapter. Never charges from a public preview.
// Inject an official sandbox Stripe SDK and durable, authenticated store.
export function validateTipAmount(amount) {
  if (!Number.isSafeInteger(amount) || amount < 50 || amount > 99999999) throw new RangeError("Invalid USD tip amount");
  return amount;
}
export async function createSandboxTip({stripe,store,actor,campaignId,amount,requestId,taxEnabled}) {
  if (actor?.role !== "developer" || !actor.id) throw new Error("Forbidden");
  validateTipAmount(amount);
  if (!requestId || typeof taxEnabled !== "boolean") throw new Error("Missing tip confirmation configuration");
  // Store verifies successful closed campaign, shared publication, developer ownership,
  // verified Stripe Customer mapping, and immutable request ID/amount.
  const order=await store.reserveEligibleTip({developerId:actor.id,campaignId,amount,requestId});
  if (!order?.id || order.developerId!==actor.id || order.campaignId!==campaignId || order.amount!==amount || !order.customerId || order.status!=="awaiting_confirmation") throw new Error("Tip not eligible");
  // Return an unconfirmed intent only when the configured tax policy permits direct PaymentIntents.
  // Otherwise route through Checkout with Stripe Tax. Do not silently skip required tax.
  if(taxEnabled) throw new Error("Use tax-enabled tip Checkout flow");
  const intent=await stripe.paymentIntents.create({
    amount,currency:"usd",customer:order.customerId,
    description:"Shared Testing host tip",
    automatic_payment_methods:{enabled:true},
    metadata:{transaction_type:"tip",tip_order_id:order.id,campaign_id:campaignId}
  },{idempotencyKey:"st-tip-"+order.id});
  if(intent.livemode!==false || !intent.client_secret || intent.amount!==amount || intent.customer!==order.customerId) throw new Error("Unexpected sandbox tip intent");
  await store.bindTipIntent(order.id,intent.id);
  return {clientSecret:intent.client_secret,amount,currency:"usd"};
}
export function classifyTipEvent(event,order) {
  if(event.livemode!==false) throw new Error("Live event rejected");
  if(!["payment_intent.succeeded","payment_intent.payment_failed","payment_intent.processing","payment_intent.canceled"].includes(event.type))return null;
  const p=event.data.object;
  if(p.livemode!==false || p.id!==order.intentId || p.metadata?.transaction_type!=="tip" || p.metadata?.tip_order_id!==order.id || p.metadata?.campaign_id!==order.campaignId || p.customer!==order.customerId || p.currency!=="usd" || p.amount!==order.amount)throw new Error("Tip mismatch");
  const status=event.type==="payment_intent.succeeded"?"paid":event.type==="payment_intent.processing"?"pending":event.type==="payment_intent.canceled"?"canceled":"failed";
  if(status==="paid"&&(p.status!=="succeeded"||p.amount_received!==order.amount))throw new Error("Unconfirmed tip");
  return {eventId:event.id,orderId:order.id,intentId:p.id,transactionType:"tip",status,amount:order.amount};
}
// Caller verifies raw webhook signature. Store applies result atomically and idempotently,
// separately from campaign funds, never downgrading an already-paid tip.
