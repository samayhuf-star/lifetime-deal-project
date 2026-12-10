import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export type SortKey = "new" | "popular" | "price";

/** Turns a sort key into a Prisma ordering. Unknown values fall back to "new". */
function orderFor(sort: SortKey): Prisma.DealOrderByWithRelationInput[] {
  if (sort === "popular") return [{ orders: { _count: "desc" } }, { liveAt: "desc" }];
  if (sort === "price") return [{ price: "asc" }, { liveAt: "desc" }];
  return [{ liveAt: "desc" }];
}

/** Parses the ?sort= value safely. */
export function parseSort(value: string | undefined): SortKey {
  return value === "popular" || value === "price" ? value : "new";
}

/**
 * Lists LIVE deals. `mobile` picks the Mobile Apps section (true) or software (false).
 * Optional filters: category, and a search text matched against title and category.
 */
export async function listDeals(opts: {
  mobile: boolean;
  category?: string;
  q?: string;
  sort?: SortKey;
  take?: number;
}) {
  const where: Prisma.DealWhereInput = {
    status: "LIVE",
    isMobileApp: opts.mobile,
    ...(opts.category ? { category: opts.category } : {}),
    ...(opts.q
      ? {
          OR: [
            { title: { contains: opts.q, mode: "insensitive" } },
            { category: { contains: opts.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  return db.deal.findMany({ where, orderBy: orderFor(opts.sort ?? "new"), take: opts.take });
}

/** Categories that have at least one LIVE deal, with counts. */
export async function listCategories(mobile: boolean) {
  const rows = await db.deal.groupBy({
    by: ["category"],
    where: { status: "LIVE", isMobileApp: mobile },
    _count: { _all: true },
    orderBy: { category: "asc" },
  });
  return rows.map((r) => ({ name: r.category, count: r._count._all }));
}

/** One LIVE deal by slug (with reviews and the vendor's company name), or null. */
export async function getLiveDealBySlug(slug: string) {
  return db.deal.findFirst({
    where: { slug, status: "LIVE" },
    include: {
      application: { select: { isMobileApp: true, appStoreUrl: true, playStoreUrl: true } },
      vendor: { select: { companyName: true } },
      reviews: { orderBy: { createdAt: "desc" }, include: { buyer: { select: { name: true } } } },
    },
  });
}
