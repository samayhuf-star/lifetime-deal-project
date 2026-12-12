-- Price rules enforced in the database. The numbers MUST equal config/business.ts:
--   MAX_DEAL_PRICE = 19.99, MOBILE_APP_DEAL_PRICE = 9.99
-- lib/jobs/migrationNumbers.test.ts fails if they drift apart. Same SQL as scripts/add-price-checks.mjs.
ALTER TABLE "Deal" ADD CONSTRAINT "deal_topup_price_cap" CHECK ("topupPrice" IS NULL OR ("topupPrice" > 0 AND "topupPrice" <= 19.99));
ALTER TABLE "Deal" ADD CONSTRAINT "deal_topup_pair" CHECK (("topupPrice" IS NULL) = ("topupCredits" IS NULL));
ALTER TABLE "Deal" ADD CONSTRAINT "deal_price_cap" CHECK ("price" > 0 AND "price" <= 19.99);
ALTER TABLE "Deal" ADD CONSTRAINT "deal_original_price_positive" CHECK ("originalPrice" > 0);
ALTER TABLE "Deal" ADD CONSTRAINT "deal_mobile_price" CHECK (NOT "isMobileApp" OR "price" = 9.99);
