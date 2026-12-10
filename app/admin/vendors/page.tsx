import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";

/** All vendors. */
export default async function VendorsPage() {
  await requireAdmin();
  const vendors = await db.vendor.findMany({
    orderBy: { createdAt: "desc" },
    include: { user: { select: { email: true } }, _count: { select: { deals: true } } },
  });
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Vendors</h1>
      <table className="w-full text-left text-sm">
        <thead className="border-b text-gray-500"><tr><th className="py-2">Company</th><th>Email</th><th>Status</th><th>Deals</th><th /></tr></thead>
        <tbody>
          {vendors.map((v) => (
            <tr key={v.id} className="border-b">
              <td className="py-2 font-medium">{v.companyName}</td>
              <td>{v.user.email}</td>
              <td>{v.status}</td>
              <td>{v._count.deals}</td>
              <td><Link href={`/admin/vendors/${v.id}`} className="text-indigo-600 hover:underline">Open</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
