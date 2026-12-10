import { NextResponse } from "next/server";
import { fulfillPaidOrder } from "@/lib/orders/fulfill";
import { handleChargeback } from "@/lib/orders/actions";
import { fulfillCreditTopup } from "@/lib/orders/credits";
import { getPaymentProvider } from "@/lib/payments";

/**
 * POST /api/webhooks/stripe
 * Stripe calls this after a payment. The raw body is needed to check the signature.
 * Bad signature -> 400. Our own failure -> 500 so Stripe retries (fulfilment is safe to repeat).
 */
export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("stripe-signature");

  let event;
  try {
    event = await getPaymentProvider().parseWebhook(rawBody, signature);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event) {
    try {
      if (event.type === "payment.succeeded") {
        if (event.metadata.kind === "credit_topup") await fulfillCreditTopup(event);
        else await fulfillPaidOrder(event);
      }
      else if (event.type === "chargeback.opened") await handleChargeback(event);
    } catch (err) {
      console.error("Order fulfilment failed", err);
      return NextResponse.json({ error: "Fulfilment failed" }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
