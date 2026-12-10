import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";

/** Application queue: everything waiting for a decision, oldest first. */
export default async function AdminQueuePage() {
  await requireAdmin();
  const apps = await db.application.findMany({
    where: { status: { in: ["SUBMITTED", "AI_CHECKING", "MANUAL_REVIEW", "ON_HOLD"] } },
    orderBy: { submittedAt: "asc" },
    include: { vendor: { select: { companyName: true } } },
  });
  const hoursOld = (d: Date) => Math.floor((Date.now() - d.getTime()) / 3_600_000);

  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Application queue (oldest first)</h1>
      {apps.length === 0 ? (
        <p className="text-gray-500">Nothing waiting.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-gray-500">
            <tr><th className="py-2">Product</th><th>Vendor</th><th>Status</th><th>AI score</th><th>Age</th><th /></tr>
          </thead>
          <tbody>
            {apps.map((a) => (
              <tr key={a.id} className="border-b">
                <td className="py-2 font-medium">{a.productName}{a.isMobileApp ? " (mobile)" : ""}</td>
                <td>{a.vendor.companyName}</td>
                <td>{a.status}</td>
                <td>{a.aiScore ?? "–"}</td>
                <td>{hoursOld(a.submittedAt)}h</td>
                <td><Link href={`/admin/applications/${a.id}`} className="text-indigo-600 hover:underline">Open</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
