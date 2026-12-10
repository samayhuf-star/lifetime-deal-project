import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";

/** All deals, newest first. */
export default async function AdminDealsPage() {
  await requireAdmin();
  const deals = await db.deal.findMany({
    orderBy: { createdAt: "desc" },
    include: { vendor: { select: { companyName: true } } },
  });
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Deals</h1>
      <table className="w-full text-left text-sm">
        <thead className="border-b text-gray-500"><tr><th className="py-2">Title</th><th>Vendor</th><th>Price</th><th>Status</th><th /></tr></thead>
        <tbody>
          {deals.map((d) => (
            <tr key={d.id} className="border-b">
              <td className="py-2 font-medium">{d.title}</td>
              <td>{d.vendor.companyName}</td>
              <td>{formatPrice(d.price)}</td>
              <td>{d.status}</td>
              <td><Link href={`/admin/deals/${d.id}`} className="text-indigo-600 hover:underline">Open</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
