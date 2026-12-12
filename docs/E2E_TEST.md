# End-to-end manual test (all phases)

Do `docs/LOCAL_SETUP.md` first. You need three terminals: **A** `npm run dev`, **B** `stripe listen ...`, **C** free for commands.
Use a normal window for the main account and a **private window** for a second account when told.
Login: enter the email, then read the 6-digit code in terminal A (look for "DEV EMAIL"), or click the link printed there.
Stripe test cards: `4242 4242 4242 4242` (works), `4000 0000 0000 0259` (works, then the buyer disputes it = chargeback),
`4000 0000 0000 0077` (works and the money is available in your Stripe balance immediately). Any future expiry, any CVC.
To look at data: `npx prisma studio` (browser). Amounts below are exact; if yours differ, that is a bug.

## 0. Automated checks first
- [ ] `npm test` passes. `npm run typecheck` is clean. `npm run smoke` shows all PASS.

## 1. Phase 1-3: site, login, catalogue
- [ ] `/` shows Featured, New, Categories, Mobile Apps (only the $9.99 apps). Header and footer are there.
- [ ] `/browse?q=mail` finds only MailPilot. Category chips filter. Sort "Price" goes low to high. No mobile apps on `/browse`.
- [ ] `/deals/mailpilot`: images placeholder, features, $19.99 vs $299, "60-day money-back", 2 reviews (4.5 average).
- [ ] `/login` with `buyer1@example.com`: code works. Reusing the same code fails. 5 wrong guesses kill a code. A 6th code request within an hour says "Too many requests".
- [ ] Magic link from the terminal opens "Confirm login"; clicking the button logs in.
- [ ] `session` cookie is HttpOnly (browser dev tools → Application → Cookies).
- [ ] Price caps: `psql` → `UPDATE "Deal" SET price = 25;` fails (`deal_price_cap`). `UPDATE "Deal" SET price = 14.99 WHERE "isMobileApp";` fails (`deal_mobile_price`).

## 2. Phase 4: buying, coupon, money split
Log in as `buyer1`. Open `/deals/mailpilot`. Quantity **2**, coupon **TEST20**, Buy now, pay with `4242...`.
- [ ] You land on `/dashboard?paid=1`; the order appears with **2 license codes**. Terminal A shows the receipt email.
- [ ] Prisma Studio → **Order**: quantity 2, amountPaid **31.98** (39.98 less 20%), refundableUntil about 60 days ahead.
- [ ] **Payout** (4 rows for this order, all HELD): **7.00, 7.00, 7.00, 6.99** = **27.99** (70% of the full 39.98, not of 31.98). Due dates +30, +45, +60, +180 days.
- [ ] **AuditLog** `ORDER_CREATED`: `vendorCents` 2799, `affiliateCents` 0, `marketplaceCents` = 3198 − 2799 − card fee (small).
- [ ] Terminal B shows `checkout.session.completed` answered 200. Resend it (`stripe events resend EVT_ID`): **no second order**.
- [ ] Stock: `LicenseCode` rows for MailPilot with `assignedToOrderId` set increased by 2. Entering quantity larger than the stock is refused.

## 3. Affiliate (Phase 4 and 9)
- [ ] In a private window open `http://localhost:3000/?ref=CODE` where CODE is `buyer2`'s `affiliateCode` (Prisma Studio → User). Log in as **buyer1** there and buy MailPilot ×1 (no coupon).
- [ ] **AffiliateEarning**: amount **2.00** (10% of 19.99, rounded), status PENDING. **Payout** rows are still 3.50, 3.50, 3.50, 3.49 (affiliate comes out of the marketplace share).
- [ ] Log in as **buyer2**, open `/affiliate`: link shown, **Clicks = 1**, Sales 1, Pending $2.00. Clicks are counted by the browser (`AffiliateClickBeacon` posts to `/api/affiliate/click` after the page loads, so JavaScript must be on). Visiting the link again in the same window does not add a click.
- [ ] Buying with your own link creates no earning.

## 4. Phase 7: refund
- [ ] As buyer1 on `/dashboard`: click **Request refund** on the 1-quantity order → "Refund requested".
- [ ] Log in as `admin@example.com` → **Admin → Refunds**: the request is listed. **Approve refund** (fee 0).
- [ ] Order → **REFUNDED**. The order's 4 Payout rows → **DEDUCTED** with reason "Refund of order …". AffiliateEarning → **CANCELLED**. Stripe dashboard (test) shows the refund. `AuditLog` has `REFUND_APPROVED`.
- [ ] As the vendor (`vendor@example.com`) → `/vendor`: Deducted went up by 13.99, Held went down by 13.99, Total unchanged.
- [ ] Refund again with the same order: refused ("already REFUNDED").

## 5. Phase 7: chargeback
- [ ] As buyer1 buy MailPilot ×1 with card **`4000 0000 0000 0259`**. Wait up to a minute: terminal B shows `charge.dispute.created`.
- [ ] Order → **CHARGEBACK**; its 4 payouts → **DEDUCTED** ("Chargeback of order …"); `AuditLog` `CHARGEBACK_RECEIVED` (check `feeKnown`). Vendor dashboard shows 1 charged-back order.
- [ ] If the vendor had released payouts earlier for that order, the amount is taken from other HELD rows (section 9 covers released money).

