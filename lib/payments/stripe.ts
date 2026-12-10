import Stripe from "stripe";
import type { CheckoutInput, PaymentEvent, PaymentProvider } from "@/lib/payments/types";

/**
 * Stripe implementation. The buyer pays the platform's Stripe account.
 * Vendors are paid later by transfers (Phase 9), following the held-payout schedule.
 */
export class StripeProvider implements PaymentProvider {
  private client: Stripe;

  constructor() {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
    this.client = new Stripe(key);
  }

  /** Creates a Stripe Checkout page for one total amount. */
  async createCheckout(input: CheckoutInput) {
    const session = await this.client.checkout.sessions.create({
      mode: "payment",
      customer_email: input.buyerEmail,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: input.amountCents,
            product_data: { name: input.productName },
          },
        },
      ],
      metadata: input.metadata,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    });
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { url: session.url };
  }

  /** Stripe Connect transfer from the platform balance to the vendor's connected account (USD). */
  async transfer(input: { accountId: string; amountCents: number; idempotencyKey: string; metadata: Record<string, string> }): Promise<void> {
    await this.client.transfers.create(
      { amount: input.amountCents, currency: "usd", destination: input.accountId, metadata: input.metadata },
      { idempotencyKey: input.idempotencyKey }
    );
  }

  /** Creates a Stripe Connect Express account that can receive transfers. */
  async createPayoutAccount(input: { email: string; country: string | null }): Promise<{ accountId: string }> {
    const account = await this.client.accounts.create({
      type: "express",
      email: input.email,
      ...(input.country ? { country: input.country } : {}),
      capabilities: { transfers: { requested: true } },
    });
    return { accountId: account.id };
  }

  /** Stripe-hosted onboarding page for a connected account. */
  async createPayoutOnboardingUrl(input: { accountId: string; returnUrl: string; refreshUrl: string }): Promise<string> {
    const link = await this.client.accountLinks.create({
      account: input.accountId,
      type: "account_onboarding",
      return_url: input.returnUrl,
      refresh_url: input.refreshUrl,
    });
    return link.url;
  }

  /** Refunds the full payment. The idempotency key makes a repeated call return the same refund. */
  async refund(paymentId: string, idempotencyKey: string): Promise<void> {
    await this.client.refunds.create({ payment_intent: paymentId }, { idempotencyKey });
  }

  /** Verifies the Stripe signature and reads "checkout.session.completed" and "charge.dispute.created". */
  async parseWebhook(rawBody: string, signature: string | null): Promise<PaymentEvent | null> {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret || !signature) throw new Error("Missing webhook secret or signature");

    const event = this.client.webhooks.constructEvent(rawBody, signature, secret);

    if (event.type === "charge.dispute.created") {
      const dispute = event.data.object as Stripe.Dispute;
      const paymentId = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
      if (!paymentId) return null;
      const txs = dispute.balance_transactions ?? [];
      return {
        type: "chargeback.opened",
        paymentId,
        feeCents: txs.length > 0 ? txs.reduce((sum, t) => sum + t.fee, 0) : null,
      };
    }

    if (event.type !== "checkout.session.completed") return null;

    const session = event.data.object as Stripe.Checkout.Session;
    if (session.payment_status !== "paid" || typeof session.payment_intent !== "string") return null;

    return {
      type: "payment.succeeded",
      paymentId: session.payment_intent,
      amountPaidCents: session.amount_total ?? 0,
      cardFeeCents: await this.getFee(session.payment_intent),
      metadata: (session.metadata ?? {}) as Record<string, string>,
    };
  }

  /** Looks up the card fee Stripe charged for a payment. Null if it cannot be read. */
  private async getFee(paymentIntentId: string): Promise<number | null> {
    try {
      const pi = await this.client.paymentIntents.retrieve(paymentIntentId, {
        expand: ["latest_charge.balance_transaction"],
      });
      const charge = pi.latest_charge as Stripe.Charge | null;
      const tx = charge?.balance_transaction as Stripe.BalanceTransaction | null;
      return tx && typeof tx === "object" ? tx.fee : null;
    } catch {
      return null;
    }
  }
}
