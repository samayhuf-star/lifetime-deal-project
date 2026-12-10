import { redirect } from "next/navigation";
import ApplicationForm from "@/components/ApplicationForm";
import { BUSINESS } from "@/config/business";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";

/** Application page. Needs a login; company details are asked only the first time. */
export default async function ApplyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const vendor = await db.vendor.findUnique({ where: { userId: user.id } });
  if (vendor?.status === "BLACKLISTED") {
    return <section className="mx-auto max-w-2xl px-4 py-10">You cannot submit applications.</section>;
  }

  return (
    <section className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">Apply to sell your software</h1>
      <ApplicationForm
        needsVendor={!vendor}
        minSales={BUSINESS.MOBILE_APP_MIN_SALES}
        reviewMinHours={BUSINESS.REVIEW_MIN_HOURS}
        reviewMaxHours={BUSINESS.REVIEW_MAX_HOURS}
      />
    </section>
  );
}
