// Sample data for testing. Run with: npx prisma db seed
// Safe to run twice: existing deals (by slug) are skipped.
import { randomBytes } from "node:crypto";
import { BUSINESS } from "@/config/business";
import { db } from "@/lib/db";
import { createDeal } from "@/lib/deals/create";
import { slugify } from "@/lib/format";
import { buildPayoutSchedule, splitSale } from "@/lib/money/split";

type Seed = {
  title: string; category: string; price: number; originalPrice: number;
  features: string[]; mobile?: boolean; credits?: number;
};

const SEEDS: Seed[] = [
  { title: "MailPilot", category: "Email Marketing", price: 19.99, originalPrice: 299, features: ["Unlimited campaigns", "Drag-and-drop editor", "A/B testing"] },
  { title: "LinkTrackr", category: "Affiliate Tools", price: 14.99, originalPrice: 199, features: ["Link cloaking", "Click analytics", "Custom domains"] },
  { title: "SocialSched", category: "Social Media", price: 9.99, originalPrice: 120, features: ["Schedule to 6 networks", "Content calendar"] },
  { title: "PageForge", category: "Landing Pages", price: 19.99, originalPrice: 249, features: ["50 templates", "Popups", "Form builder"] },
  { title: "WriteWise AI", category: "AI Tools", price: 17.99, originalPrice: 359, features: ["Blog and ad copy generator", "Tone controls"], credits: 500 },
  { title: "SEOScout", category: "SEO", price: 12.99, originalPrice: 180, features: ["Keyword tracking", "Site audits"] },
  { title: "HabitLoop", category: "Productivity", price: 9.99, originalPrice: 59, mobile: true, features: ["Daily habit streaks", "Widgets"] },
  { title: "PhotoPolish", category: "Photo & Video", price: 9.99, originalPrice: 49, mobile: true, features: ["One-tap filters", "Batch edit"] },
];

/** Gets or creates a user by email (an existing user keeps their data, but the role is set). */
const user = (email: string, name: string, role: "BUYER" | "VENDOR" | "ADMIN") =>
  db.user.upsert({ where: { email }, update: { role }, create: { email, name, role } });

async function main() {
  // Test accounts. There are no passwords: log in with the emailed code (printed in the terminal when EMAIL_MODE=console).
  await user("admin@example.com", "Demo Admin", "ADMIN");
  const vendorUser = await user("vendor@example.com", "Demo Vendor", "VENDOR");
  const vendor = await db.vendor.upsert({
    where: { userId: vendorUser.id },
    update: {},
    create: { userId: vendorUser.id, companyName: "Demo Software Co", website: "https://example.com", country: "US", previousLaunchesCount: 2 },
  });
  const buyers = await Promise.all([
    user("buyer1@example.com", "Alex", "BUYER"),
    user("buyer2@example.com", "Sam", "BUYER"),
  ]);

  for (const s of SEEDS) {
    if (await db.deal.findUnique({ where: { slug: slugify(s.title) } })) continue;

    const application = await db.application.create({
      data: {
        vendorId: vendor.id, productName: s.title, productUrl: `https://example.com/${slugify(s.title)}`,
        category: s.category, isMobileApp: !!s.mobile,
        appStoreUrl: s.mobile ? "https://apps.apple.com/app/example" : null,
        appSalesCount: s.mobile ? 10 : null,
        description: `${s.title} demo product`, pricing: "Lifetime deal", codesOrIntegration: "Codes",
        status: "LIVE",
      },
    });
    const deal = await createDeal({
      applicationId: application.id, title: s.title, category: s.category, price: s.price,
      originalPrice: s.originalPrice, features: s.features,
      includesAiCredits: !!s.credits, creditsIncluded: s.credits ?? null,
    });
    // Seed shortcut: publish directly (the real go-live flow is built in Phase 7).
    const daysAgo = SEEDS.indexOf(s);
    await db.deal.update({ where: { id: deal.id }, data: { status: "LIVE", liveAt: new Date(Date.now() - daysAgo * 86400000) } });
    await db.review.create({ data: { dealId: deal.id, buyerId: buyers[0].id, rating: 5, text: "Great value for the price." } });
    await db.review.create({ data: { dealId: deal.id, buyerId: buyers[1].id, rating: 4, text: "Does what it says." } });
  }

  // Test license codes (20 per deal that has none) and a test coupon.
  for (const d of await db.deal.findMany({ select: { id: true, slug: true } })) {
    if ((await db.licenseCode.count({ where: { dealId: d.id } })) > 0) continue;
    await db.licenseCode.createMany({
      data: Array.from({ length: 20 }, () => ({
        dealId: d.id,
        code: `${d.slug.toUpperCase()}-${randomBytes(4).toString("hex").toUpperCase()}`,
      })),
    });
  }
  await db.coupon.upsert({ where: { code: "TEST20" }, update: {}, create: { code: "TEST20", percentOff: 20 } });

  // The AI deal sells one extra-credits pack: 500 credits for $4.99.
  await db.deal.updateMany({ where: { slug: "writewise-ai", topupCredits: null }, data: { topupCredits: 500, topupPrice: 4.99 } });

  // A demo sale made 40 days ago (no Stripe payment behind it), so the vendor dashboard and the
  // daily job have data: 4 payouts, the first one (day 30) is already due. It cannot be refunded through Stripe.
  const demoBuyer = buyers[0];
  if ((await db.order.count({ where: { buyerId: demoBuyer.id } })) === 0) {
    const deal = await db.deal.findUnique({ where: { slug: "mailpilot" } });
    if (deal) {
      const saleDate = new Date(Date.now() - 40 * 86400000);
      const order = await db.order.create({
        data: { buyerId: demoBuyer.id, dealId: deal.id, quantity: 1, amountPaid: 19.99, refundableUntil: new Date(saleDate.getTime() + BUSINESS.BUYER_REFUND_DAYS * 86400000), createdAt: saleDate },
      });
      const code = await db.licenseCode.findFirst({ where: { dealId: deal.id, assignedToOrderId: null } });
      if (code) await db.licenseCode.update({ where: { id: code.id }, data: { assignedToOrderId: order.id } });
      const split = splitSale({ listPriceCents: 1999, amountPaidCents: 1999, cardFeeCents: 88, hasAffiliate: false });
      await db.payout.createMany({
        data: buildPayoutSchedule(split.vendorCents, saleDate).map((p) => ({
          vendorId: deal.vendorId, orderId: order.id, amount: p.amountCents / 100, dueDate: p.dueDate,
        })),
      });
    }
  }

  // --- Price cap self-test ---
  const any = await db.deal.findFirst();
  if (any) {
    try {
      await createDeal({ applicationId: any.applicationId, title: "Too Expensive", category: "X", price: 25, originalPrice: 99, features: [] });
      console.log("FAIL: API accepted price 25");
    } catch (e) {
      console.log("OK: API rejected price 25 ->", (e as Error).message);
    }
    try {
      await db.deal.update({ where: { id: any.id }, data: { price: 25 } });
      console.log("FAIL: database accepted price 25 (did you run npm run db:add-checks?)");
    } catch {
      console.log("OK: database rejected price 25");
    }
    const mobileDeal = await db.deal.findFirst({ where: { isMobileApp: true } });
    if (mobileDeal) {
      try {
        await db.deal.update({ where: { id: mobileDeal.id }, data: { price: 14.99 } });
        console.log("FAIL: database accepted a mobile deal at 14.99");
      } catch {
        console.log("OK: database rejected a mobile deal at 14.99");
      }
    }
  }
}

main().finally(() => db.$disconnect());
