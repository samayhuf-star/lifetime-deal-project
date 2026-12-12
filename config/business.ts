/**
 * ALL business numbers live here. Never hard-code them anywhere else.
 * Import with: import { BUSINESS } from "@/config/business";
 */
export const BUSINESS = {
  MAX_DEAL_PRICE: 19.99, // hard cap, enforce in DB + API + UI
  MOBILE_APP_DEAL_PRICE: 9.99,
  MARKETPLACE_COMMISSION: 0.3, // marketplace keeps 30%
  VENDOR_SHARE: 0.7, // vendor gets 70% — vendor pays NOTHING else
  AFFILIATE_SHARE: 0.1, // 10% of sale price, paid OUT OF the marketplace's 30%
  CREDIT_TOPUP_COMMISSION: 0.3, // 30% on AI credit top-ups too
  BUYER_REFUND_DAYS: 60,
  EXCLUSIVITY_DAYS: 90,
  MIN_DOMAIN_AGE_DAYS: 90, // product domain registered >= 3 months
  REVIEW_MIN_HOURS: 24, // never publish instantly
  REVIEW_MAX_HOURS: 48,
  POST_LAUNCH_MONITOR_DAYS: 15,
  MOBILE_APP_MIN_SALES: 5,
  // AI checks (Phase 6). PASS score is from your spec. The WEIGHTS are MY PROPOSAL (they add up to 100): please review.
  AI_PASS_SCORE: 70, // >= this goes to MANUAL_REVIEW, below goes to ON_HOLD
  CHECK_TIMEOUT_MS: 10000, // technical limit for each website request
  AI_SCORE_WEIGHTS: {
    DOMAIN_AGE: 25, // domain old enough
    SITE_UP: 5,
    HTTPS: 5,
    PRICING_PAGE: 5,
    PRIVACY_PAGE: 5,
    TERMS_PAGE: 5,
    REAL_SOFTWARE: 12, // Bedrock: is it real software
    HONEST_DESCRIPTION: 9, // Bedrock: is the description honest
    NO_RED_FLAGS: 9, // Bedrock: no scam / copied product / adult / illegal
    DEMO_LOGIN: 5, // demo login given and the page loads
    PREVIOUS_LAUNCHES: 10, // vendor has 1+ previous launches
    AI_CREDITS: 5, // not an AI tool, or it states real included credits
  },
  // Checkout (Phase 4)
  AFFILIATE_COOKIE_DAYS: 30,
  AFFILIATE_CLICK_NOTE_SECONDS: 60, // how long the "count this click" note lives (the browser sends it right away)
  MIN_CARD_CHARGE: 0.5, // Stripe's own minimum card payment (USD), not a business choice
  // Login (Phase 2)
  LOGIN_CODE_EXPIRY_MINUTES: 10,
  LOGIN_REQUESTS_PER_HOUR: 5, // per email
  LOGIN_MAX_WRONG_ATTEMPTS: 5, // per code, then the code is dead (approved)
  SESSION_DAYS: 30, // approved
  // Vendor payout schedule — % of vendor's 70%, released N days after the sale
  PAYOUT_SCHEDULE: [
    { percent: 25, afterDays: 30 },
    { percent: 25, afterDays: 45 },
    { percent: 25, afterDays: 60 },
    { percent: 25, afterDays: 180 }, // final 25% = reserve, held 6 months
  ],
  // Scheduled jobs (called over HTTP by an external scheduler, see docs/AMPLIFY_DEPLOY.md).
  // Serverless requests are cut off after about 25 s, so each call does a bounded amount of work
  // and tells the caller if more is left. The scheduler calls again until nothing is left.
  JOBS: {
    TIME_BUDGET_MS: 12000, // stop starting new work after this long inside one call (leaves room for the last item to finish before the ~25 s cutoff)
    PAYOUT_TX_TIMEOUT_MS_BOUNDED: 10000, // transaction timeout for one payout inside an HTTP call (12 s + 10 s stays under 25 s)
    PAYOUT_TX_TIMEOUT_MS: 30000, // transaction timeout for one payout in `npm run daily` (no request cutoff)
    PAYOUT_RETRY_AFTER_MINUTES: 360, // a payout whose transfer failed is not retried before this many minutes pass, so it cannot block those behind it
    PAYOUTS_PER_CALL: 20, // payouts released per HTTP call (each is a Stripe transfer + DB transaction)
    PAYOUTS_PER_SCRIPT_RUN: 500, // payouts released per `npm run daily` (no time limit there)
    AI_CHECKS_PER_CALL: 2, // applications checked per HTTP call (each check fetches the vendor's site + Bedrock)
    AI_QUEUE_WAIT_MINUTES: 1, // a SUBMITTED application waits this long before the queue job picks it up
    AI_STUCK_MINUTES: 10, // AI_CHECKING for longer than this means the check died: back to SUBMITTED
  },
  // Database connection (Amplify): the sign-in token behind the connection expires within an hour,
  // so the Prisma client is rebuilt this often.
  DB_CLIENT_MAX_AGE_MINUTES: 10,
};
