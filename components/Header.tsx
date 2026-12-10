import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";

/** Site header: logo, main navigation, and Login or the user's email + Log out. */
export default async function Header() {
  const user = await getCurrentUser();

  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Link href="/" className="text-xl font-bold text-indigo-600">
          LifetimeDeals
        </Link>
        <nav className="flex items-center gap-6 text-sm font-medium text-gray-700">
          <Link href="/browse" className="hover:text-indigo-600">Browse</Link>
          <Link href="/mobile-apps" className="hover:text-indigo-600">Mobile Apps</Link>
          <Link href="/sell" className="hover:text-indigo-600">Sell your software</Link>
          {user ? (
            <form action="/api/auth/logout" method="POST" className="flex items-center gap-3">
              {user.role === "ADMIN" && <Link href="/admin" className="hover:text-indigo-600">Admin</Link>}
              {user.role === "VENDOR" && <Link href="/vendor" className="hover:text-indigo-600">Vendor dashboard</Link>}
              <Link href="/dashboard" className="hover:text-indigo-600">My purchases</Link>
              <Link href="/affiliate" className="hover:text-indigo-600">Affiliate</Link>
              <span className="text-gray-500">{user.email}</span>
              <button className="rounded border border-gray-300 px-4 py-2 hover:bg-gray-50">Log out</button>
            </form>
          ) : (
            <Link href="/login" className="rounded bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">
              Login
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
