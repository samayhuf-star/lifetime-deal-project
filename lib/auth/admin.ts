import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";

/**
 * Use at the top of every admin page AND every admin action.
 * Not logged in -> login page. Logged in but not ADMIN -> 404 (the admin area is not revealed).
 */
export async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") notFound();
  return user;
}
