import Link from "next/link";
import { BUSINESS } from "@/config/business";
import DealCard from "@/components/DealCard";
import { listCategories, listDeals } from "@/lib/deals/queries";

/** Small heading + "see all" link used above each section. */
function SectionHeader({ title, href }: { title: string; href: string }) {
  return (
    <div className="mb-4 flex items-baseline justify-between">
      <h2 className="text-2xl font-bold">{title}</h2>
      <Link href={href} className="text-sm text-indigo-600 hover:underline">See all</Link>
    </div>
  );
}

/**
 * Home page: featured, new, categories, Mobile Apps.
 * "Featured" = the most popular software deals (most orders, newest first on ties).
 */
export default async function HomePage() {
  const [featured, newest, categories, mobile] = await Promise.all([
    listDeals({ mobile: false, sort: "popular", take: 4 }),
    listDeals({ mobile: false, sort: "new", take: 4 }),
    listCategories(false),
    listDeals({ mobile: true, sort: "new", take: 4 }),
  ]);

  return (
    <>
      <section className="mx-auto max-w-6xl px-4 py-16 text-center">
        <h1 className="text-4xl font-bold sm:text-5xl">
          Software lifetime deals. Never above ${BUSINESS.MAX_DEAL_PRICE}.
        </h1>
        <p className="mt-4 text-lg text-gray-600">
          Pay once, use forever. {BUSINESS.BUYER_REFUND_DAYS}-day money-back guarantee.
        </p>
      </section>

      <div className="mx-auto max-w-6xl space-y-12 px-4 pb-16">
        <section>
          <SectionHeader title="Featured deals" href="/browse?sort=popular" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((d) => <DealCard key={d.id} deal={d} />)}
          </div>
          {featured.length === 0 && <p className="text-gray-500">No deals yet.</p>}
        </section>

        <section>
          <SectionHeader title="New deals" href="/browse" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {newest.map((d) => <DealCard key={d.id} deal={d} />)}
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-2xl font-bold">Categories</h2>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Link key={c.name} href={`/browse?category=${encodeURIComponent(c.name)}`}
                className="rounded-full border px-4 py-2 text-sm hover:bg-gray-50">
                {c.name} ({c.count})
              </Link>
            ))}
          </div>
        </section>

        <section>
          <SectionHeader title={`Mobile Apps — $${BUSINESS.MOBILE_APP_DEAL_PRICE} lifetime`} href="/mobile-apps" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {mobile.map((d) => <DealCard key={d.id} deal={d} />)}
          </div>
          {mobile.length === 0 && <p className="text-gray-500">No mobile app deals yet.</p>}
        </section>
      </div>
    </>
  );
}
