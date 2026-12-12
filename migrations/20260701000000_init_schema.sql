-- Initial schema, equivalent to prisma/schema.prisma (hand-written, Prisma naming and defaults).
-- Ids (cuid) and updatedAt values are set by the app (Prisma), so those columns have no DB default.
-- Every table: row level security ON and no policies, no grants to anon/authenticated.
-- The server connects as amplify_admin through @aws-amplifygen3/db-js (owner, bypasses RLS),
-- so nothing here is reachable from the Data API / browser.

CREATE TYPE "Role" AS ENUM ('BUYER', 'VENDOR', 'ADMIN');
CREATE TYPE "VendorStatus" AS ENUM ('ACTIVE', 'BLACKLISTED');
CREATE TYPE "ApplicationStatus" AS ENUM ('SUBMITTED', 'AI_CHECKING', 'MANUAL_REVIEW', 'ON_HOLD', 'APPROVED', 'LIVE');
CREATE TYPE "DealStatus" AS ENUM ('DRAFT', 'LIVE', 'PAUSED', 'REMOVED');
CREATE TYPE "DealEditStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');
CREATE TYPE "OrderStatus" AS ENUM ('PAID', 'REFUNDED', 'CHARGEBACK');
CREATE TYPE "PayoutStatus" AS ENUM ('HELD', 'RELEASED', 'FORFEITED', 'DEDUCTED');

