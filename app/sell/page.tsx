import Link from "next/link";
import { BUSINESS } from "@/config/business";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** "Sell your software" page: explains the terms. Every number comes from config/business.ts. */
export default function SellPage() {
  const schedule = BUSINESS.PAYOUT_SCHEDULE;
  const last = schedule[schedule.length - 1];

  return (
    <section className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-4xl font-bold">Sell your software on LifetimeDeals</h1>
      <p className="mt-3 text-lg text-gray-600">
        Reach marketers and affiliates who buy lifetime deals. No upfront cost, no hidden fees.
      </p>

      <h2 className="mb-3 mt-10 text-2xl font-bold">The terms</h2>
      <ul className="space-y-4">
        <li>
          <b>{pct(BUSINESS.VENDOR_SHARE)} / {pct(BUSINESS.MARKETPLACE_COMMISSION)} split.</b> You receive {pct(BUSINESS.VENDOR_SHARE)} of every
          sale. We keep {pct(BUSINESS.MARKETPLACE_COMMISSION)}. You pay nothing else. Coupons and card fees come out of our share, never yours.
          The same split applies to credit top-ups for AI tools.
        </li>
        <li>
          <b>Price cap of ${BUSINESS.MAX_DEAL_PRICE.toFixed(2)}.</b> Every deal costs ${BUSINESS.MAX_DEAL_PRICE.toFixed(2)} or less.
          Mobile app deals are ${BUSINESS.MOBILE_APP_DEAL_PRICE.toFixed(2)} and need at least {BUSINESS.MOBILE_APP_MIN_SALES} sales in the app store.
        </li>
        <li>
          <b>Payout schedule.</b> Your {pct(BUSINESS.VENDOR_SHARE)} is released in instalments after each sale:
          <ul className="mt-2 list-disc pl-6">
            {schedule.map((s) => (
              <li key={s.afterDays}>
                {s.percent}% after {s.afterDays} days{s === last ? " (held as a reserve)" : ""}
              </li>
            ))}
          </ul>
        </li>
        <li>
          <b>{BUSINESS.BUYER_REFUND_DAYS}-day buyer refunds.</b> Buyers can ask for their money back for {BUSINESS.BUYER_REFUND_DAYS} days.
          Refunded sales are taken from your held money for that sale.
        </li>
        <li>
          <b>Chargebacks.</b> Chargebacks, and any refund or chargeback fees, are deducted from your held money
          (unpaid instalments and the reserve).
        </li>
        <li>
          <b>{BUSINESS.EXCLUSIVITY_DAYS}-day exclusivity.</b> For {BUSINESS.EXCLUSIVITY_DAYS} days after your deal goes live you
          must not sell the same deal anywhere else. If you do, the deal is removed and your held money is forfeited.
        </li>
        <li>
          <b>Quality.</b> Your product is monitored for {BUSINESS.POST_LAUNCH_MONITOR_DAYS} days after launch. If the software
          breaks, the deal is unpublished and your account is blacklisted.
        </li>
        <li>
          <b>AI tools</b> must give buyers real usage credits.
        </li>
        <li>
          <b>Review.</b> Every application is checked. This takes {BUSINESS.REVIEW_MIN_HOURS}–{BUSINESS.REVIEW_MAX_HOURS} hours,
          and no deal goes live instantly. Your product website should be at least {Math.round(BUSINESS.MIN_DOMAIN_AGE_DAYS / 30)} months old.
        </li>
      </ul>

      <div className="mt-10 flex gap-4">
        <Link href="/sell/apply" className="rounded bg-indigo-600 px-6 py-3 font-medium text-white hover:bg-indigo-700">
          Apply now
        </Link>
        <Link href="/sell/applications" className="rounded border border-gray-300 px-6 py-3 font-medium hover:bg-gray-50">
          My applications
        </Link>
      </div>
    </section>
  );
}
