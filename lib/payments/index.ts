import { StripeProvider } from "@/lib/payments/stripe";
import type { PaymentProvider } from "@/lib/payments/types";

export type { PaymentProvider, CheckoutInput, PaymentSucceeded, ChargebackOpened, PaymentEvent } from "@/lib/payments/types";

let provider: PaymentProvider | null = null;

/** Returns the payment provider in use. Change this one line to swap providers. */
export function getPaymentProvider(): PaymentProvider {
  if (!provider) provider = new StripeProvider();
  return provider;
}
