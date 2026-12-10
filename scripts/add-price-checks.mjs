// Adds the database CHECK constraints for deal prices to the NEWEST Prisma migration.
// Numbers are read from config/business.ts so they are defined in ONE place only.
// It is safe to run more than once: constraints that already exist in any migration are skipped.
//
// Fresh setup:
//   npx prisma migrate dev --name init --create-only
//   npm run db:add-checks
//   npx prisma migrate dev
//
// Existing database (after pulling the isMobileApp change):
//   npx prisma migrate dev --name deal_is_mobile --create-only
//   npm run db:add-checks
//   npx prisma migrate dev
import { readFileSync, readdirSync, appendFileSync } from "node:fs";
import { join } from "node:path";

/** Reads a numeric value (e.g. MAX_DEAL_PRICE) out of config/business.ts. */
function readConfigNumber(name) {
  const text = readFileSync("config/business.ts", "utf8");
  const match = text.match(new RegExp(`${name}:\\s*([0-9.]+)`));
  if (!match) throw new Error(`Could not find ${name} in config/business.ts`);
  return Number(match[1]);
}

const max = readConfigNumber("MAX_DEAL_PRICE");
const mobile = readConfigNumber("MOBILE_APP_DEAL_PRICE");
if (!(mobile <= max)) throw new Error("MOBILE_APP_DEAL_PRICE must not exceed MAX_DEAL_PRICE");

// All migration folders, oldest first.
const dirs = readdirSync("prisma/migrations", { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
if (dirs.length === 0) throw new Error("No migration found. Run the --create-only command first.");

const files = dirs.map((d) => join("prisma/migrations", d, "migration.sql"));
const allSql = files.map((f) => readFileSync(f, "utf8")).join("\n");
const newest = files[files.length - 1];

// Each block: [constraint name, SQL to add it].
const blocks = [
  [
    "deal_topup_price_cap",
    `ALTER TABLE "Deal" ADD CONSTRAINT "deal_topup_price_cap" CHECK ("topupPrice" IS NULL OR ("topupPrice" > 0 AND "topupPrice" <= ${max}));
ALTER TABLE "Deal" ADD CONSTRAINT "deal_topup_pair" CHECK (("topupPrice" IS NULL) = ("topupCredits" IS NULL));`,
  ],
  [
    "deal_price_cap",
    `ALTER TABLE "Deal" ADD CONSTRAINT "deal_price_cap" CHECK ("price" > 0 AND "price" <= ${max});
ALTER TABLE "Deal" ADD CONSTRAINT "deal_original_price_positive" CHECK ("originalPrice" > 0);`,
  ],
  [
    "deal_mobile_price",
    `-- Copy the mobile flag from each deal's application (for deals that existed before the column).
UPDATE "Deal" d SET "isMobileApp" = a."isMobileApp" FROM "Application" a WHERE d."applicationId" = a."id";
ALTER TABLE "Deal" ADD CONSTRAINT "deal_mobile_price" CHECK (NOT "isMobileApp" OR "price" = ${mobile});`,
  ],
];

let added = 0;
for (const [name, sql] of blocks) {
  if (allSql.includes(name)) continue;
  appendFileSync(newest, `\n-- Enforced in the database (values from config/business.ts)\n${sql}\n`);
  console.log(`Added ${name} to ${newest}`);
  added++;
}
if (added === 0) console.log("All price checks already present. Nothing to do.");