CREATE TABLE "User" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "name" TEXT,
  "role" "Role" NOT NULL DEFAULT 'BUYER',
  "affiliateCode" TEXT NOT NULL,
  "referredByUserId" TEXT,
  "isBlacklisted" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AffiliateClick" (
  "id" TEXT NOT NULL,
  "affiliateUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AffiliateClick_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LoginCode" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "used" BOOLEAN NOT NULL DEFAULT false,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LoginCode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Vendor" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "companyName" TEXT NOT NULL,
  "website" TEXT NOT NULL,
  "country" TEXT NOT NULL,
  "payoutAccountId" TEXT,
  "status" "VendorStatus" NOT NULL DEFAULT 'ACTIVE',
  "previousLaunchesCount" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Application" (
  "id" TEXT NOT NULL,
  "vendorId" TEXT NOT NULL,
  "productName" TEXT NOT NULL,
  "productUrl" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "isMobileApp" BOOLEAN NOT NULL DEFAULT false,
  "appStoreUrl" TEXT,
  "playStoreUrl" TEXT,
  "appSalesCount" INTEGER,
  "description" TEXT NOT NULL,
  "pricing" TEXT NOT NULL,
  "codesOrIntegration" TEXT NOT NULL,
  "demoLogin" TEXT,
  "status" "ApplicationStatus" NOT NULL DEFAULT 'SUBMITTED',
  "aiScore" INTEGER,
  "aiReport" JSONB,
  "domainAgeDays" INTEGER,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Deal" (
  "id" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "vendorId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "isMobileApp" BOOLEAN NOT NULL DEFAULT false,
  "price" DECIMAL(10,2) NOT NULL,
  "originalPrice" DECIMAL(10,2) NOT NULL,
  "features" TEXT[],
  "images" TEXT[],
  "status" "DealStatus" NOT NULL DEFAULT 'DRAFT',
  "liveAt" TIMESTAMP(3),
  "monitorUntil" TIMESTAMP(3),
  "exclusiveUntil" TIMESTAMP(3),
  "includesAiCredits" BOOLEAN NOT NULL DEFAULT false,
  "creditsIncluded" INTEGER,
  "topupCredits" INTEGER,
  "topupPrice" DECIMAL(10,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Deal_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DealEdit" (
  "id" TEXT NOT NULL,
  "dealId" TEXT NOT NULL,
  "vendorId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "features" TEXT[],
  "status" "DealEditStatus" NOT NULL DEFAULT 'PENDING',
  "adminNote" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DealEdit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LicenseCode" (
  "id" TEXT NOT NULL,
  "dealId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "assignedToOrderId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LicenseCode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Order" (
  "id" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  "dealId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "amountPaid" DECIMAL(10,2) NOT NULL,
  "couponId" TEXT,
  "affiliateUserId" TEXT,
  "stripePaymentId" TEXT,
  "status" "OrderStatus" NOT NULL DEFAULT 'PAID',
  "refundableUntil" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CreditTopup" (
  "id" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  "dealId" TEXT NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "credits" INTEGER NOT NULL,
  "stripePaymentId" TEXT,
  "orderId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreditTopup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Payout" (
  "id" TEXT NOT NULL,
  "vendorId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "dueDate" TIMESTAMP(3) NOT NULL,
  "status" "PayoutStatus" NOT NULL DEFAULT 'HELD',
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AffiliateEarning" (
  "id" TEXT NOT NULL,
  "affiliateUserId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AffiliateEarning_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Coupon" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "percentOff" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "maxUses" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Review" (
  "id" TEXT NOT NULL,
  "dealId" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "data" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- Unique indexes
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_affiliateCode_key" ON "User"("affiliateCode");
CREATE UNIQUE INDEX "Vendor_userId_key" ON "Vendor"("userId");
CREATE UNIQUE INDEX "Deal_applicationId_key" ON "Deal"("applicationId");
CREATE UNIQUE INDEX "Deal_slug_key" ON "Deal"("slug");
CREATE UNIQUE INDEX "LicenseCode_dealId_code_key" ON "LicenseCode"("dealId", "code");
CREATE UNIQUE INDEX "Order_stripePaymentId_key" ON "Order"("stripePaymentId");
CREATE UNIQUE INDEX "CreditTopup_stripePaymentId_key" ON "CreditTopup"("stripePaymentId");
CREATE UNIQUE INDEX "CreditTopup_orderId_key" ON "CreditTopup"("orderId");
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- Plain indexes
CREATE INDEX "AffiliateClick_affiliateUserId_idx" ON "AffiliateClick"("affiliateUserId");
CREATE INDEX "LoginCode_email_idx" ON "LoginCode"("email");
CREATE INDEX "Application_status_submittedAt_idx" ON "Application"("status", "submittedAt");
CREATE INDEX "Deal_status_category_idx" ON "Deal"("status", "category");
CREATE INDEX "DealEdit_dealId_status_idx" ON "DealEdit"("dealId", "status");
CREATE INDEX "Payout_status_dueDate_idx" ON "Payout"("status", "dueDate");
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- Foreign keys (Prisma default: required relation = RESTRICT, optional = SET NULL, update = CASCADE)
ALTER TABLE "User" ADD CONSTRAINT "User_referredByUserId_fkey" FOREIGN KEY ("referredByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AffiliateClick" ADD CONSTRAINT "AffiliateClick_affiliateUserId_fkey" FOREIGN KEY ("affiliateUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Vendor" ADD CONSTRAINT "Vendor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Application" ADD CONSTRAINT "Application_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DealEdit" ADD CONSTRAINT "DealEdit_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DealEdit" ADD CONSTRAINT "DealEdit_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LicenseCode" ADD CONSTRAINT "LicenseCode_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LicenseCode" ADD CONSTRAINT "LicenseCode_assignedToOrderId_fkey" FOREIGN KEY ("assignedToOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_affiliateUserId_fkey" FOREIGN KEY ("affiliateUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CreditTopup" ADD CONSTRAINT "CreditTopup_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreditTopup" ADD CONSTRAINT "CreditTopup_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreditTopup" ADD CONSTRAINT "CreditTopup_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AffiliateEarning" ADD CONSTRAINT "AffiliateEarning_affiliateUserId_fkey" FOREIGN KEY ("affiliateUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AffiliateEarning" ADD CONSTRAINT "AffiliateEarning_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row level security: ON for every table, no policies (server-only access as amplify_admin).
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AffiliateClick" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoginCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Vendor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Application" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Deal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DealEdit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LicenseCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CreditTopup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Payout" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AffiliateEarning" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Coupon" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Review" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
