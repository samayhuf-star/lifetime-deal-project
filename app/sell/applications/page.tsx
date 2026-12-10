import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { vendorStatusLabel } from "@/lib/applications/status";

/**
 * The vendor's own applications and their status.
 * The query selects fields one by one, so aiScore and aiReport can never leak here.
 */
export default async function MyApplicationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const applications = await db.application.findMany({
    where: { vendor: { userId: user.id } },
    orderBy: { submittedAt: "desc" },
    select: { id: true, productName: true, submittedAt: true, status: true },
  });

  return (
    <section className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-bold">Your applications</h1>
        <Link href="/sell/apply" className="rounded bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">New application</Link>
      </div>
      {applications.length === 0 ? (
        <p className="text-gray-500">No applications yet.</p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded border border-gray-200">
          {applications.map((a) => (
            <li key={a.id} className="flex items-center justify-between p-4">
              <div>
                <p className="font-medium">{a.productName}</p>
                <p className="text-sm text-gray-500">Submitted {a.submittedAt.toLocaleDateString()}</p>
              </div>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-medium">{vendorStatusLabel(a.status)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