## 6. Phase 5-7: vendor application → live
- [ ] Log in as a **new** email (e.g. `newvendor@example.com`) → `/sell` shows the terms (70/30, payout schedule, 90 days, 60 days, chargebacks, $19.99). **Apply now** → fill in company and product (product website `https://example.com`, a short honest description). Submit → "Received — review takes 24–48 hours."
- [ ] `/sell/applications` shows only a status word ("Submitted" then "In review" or "On hold"). No score, no "rejected".
- [ ] Prisma Studio → **Application**: `aiScore`, `aiReport`, `domainAgeDays` filled after about 30 seconds. With `example.com` (no pricing page) it likely lands in **ON_HOLD**; terminal A shows the polite on-hold email.
- [ ] Admin → queue → open the application. The AI report and "check manually" notes are visible. **Add note** works.
- [ ] **Approve** with price **25** → refused. Price **14.99** and original price 99, one feature per line → "Approved". A **DRAFT** deal exists.
- [ ] Deal page → **Go live** is disabled ("Not before …"). In Prisma Studio set the application's `submittedAt` to 2 days ago; reload. Go live still says **Upload license codes first**.
- [ ] Upload a CSV with 3 codes (one per line). Upload it again: "3 skipped". **Go live** → deal shows on `/browse`. `monitorUntil` is +15 days, `exclusiveUntil` +90 days; the application is **LIVE**.
- [ ] Mobile rule: an application with the mobile box ticked, 4 sales is refused; with 5 sales and an apple.com link it is accepted; approving it at 14.99 is refused (must be 9.99).
- [ ] Security: apply with product website `http://169.254.169.254/` → the check records the site as unreachable ("Blocked").

## 7. Phase 8: vendor dashboard
Log in as `vendor@example.com`.
- [ ] `/vendor`: cards **Total = Released + Held + Deducted + Forfeited**, and each equals the sum of the same status in the Payout table (compare with Prisma Studio).
- [ ] Deals table: sold counts and "Codes left"; **Manage** a deal → upload more codes → "Codes left" rises.
- [ ] Edit title and features → "Waiting for approval"; the public page is unchanged. Admin → **Edits**: approve → public page updates. Send another edit and **Decline** with a note → the vendor sees "Not approved (note)".
- [ ] `/vendor/deals/<id of a deal of another vendor>` → 404.

## 8. Phase 9: credit top-up
- [ ] As buyer1 buy **WriteWise AI** (the deal page shows "500 usage credits included"). The deal page now shows **Buy 500 more credits for $4.99**. A different account that does not own it does not see the button.
- [ ] Buy it with `4242...`. `/dashboard` → Credit top-ups lists it (not under purchases). Prisma Studio: **Order** (no license codes) + **CreditTopup** (500 credits) + 4 **Payout** rows: **0.87, 0.87, 0.87, 0.88** = **3.49** (70% of 4.99). `AuditLog`: `vendorCents` 349.
- [ ] Vendor dashboard → "Credit top-ups to apply" shows buyer1's 500 credits.
- [ ] Top-ups are refundable like purchases (Request refund → admin approves → payouts DEDUCTED).

## 9. Phase 9: payout job
- [ ] On Amplify the same jobs run through `POST /api/jobs/daily` (see `docs/AMPLIFY_DEPLOY.md`, section 8). Without the secret it must answer 401, and 503 if `JOB_SECRET` is unset. Locally the scripts below do the same work.
- [ ] `npm run daily -- --dry`: prints how many payouts are due. For the seeded demo sale you should see "skipped 1 (vendor has no payout account)".
- [ ] As the vendor: `/vendor` → **Set up payouts** → Stripe's test onboarding page (use Stripe's "use test data" / skip options) → back on `/vendor` with a message. `Vendor.payoutAccountId` is now set.
- [ ] Make sure your Stripe test balance has money: buy something once with `4000 0000 0000 0077`.
- [ ] `npm run daily`: "released 1 ($3.50)". Stripe dashboard (test) → Connect → Transfers shows $3.50 to the vendor. The Payout row is **RELEASED** with reason "Transferred to your payout account".
- [ ] Run `npm run daily` again: nothing more is released (no double transfer).
- [ ] Refund after release: refund an order whose first payout was released → the released amount is taken from the vendor's other HELD rows (new DEDUCTED rows; the total stays the same). If there is not enough held money, the admin sees a warning and the AuditLog shows `uncoveredCents`.
- [ ] Affiliate: in Prisma Studio move an order's `refundableUntil` to yesterday, run `npm run daily` → its AffiliateEarning becomes **PAYABLE**. (Paying affiliates out is manual in this MVP.)
- [ ] Monitoring: with the deal from section 6 live, `npm run daily` prints "Monitoring report" (terminal shows the admin email) listing the deal with days left, sales, refunds, chargebacks.

## 10. Phase 7: removals, blacklist, coupons
- [ ] Use a throwaway vendor with a sale. Admin → deal → **Remove** → "Exclusivity breach": **all** that vendor's HELD payouts → FORFEITED. "Other" without a note is refused.
- [ ] **Broken software** on a deal: deal removed, vendor **BLACKLISTED**, all their deals REMOVED, held payouts FORFEITED. The vendor can still open `/vendor` (history) but uploads and edits are refused, and they cannot apply again. `npm run daily` skips them.
- [ ] Admin → Coupons: create `SAVE50` (50%, max uses 1). Use it once → second use says fully used. **Expire now** a coupon → checkout says invalid/expired.
- [ ] Every admin action above has a row in **AuditLog**.

## 11. Access control
- [ ] Logged out: `/dashboard`, `/vendor`, `/admin`, `/affiliate`, `/sell/apply` go to `/login`.
- [ ] Buyer or vendor opening `/admin` or `/admin/refunds` → 404.
- [ ] A buyer cannot request a refund on someone else's order (404) or after `refundableUntil`.

## 12. Backups (server only)
- [ ] `./scripts/backup-db.sh` → a `.sql.gz` file appears in the S3 bucket. Restore it into an empty database once.
