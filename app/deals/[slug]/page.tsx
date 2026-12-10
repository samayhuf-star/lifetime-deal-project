import { notFound } from "next/navigation";
import { BUSINESS } from "@/config/business";
import BuyBox from "@/components/BuyBox";
import TopupButton from "@/components/TopupButton";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { discountPercent, formatPrice } from "@/lib/format";
import { getLiveDealBySlug } from "@/lib/deals/queries";

/** Deal page: images, features, price, what you get, refund note, reviews, Buy button. */
export default async function DealPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const deal = await getLiveDealBySlug(slug);
  if (!deal) notFound();

  const off = discountPercent(deal.price, deal.originalPrice);
  const available = await db.licenseCode.count({ where: { dealId: deal.id, assignedToOrderId: null } });
  // The top-up button is only shown to buyers who own this deal.
  const user = await getCurrentUser();
  const ownsDeal = user
    ? (await db.order.count({ where: { buyerId: user.id, dealId: deal.id, status: "PAID", creditTopup: null } })) > 0
    : false;
  const average = deal.reviews.length
    ? deal.reviews.reduce((sum, r) => sum + r.rating, 0) / deal.reviews.length
    : null;

  return (
    <section className="mx-auto grid max-w-6xl gap-10 px-4 py-10 lg:grid-cols-3">
      <div className="space-y-8 lg:col-span-2">
        <div>
          <p className="text-sm uppercase tracking-wide text-gray-500">
            {deal.category}{deal.isMobileApp ? " · Mobile app" : ""} · by {deal.vendor.companyName}
          </p>
          <h1 className="mt-1 text-3xl font-bold">{deal.title}</h1>
          {average !== null && (
            <p className="mt-1 text-sm text-gray-600">★ {average.toFixed(1)} ({deal.reviews.length} reviews)</p>
          )}
        </div>

        {deal.images.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {deal.images.map((src) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={src} alt={deal.title} className="w-full rounded border border-gray-200" />
            ))}
          </div>
        ) : (
          <div className="flex h-56 items-center justify-center rounded bg-gradient-to-br from-indigo-100 to-indigo-200 text-6xl font-bold text-indigo-400">
            {deal.title.charAt(0)}
          </div>
        )}

        <div>
          <h2 className="mb-2 text-xl font-bold">Features</h2>
          <ul className="list-disc space-y-1 pl-5">
            {deal.features.map((f) => <li key={f}>{f}</li>)}
          </ul>
        </div>

        <div>
          <h2 className="mb-2 text-xl font-bold">Reviews</h2>
          {deal.reviews.length === 0 ? (
            <p className="text-gray-500">No reviews yet.</p>
          ) : (
            <ul className="space-y-4">
              {deal.reviews.map((r) => (
                <li key={r.id} className="rounded border border-gray-200 p-4">
                  <p className="text-sm font-medium">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)} · {r.buyer.name ?? "Buyer"}</p>
                  <p className="mt-1 text-gray-700">{r.text}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <aside className="h-fit space-y-4 rounded-lg border border-gray-200 p-6 lg:sticky lg:top-6">
        <p className="flex items-baseline gap-2">
          <span className="text-4xl font-bold text-indigo-600">{formatPrice(deal.price)}</span>
          <span className="text-gray-400 line-through">{formatPrice(deal.originalPrice)}</span>
          {off > 0 && <span className="text-sm font-medium text-green-600">{off}% off</span>}
        </p>
        <p className="text-sm text-gray-600">One-time payment. Lifetime access.</p>

        <BuyBox dealId={deal.id} available={available} />

        {deal.includesAiCredits && deal.topupCredits && deal.topupPrice && ownsDeal && (
          <TopupButton dealId={deal.id} label={`Buy ${deal.topupCredits.toLocaleString()} more credits for ${formatPrice(deal.topupPrice)}`} />
        )}

        <div>
          <h2 className="mb-1 font-bold">What you get</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
            <li>Lifetime access, license code sent by email and in your account</li>
            {deal.includesAiCredits && deal.creditsIncluded && (
              <li>{deal.creditsIncluded.toLocaleString()} usage credits included</li>
            )}
            <li>Buy more than once to stack codes</li>
          </ul>
        </div>

        <p className="rounded bg-green-50 p-3 text-sm text-green-800">
          {BUSINESS.BUYER_REFUND_DAYS}-day money-back guarantee.
        </p>
      </aside>
    </section>
  );
}
