import Link from "next/link";
import { discountPercent, formatPrice } from "@/lib/format";

type Props = {
  deal: {
    slug: string;
    title: string;
    category: string;
    price: unknown;
    originalPrice: unknown;
    images: string[];
  };
};

/** A small card for lists: image, title, category, price vs original price. */
export default function DealCard({ deal }: Props) {
  const off = discountPercent(deal.price, deal.originalPrice);
  return (
    <Link href={`/deals/${deal.slug}`} className="block overflow-hidden rounded-lg border border-gray-200 hover:shadow-md">
      {deal.images[0] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={deal.images[0]} alt={deal.title} className="h-36 w-full object-cover" />
      ) : (
        <div className="flex h-36 items-center justify-center bg-gradient-to-br from-indigo-100 to-indigo-200 text-3xl font-bold text-indigo-400">
          {deal.title.charAt(0)}
        </div>
      )}
      <div className="p-4">
        <p className="text-xs uppercase tracking-wide text-gray-500">{deal.category}</p>
        <h3 className="mt-1 font-semibold">{deal.title}</h3>
        <p className="mt-2 flex items-baseline gap-2">
          <span className="text-lg font-bold text-indigo-600">{formatPrice(deal.price)}</span>
          <span className="text-sm text-gray-400 line-through">{formatPrice(deal.originalPrice)}</span>
          {off > 0 && <span className="text-xs font-medium text-green-600">{off}% off</span>}
        </p>
      </div>
    </Link>
  );
}
