import Link from "next/link";
import { approveEditAction, declineEditAction } from "@/app/admin/actions";
import Flash, { ui } from "@/components/admin/Flash";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";

/** Vendor text changes waiting for approval, oldest first, shown next to the current text. */
export default async function EditsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const flash = await searchParams;
  const edits = await db.dealEdit.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { deal: true, vendor: { select: { companyName: true } } },
  });

  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Deal edits waiting for approval</h1>
      <Flash {...flash} />
      {edits.length === 0 ? <p className="text-gray-500">Nothing waiting.</p> : (
        <ul className="space-y-4">
          {edits.map((e) => (
            <li key={e.id} className={`${ui.box} space-y-3 text-sm`}>
              <p className="font-medium">
                <Link href={`/admin/deals/${e.dealId}`} className="text-indigo-600 hover:underline">{e.deal.title}</Link> · {e.vendor.companyName} · sent {e.createdAt.toLocaleString()}
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                <div><p className="mb-1 font-bold text-gray-500">Current</p><p>{e.deal.title}</p><ul className="list-disc pl-5">{e.deal.features.map((f) => <li key={f}>{f}</li>)}</ul></div>
                <div><p className="mb-1 font-bold">Proposed</p><p>{e.title}</p><ul className="list-disc pl-5">{e.features.map((f) => <li key={f}>{f}</li>)}</ul></div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <form action={approveEditAction}><input type="hidden" name="editId" value={e.id} /><button className={ui.primary}>Approve</button></form>
                <form action={declineEditAction} className="flex items-center gap-2">
                  <input type="hidden" name="editId" value={e.id} />
                  <input name="note" placeholder="Note for the vendor (optional)" className="w-64 rounded border border-gray-300 px-2 py-2" />
                  <button className={ui.secondary}>Decline</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
