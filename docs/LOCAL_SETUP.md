# Run it on a Mac or a fresh Ubuntu machine (local testing)

The current deploy target is AWS Amplify: see `docs/AMPLIFY_DEPLOY.md`. The old single-server guide is `DEPLOY.md` (legacy). This file is for testing on your own machine or a test EC2 box.

## 1. Install the tools

You need: **Node 22** (20.6 or newer works, 22 is what we test with), **PostgreSQL 15 or newer**, **Git**, and the **Stripe CLI**.

### Mac (Homebrew)
```bash
brew install node@22 postgresql@16 stripe/stripe-cli/stripe
brew link --overwrite node@22
brew services start postgresql@16
createdb lifetime_deals
```
Your database URL is then `postgresql://YOUR_MAC_USERNAME@localhost:5432/lifetime_deals?schema=public` (no password).

### Ubuntu 22.04 / 24.04
```bash
sudo apt update
sudo apt -y install postgresql postgresql-contrib git build-essential curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt -y install nodejs

# Stripe CLI
curl -s https://packages.stripe.dev/api/security/keypair/stripe-cli-gpg/public | gpg --dearmor | sudo tee /usr/share/keyrings/stripe.gpg >/dev/null
echo "deb [signed-by=/usr/share/keyrings/stripe.gpg] https://packages.stripe.dev/stripe-cli-debian-local stable main" | sudo tee /etc/apt/sources.list.d/stripe.list
sudo apt update && sudo apt -y install stripe

# Database
sudo -u postgres psql -c "CREATE USER lifetime WITH PASSWORD 'lifetime' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE lifetime_deals OWNER lifetime;"
```
Your database URL is then `postgresql://lifetime:lifetime@localhost:5432/lifetime_deals?schema=public`.
(`CREATEDB` lets Prisma create its temporary "shadow" database for `migrate dev`.)

## 2. Get the code and settings

```bash
git clone YOUR_REPO_URL lifetime-deals && cd lifetime-deals
cp .env.example .env
```
Edit `.env`:

| Variable | Local value | Notes |
|---|---|---|
| `DATABASE_URL` | see step 1 | required |
| `APP_URL` | `http://localhost:3000` | used in emailed links and Stripe redirects |
| `SESSION_SECRET` | `openssl rand -hex 32` | required, 32+ characters |
| `EMAIL_MODE` | `console` | prints login codes and receipts in the terminal. **Never in production** |
| `STRIPE_SECRET_KEY` | `sk_test_...` | Stripe dashboard (test mode) → Developers → API keys |
| `STRIPE_PUBLISHABLE_KEY` | `pk_test_...` | same page |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` | printed by `stripe listen` (step 5) |
| `AWS_REGION` | `us-east-1` | only needed for the AI check (Bedrock) |
| `BEDROCK_MODEL_ID` | empty or a model id | empty = AI review is skipped and flagged. The rest of the application check still runs |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | empty | only if you want to call Bedrock from your machine. If set, `EMAIL_MODE=console` still keeps email local |
| `SES_FROM_EMAIL`, `S3_BUCKET`, `BACKUP_BUCKET` | anything | not used locally |

## 3. Install, create the tables, load test data

```bash
npm install
npx prisma migrate dev --name init --create-only   # writes the migration, does not run it
npm run db:add-checks                              # adds the price caps ($19.99, $9.99 mobile, top-up cap) to it
npx prisma migrate dev                             # creates all tables
npx prisma db seed                                 # test data (see below)
```
The seed prints `OK:` lines proving the price caps work in the API and in the database. If you see `FAIL:`, the `db:add-checks` step was skipped.

**Seeded accounts** (no passwords; log in with the code printed in the terminal where `npm run dev` runs):

| Email | Role | What it has |
|---|---|---|
| `admin@example.com` | ADMIN | the admin panel at `/admin` |
| `vendor@example.com` | VENDOR | "Demo Software Co" with 8 live deals (6 software, 2 mobile), 20 license codes each |
| `buyer1@example.com` | BUYER | one demo purchase made 40 days ago (MailPilot) whose first payout is already due |
| `buyer2@example.com` | BUYER | used as the affiliate in the tests |

Also seeded: coupon `TEST20` (20% off), and a top-up pack on **WriteWise AI** (500 credits for $4.99).

## 4. Run the checks

```bash
npm test            # unit tests (money split, payouts, scoring, validation, CSV, deductions)
npm run typecheck   # TypeScript
npm run dev         # http://localhost:3000
```
Use `npm run dev` for manual testing. (`npm start` after a build uses secure cookies, which browsers refuse over plain `http://localhost`.)

## 5. Stripe webhook forwarding (second terminal)

```bash
stripe login
stripe listen --forward-to localhost:3000/api/webhooks/stripe \
  --events checkout.session.completed,charge.dispute.created
```
It prints `Ready! Your webhook signing secret is whsec_...`. Put that in `.env` as `STRIPE_WEBHOOK_SECRET` and **restart `npm run dev`**.

## 6. Smoke test (third terminal, app stopped or on another port)

```bash
npm run smoke
```
It starts its own copy of the app on port 3100, logs in as admin, vendor and buyer, and checks pages, redirects, API errors, the login rate limit, affiliate click counting (the browser beacon, not middleware), the daily job (dry run) and the database price cap. It prints `PASS` / `FAIL` per check and exits with code 1 if anything fails. It sends no real email and makes no payments.

## 7. Daily job and AI check by hand

Locally there is no scheduler and no PM2. Run the jobs yourself (they use `DATABASE_URL`):

```bash
npm run daily -- --dry    # shows what would happen
npm run daily             # does it
```

The AI check queue works the same way:

```bash
npm run ai-check -- --stuck   # checks submitted applications and requeues stuck ones
```

On Amplify the same logic runs behind `POST /api/jobs/daily` and `POST /api/jobs/ai-check`, called by a scheduler with `Authorization: Bearer $JOB_SECRET` (set `JOB_SECRET` in `.env` to try them locally with curl). See `docs/AMPLIFY_DEPLOY.md`, section 8.

Affiliate clicks are counted by the browser (a small component posts to `/api/affiliate/click`), not by middleware.
