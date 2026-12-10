// The ONLY payment interface the rest of the app knows about.
// To swap Stripe for another provider, write a new class that implements PaymentProvider.

export type CheckoutInput = {
  buyerEmail: string;
  productName: string; // shown on the payment page
  amountCents: number; // total to charge
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>; // comes back to us in the webhook
};

/** Sent by the provider after a successful payment. */
export type PaymentSucceeded = {
  type: "payment.succeeded";
  paymentId: string; // unique id of the payment (used to avoid double processing)
  amountPaidCents: number;
  cardFeeCents: number | null; // null if the provider could not tell us
  metadata: Record<string, string>;
};

/** Sent when a buyer disputes a payment with their bank. */
export type ChargebackOpened = {
  type: "chargeback.opened";
  paymentId: string;
  feeCents: number | null; // dispute / alert fee charged to us, null if unknown
};

export type PaymentEvent = PaymentSucceeded | ChargebackOpened;

export interface PaymentProvider {
  /** Creates a hosted payment page and returns its URL. */
  createCheckout(input: CheckoutInput): Promise<{ url: string }>;
  /** Verifies a webhook call and turns it into our event. Returns null for events we ignore. Throws if the signature is bad. */
  parseWebhook(rawBody: string, signature: string | null): Promise<PaymentEvent | null>;
  /** Refunds a payment in full. Safe to call again with the same idempotencyKey. */
  refund(paymentId: string, idempotencyKey: string): Promise<void>;
  /** Sends money to a vendor's payout account. Safe to call again with the same idempotencyKey. */
  transfer(input: { accountId: string; amountCents: number; idempotencyKey: string; metadata: Record<string, string> }): Promise<void>;
  /** Creates a payout account for a vendor. `country` is a 2-letter code, or null to use the default. */
  createPayoutAccount(input: { email: string; country: string | null }): Promise<{ accountId: string }>;
  /** Returns a page where the vendor enters bank / identity details for their payout account. */
  createPayoutOnboardingUrl(input: { accountId: string; returnUrl: string; refreshUrl: string }): Promise<string>;
}
