import Link from "next/link";
import { BUSINESS } from "@/config/business";

/** Site footer with links and the refund promise (number comes from config). */
export default function Footer() {
  return (
    <footer className="border-t border-gray-200 bg-gray-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-gray-600 sm:flex-row sm:justify-between">
        <p>© {new Date().getFullYear()} LifetimeDeals. All deals ${BUSINESS.MAX_DEAL_PRICE} or less.</p>
        <div className="flex gap-4">
          <Link href="/browse" className="hover:text-indigo-600">Browse</Link>
          <Link href="/mobile-apps" className="hover:text-indigo-600">Mobile Apps</Link>
          <Link href="/sell" className="hover:text-indigo-600">Sell your software</Link>
        </div>
        <p>{BUSINESS.BUYER_REFUND_DAYS}-day money-back guarantee</p>
      </div>
    </footer>
  );
}
