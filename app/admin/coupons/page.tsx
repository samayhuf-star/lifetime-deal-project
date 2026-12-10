import { createCouponAction, expireCouponAction } from "@/app/admin/actions";
import Flash, { ui } from "@/components/admin/Flash";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";

/** Create and expire coupons. Coupon cost always comes out of the marketplace's share. */
export default async function CouponsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const flash = await searchParams;
  const coupons = await db.coupon.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { orders: true } } } });
  const now = new Date();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Coupons</h1>
      <Flash {...flash} />
      <form action={createCouponAction} className={`${ui.box} grid gap-3 md:grid-cols-5`}>
        <input name="code" required placeholder="CODE" className={ui.input} />
        <input name="percentOff" required inputMode="numeric" placeholder="% off (1-100)" className={ui.input} />
        <input name="expiresAt" type="date" className={ui.input} title="Expiry (optional)" />
        <input name="maxUses" inputMode="numeric" placeholder="Max uses (optional)" className={ui.input} />
        <button className={ui.primary}>Create</button>
      </form>

      <table className="w-full text-left text-sm">
        <thead className="border-b text-gray-500"><tr><th className="py-2">Code</th><th>% off</th><th>Used</th><th>Expires</th><th /></tr></thead>
        <tbody>
          {coupons.map((c) => {
            const expired = c.expiresAt !== null && c.expiresAt < now;
            return (
              <tr key={c.id} className="border-b">
                <td className="py-2 font-mono">{c.code}</td>
                <td>{c.percentOff}%</td>
                <td>{c._count.orders}{c.maxUses ? ` / ${c.maxUses}` : ""}</td>
                <td>{c.expiresAt ? c.expiresAt.toLocaleDateString() : "never"}{expired ? " (expired)" : ""}</td>
                <td>
                  {!expired && (
                    <form action={expireCouponAction}><input type="hidden" name="couponId" value={c.id} /><button className={ui.secondary}>Expire now</button></form>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
