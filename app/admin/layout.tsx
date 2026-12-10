import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";

/** Admin area layout: blocks everyone who is not an ADMIN and shows the admin menu. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <nav className="mb-8 flex flex-wrap gap-5 border-b border-gray-200 pb-3 text-sm font-medium">
        <Link href="/admin" className="hover:text-indigo-600">Applications</Link>
        <Link href="/admin/deals" className="hover:text-indigo-600">Deals</Link>
        <Link href="/admin/edits" className="hover:text-indigo-600">Edits</Link>
        <Link href="/admin/refunds" className="hover:text-indigo-600">Refunds</Link>
        <Link href="/admin/vendors" className="hover:text-indigo-600">Vendors</Link>
        <Link href="/admin/coupons" className="hover:text-indigo-600">Coupons</Link>
      </nav>
      {children}
    </div>
  );
}
