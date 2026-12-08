// Mount only on authenticated integrated staging checkout, never public static demo.
// Server endpoint must enforce CSRF, ownership, independent assessment and sandbox mode.
export async function mountFundingCheckout({publishableKey,campaignId,csrfToken,form,paymentMount,expressMount,status,submit}) {
  if (!publishableKey.startsWith("pk_test_")) throw new Error("Sandbox publishable key required");
  submit.disabled=true;
  const response=await fetch("/api/funding/checkout",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json","X-CSRF-Token":csrfToken},body:JSON.stringify({campaignId})});
  if (!response.ok) throw new Error("Unable to initialize checkout");
  const {clientSecret,quote}=await response.json();
  if (!clientSecret || !quote) throw new Error("Incomplete checkout response");
  const stripe=window.Stripe(publishableKey);
  const checkout=stripe.initCheckoutElementsSdk({clientSecret:Promise.resolve(clientSecret)});
  const payment=checkout.createPaymentElement({layout:"accordion"});
  payment.mount(paymentMount);
  const result=await checkout.loadActions();
  if (result.type!=="success") throw new Error("Unable to load payment actions");
  let busy=false;
  async function confirm(expressCheckoutConfirmEvent) {
    if (busy) return;
    busy=true; submit.disabled=true; status.textContent="Confirming sandbox payment…";
    try {
      const result=await resultActions.confirm(expressCheckoutConfirmEvent?{expressCheckoutConfirmEvent}:{});
      if (result.type==="error") {status.textContent=result.error?.message||"Payment could not be confirmed.";return;}
      status.textContent="Payment submitted. Awaiting verified server confirmation.";
    } catch {status.textContent="Unable to confirm payment. Check status before retrying.";}
    finally {busy=false;submit.disabled=false;}
  }
  const resultActions=result.actions;
  if (expressMount) {
    const express=checkout.createExpressCheckoutElement();
    express.on("confirm",event=>confirm(event));
    express.mount(expressMount);
  }
  form.addEventListener("submit",event=>{event.preventDefault();confirm();});
  submit.disabled=false;
  return quote;
}
