import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { slugify } from "@/lib/format";
import { validateDealPrice } from "@/lib/deals/validate";

export type NewDealInput = {
  applicationId: string;
  title: string;
  category: string;
  price: number;
  originalPrice: number;
  features: string[];
  images?: string[];
  includesAiCredits?: boolean;
  creditsIncluded?: number | null;
  topupCredits?: number | null; // optional extra-credits pack (AI deals only). Set both topup fields or neither.
  topupPrice?: number | null;
};

/**
 * The ONLY way code should create a deal. Validates the price first
 * (throws an Error with a clear message if not allowed), then saves it as DRAFT.
 * Whether the deal is mobile comes from the linked Application.
 * The slug is made unique ("my-tool", "my-tool-2", ...). Pass `client` to run inside a transaction.
 */
export async function createDeal(input: NewDealInput, client: Prisma.TransactionClient = db) {
  const application = await client.application.findUnique({ where: { id: input.applicationId } });
  if (!application) throw new Error("Application not found.");

  const priceError = validateDealPrice(input.price, application.isMobileApp);
  if (priceError) throw new Error(priceError);
  if (!(input.originalPrice > 0)) throw new Error("Original price must be greater than 0.");

  // Optional top-up pack: both fields or none, only for AI deals, and the price obeys the same cap.
  const hasTopup = input.topupCredits != null || input.topupPrice != null;
  if (hasTopup) {
    if (!input.includesAiCredits) throw new Error("Credit top-ups are only for AI deals.");
    if (!Number.isInteger(input.topupCredits) || (input.topupCredits as number) < 1 || input.topupPrice == null) {
      throw new Error("Enter both the top-up credits (whole number) and the top-up price.");
    }
    const topupError = validateDealPrice(input.topupPrice, false);
    if (topupError) throw new Error(`Top-up: ${topupError}`);
  }

  const base = slugify(input.title) || "deal";
  let slug = base;
  for (let n = 2; await client.deal.findUnique({ where: { slug } }); n++) slug = `${base}-${n}`;

  return client.deal.create({
    data: {
      applicationId: application.id,
      vendorId: application.vendorId,
      title: input.title,
      slug,
      category: input.category,
      isMobileApp: application.isMobileApp,
      price: input.price,
      originalPrice: input.originalPrice,
      features: input.features,
      images: input.images ?? [],
      includesAiCredits: input.includesAiCredits ?? false,
      creditsIncluded: input.creditsIncluded ?? null,
      topupCredits: hasTopup ? input.topupCredits : null,
      topupPrice: hasTopup ? input.topupPrice : null,
    },
  });
}
