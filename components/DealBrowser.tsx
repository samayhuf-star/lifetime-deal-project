import Link from "next/link";
import DealCard from "@/components/DealCard";
import { listCategories, listDeals, parseSort } from "@/lib/deals/queries";

type Props = {
  title: string;
  basePath: string; // "/browse" or "/mobile-apps"
  mobile: boolean;
  searchParams: { q?: string; category?: string; sort?: string };
};

/** Shared list page: search box, sort, category links, and the deal grid. */
export default async function DealBrowser({ title, basePath, mobile, searchParams }: Props) {
  const sort = parseSort(searchParams.sort);
  const q = searchParams.q?.trim() || undefined;
  const category = searchParams.category || undefined;

  const [deals, categories] = await Promise.all([
    listDeals({ mobile, q, category, sort }),
    listCategories(mobile),
  ]);

  /** Builds a link that keeps the current search/sort and changes the category. */
  const categoryHref = (name?: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (sort !== "new") p.set("sort", sort);
    if (name) p.set("category", name);
    const s = p.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">{title}</h1>

      <form method="GET" action={basePath} className="mb-6 flex flex-wrap gap-3">
        <input name="q" defaultValue={q} placeholder="Search deals…" className="min-w-0 flex-1 rounded border border-gray-300 px-3 py-2" />
        {category && <input type="hidden" name="category" value={category} />}
        <select name="sort" defaultValue={sort} className="rounded border border-gray-300 px-3 py-2">
          <option value="new">Newest</option>
          <option value="popular">Most popular</option>
          <option value="price">Price: low to high</option>
        </select>
        <button className="rounded bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">Search</button>
      </form>

      <div className="mb-6 flex flex-wrap gap-2 text-sm">
        <Link href={categoryHref()} className={`rounded-full border px-3 py-1 ${!category ? "bg-indigo-600 text-white" : "hover:bg-gray-50"}`}>
          All
        </Link>
        {categories.map((c) => (
          <Link key={c.name} href={categoryHref(c.name)}
            className={`rounded-full border px-3 py-1 ${category === c.name ? "bg-indigo-600 text-white" : "hover:bg-gray-50"}`}>
            {c.name} ({c.count})
          </Link>
        ))}
      </div>

      {deals.length === 0 ? (
        <p className="text-gray-500">No deals found.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {deals.map((d) => <DealCard key={d.id} deal={d} />)}
        </div>
      )}
    </section>
  );
}
