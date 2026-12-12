# Deploying to AWS Amplify (Gen 3)

This is the current deploy path. The old single-server guide is `DEPLOY.md` (legacy). Local testing is in `docs/LOCAL_SETUP.md`.

Everything below is run by you (Samay). Nothing here has been run for you: no AWS resource exists yet, and the code was written without being able to install packages, build, or reach AWS. Steps marked **UNVERIFIED** rest on the Amplify reference documents only. Pricing was not verified anywhere in this document.

## 0. Lockfile (do this first)

`amplify.jsonc` uses `"install": "npm install"` because the repo has no `package-lock.json`. On a machine with internet:

```bash
npm install
```

Then:
1. Commit the new `package-lock.json`.
2. In `package.json`, replace `"@aws-amplifygen3/db-js": "latest"` with the exact version that was installed (see `node_modules/@aws-amplifygen3/db-js/package.json`).
3. Change `deploy.install` in `amplify.jsonc` back to `"npm ci"`.
4. Run `npm run typecheck`, `npm test` and `npm run build`. None of these has been run on the Amplify changes (no package registry access when they were written), so expect to fix small things. Hold the launch until this and the scheduler (section 8) are done: until then payouts and queued AI checks do not run.

The price CHECK constraints are created by `migrations/`. `npm run db:add-checks` (`scripts/add-price-checks.mjs`) is only for the old Prisma-migrate databases. Do not run it on an Amplify database (it fails on duplicate constraint names).

## 1. Check your AWS credentials

```bash
aws amplifygen3 app list
```

If this fails, fix your AWS login first. Do not paste keys into the repo.

## 2. Create the app

```bash
aws amplifygen3 create --name lifetime-deals
```

`amplify.jsonc` already exists and is kept. It holds `deploy` (Next.js adapter, output `.amplify`) and `"backend": {}`, which turns on the managed Postgres database. The first deploy creates the database (the reference says this can take up to an hour) and applies every file in `migrations/` before the build:

- `20260701000000_init_schema.sql`: all tables, enums, indexes, row level security on.
- `20260701000100_deal_price_checks.sql`: the five price CHECK constraints (numbers must match `config/business.ts`; `lib/jobs/migrationNumbers.test.ts` checks this).

Applied migration files must never be edited. Put changes in a new file with a later timestamp. The migration SQL was written by hand and has not been run on a real Postgres, so the preview deploy (step 6) is its first test.

Next.js must be 15.5.15 or newer on 15.x (already set in `package.json`).

## 3. Variables and secrets

Amplify has no values in `amplify.jsonc`. Set them with the CLI. They take effect on the next deployment. Plain value:

```bash
aws amplifygen3 var set NAME value -e preview -e production
```

Secret (never pass the value as a command argument, so it stays out of shell history):

```bash
printf %s "$VALUE" | aws amplifygen3 var set NAME --secret -e preview -e production
```

Use test Stripe keys for `preview` and live keys for `production`.

| Name | Kind | Where it comes from | Used for |
|---|---|---|---|
| `APP_URL` | variable | The site URL printed by the deploy (set after the first preview deploy, then redeploy) | Magic links, Stripe redirects |
| `SESSION_SECRET` | secret | `openssl rand -hex 32` | Signs login sessions |
| `JOB_SECRET` | secret | `openssl rand -hex 32` | Protects the job routes (section 8) |
| `STRIPE_SECRET_KEY` | secret | Stripe dashboard | Payments, payouts |
| `STRIPE_WEBHOOK_SECRET` | secret | Stripe webhook endpoint page (section 7) | Verifies Stripe webhooks |
| `SES_FROM_EMAIL` | variable | A sender address verified in SES | From address of all emails |
| `SES_REGION` | variable (optional) | Region where the sender is verified | Overrides `AWS_REGION` for SES |
| `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY` | secrets (option B in section 5) | IAM user that may only send email | SES access without a role |
| `BEDROCK_REGION` | set by the Bedrock integration | Section 5 | Region for the AI check |
| `BEDROCK_MODEL_ID` | set by the Bedrock integration only when `--arn` is used | Section 5 | Model for the AI check |
| `AI_MODEL_ID` | variable (when not pinning with `--arn`) | An inference profile id from the Bedrock console | Model for the AI check |
| `AWS_REGION` | platform | Provided by the runtime if at all; the code falls back to it | Default region |
| `NODE_ENV` | platform | Set by Next.js | Dev versus production behaviour |

Do not set these on Amplify:
- `DATABASE_URL`: the database connection comes from the platform (`AMPLIFY_BACKEND_BRANCH_ARN` and related variables, read by `@aws-amplifygen3/db-js`). `DATABASE_URL` is only for local and the old EC2 server.
- `EMAIL_MODE`: `console` prints emails instead of sending them. Never in production.
- Names starting with `AMPLIFY_` (reserved by the platform).
- `STRIPE_PUBLISHABLE_KEY` appears in `.env.example` but no code reads it today.

Secrets are read server-side only. Never prefix a secret with `NEXT_PUBLIC_`.

Other names seen in `.env.example` (`S3_BUCKET`, `BACKUP_BUCKET`) are not read by the app code and are for the old EC2 scripts only.

## 4. Database access

The app connects through the `@aws-amplifygen3/db-js` package and `@prisma/adapter-pg` (see `lib/db.ts`) as the admin database user, which bypasses row level security. All tables have row level security on and no client-facing policies, because nothing reads the database except server code. Never run `prisma db push` or `prisma migrate dev` against it: the schema changes only through `migrations/`.

**UNVERIFIED:** the exact API of `db-js` and the adapter were taken from the reference text. If `lib/db.ts` fails at runtime on preview, that file is the first place to look.

## 5. Email (SES) and AI checks (Bedrock)

On Amplify the server code runs with a role limited to its connected integrations. Only three integration types are first-party: `dsql`, `s3`, `bedrock`. There is none for SES.

### SES, choose one

`lib/email.ts` uses the normal AWS credential chain, and (new) explicit keys when `SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY` are set.

- **Option A: custom integration.** `aws amplifygen3 integration connect custom --name ses --arn <arn>`. This works only if the environment is in `full` role-permissions mode (`aws amplifygen3 env edit --env preview --role-permissions-mode full`), which gives the server role broader access than the default `scoped` mode. The ARN is a label and grants nothing by itself, so you must also make sure the environment role is allowed `ses:SendEmail`. **Do not switch to full mode without deciding that you accept the wider permissions.**
- **Option B: SES-only IAM user keys (the code supports this today).** In IAM create a user whose only permission is sending through SES from your verified address, create an access key, and store both values as secrets named `SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY`. Rotate the key on a schedule. Keeps the environment in `scoped` mode.

Either way the sender (`SES_FROM_EMAIL`) must be verified in SES, and a new SES account starts in the sandbox, which only sends to verified addresses. Ask AWS for production access before launch.

### Bedrock

```bash
aws amplifygen3 integration connect bedrock --name lifetime_ai --app lifetime-deals --env preview --env production
```

This sets `BEDROCK_REGION`. Add `--arn <foundation-model or inference-profile arn>` to pin a model, which also sets `BEDROCK_MODEL_ID`. Without `--arn`, set `AI_MODEL_ID` yourself to an inference profile id. `lib/ai-checks/bedrock.ts` reads `BEDROCK_REGION` (falling back to `AWS_REGION`) and `BEDROCK_MODEL_ID` (falling back to `AI_MODEL_ID`). Some models need a one-time use-case form in the Bedrock console. The job route that calls the model needs the job secret, so the public cannot trigger it.

**UNVERIFIED:** whether the integration gives the server role `bedrock:InvokeModel` on the model you choose. Test the first AI check on preview.

## 6. Deploy preview first

```bash
aws amplifygen3 deploy
```

Preview is the default environment. Add `--logs` to stream the build log. Every deployment URL is public until access control is enabled, so do not put real customer data in preview.

Check on preview: the home page loads, you can log in (the login code email arrives, which proves SES), the smoke list in `docs/E2E_TEST.md`.

**Production needs your explicit go:**

```bash
aws amplifygen3 deploy -e production
```

A deploy applies new migrations before building. A failed build after a migration leaves the new schema in place under the old code, and a web rollback does not undo the database. Before a risky migration:

```bash
aws amplifygen3 db dump --env production --output-file <path outside the repo>
```

The dump contains customer data: keep it encrypted and delete it when done.

## 7. Stripe webhook

After the first deploy, take the site URL from the CLI output. In the Stripe dashboard add an endpoint at:

```
<site URL>/api/webhooks/stripe
```

Copy its signing secret into `STRIPE_WEBHOOK_SECRET` (secret, section 3), then redeploy so it takes effect. Do this separately for test mode (preview) and live mode (production).

## 8. Scheduled jobs (not created yet)

Amplify has no built-in scheduler, and this app needs two recurring jobs. Both are POST routes protected by `JOB_SECRET` (header `Authorization: Bearer <JOB_SECRET>`). Without the header they answer 401, and 503 if `JOB_SECRET` is not set.

| Job | Route | How often | What it does |
|---|---|---|---|
| AI check | `POST /api/jobs/ai-check` | about every minute | Re-queues checks stuck for too long and runs the AI check on submitted applications (a few per call) |
| Daily | `POST /api/jobs/daily` | once a day | Releases due vendor payouts, marks affiliate earnings payable, sends the monitoring report |

Rules for the caller:
- The daily route handles a limited number of payouts per call. Its JSON answer has `morePayouts`. While it is `true`, call again with `POST /api/jobs/daily?steps=payouts` until it is `false` (stop after about 50 calls as a safety cap). A payout whose transfer fails is marked and not retried for `PAYOUT_RETRY_AFTER_MINUTES` (6 h), so failures never block the payouts behind them, and a dry run always returns `false`. The first call (all steps) sends the monitoring email once, and the repeat calls do not.
- `?dry=1` shows what would happen without doing it.
- Calls are safe to repeat. Retry on a timeout or 5xx.

Planned design: **Amazon EventBridge Scheduler** with an API destination (HTTP POST to the route with the Bearer header, secret kept in the connection) or a small Lambda function that does the same and loops on `morePayouts`. The Lambda is the better fit for the daily job because of the loop. The AI check needs only one POST per call.

**None of these resources are created.** Creating them (schedules, API destination and connection, or Lambda and its role) is outside Amplify Hosting, costs money, and needs your approval first. Check pricing for each before you say yes (table in section 11).

Until a scheduler exists: submitted applications are still picked up by the best-effort check at submit time, but payouts are never released. You can run the jobs by hand with `curl -X POST -H "Authorization: Bearer $JOB_SECRET" <site URL>/api/jobs/daily?dry=1` (read the secret from your own password store, not from the repo).

## 9. First admin

Log in on the site once with your email so a user row exists. Then run, against the environment you want:

```bash
aws amplifygen3 db query --env preview "update \"User\" set role = 'ADMIN' where email = 'you@example.com'"
```

Check the table name with `aws amplifygen3 db inspect` first (Prisma model names are used as table names in the migration). `npm run make-admin` is the local and EC2 equivalent and also writes an audit log row; the one-line query does not. **UNVERIFIED** against a real database.

## 10. Rollback, backup, limits

- Site rollback: `aws amplifygen3 rollback --env production`. This does not roll back the database.
- Database: Amplify keeps automated backups (retention is a setting per environment, `--backup-retention-days` on `env edit` or `backend.database` in `amplify.jsonc`). `aws amplifygen3 backend restore-window` shows the restorable range and `aws amplifygen3 backend restore --restore-to-time <ISO 8601 time>` copies production at that time into a new branch. Production itself is unchanged and no deployment uses the new branch, so switching over is a manual decision. This replaces `scripts/backup-db.sh`. Take a `db dump` before risky migrations (section 6).
- Free plan: an unused backend is paused after 7 days without use, and a backend that uses up its monthly compute hours is paused too. A paused backend serves no requests, so payouts and the AI checks stop until `aws amplifygen3 backend resume`. For a live marketplace with scheduled payouts, check your plan's limits on the Amplify pricing page before launch. Their values were not verified here.
- `branch list`, `branch delete` and `app delete` remove data for good. Do not run them without a fresh dump.

## 11. AWS resources beyond Amplify Hosting

Pricing was **not** verified and no numbers are given. Check each service's pricing page before approving it.

| Resource | Purpose | Created by | Cost basis to check |
|---|---|---|---|
| Managed Postgres backend | All data | `backend: {}` in `amplify.jsonc`, on first deploy | Plan limits, capacity units, storage, backup retention |
| Amazon SES | Login codes, receipts, monitoring email | You (identity and production access request) | Per message sent |
| IAM user for SES (option B) | SES access with scoped keys | You | No direct charge, key rotation is your job |
| Amazon Bedrock | AI review of vendor applications | `integration connect bedrock` | Per input and output token for the chosen model |
| EventBridge Scheduler | Calls the job routes | Not created | Per invocation |
| EventBridge API destination and connection, or a Lambda function and role | Delivers the POST with the Bearer secret | Not created | Per request or per invocation and duration |
| Domain, certificate | Custom domain | Not set up | Domain registration and DNS |

## 12. Runtime limits and how the design respects them

| Limit | Where | Design |
|---|---|---|
| About 25 s per response | Server routes | Job routes stop starting new work after `JOBS.TIME_BUDGET_MS` (12 s; a payout transaction is capped at 10 s inside a call) and take a bounded batch (`PAYOUTS_PER_CALL`, `AI_CHECKS_PER_CALL` in `config/business.ts`). The caller repeats while `morePayouts` is true. One slow AI check can still overrun, and the stuck-check recovery requeues it after `AI_STUCK_MINUTES`. |
| About 10 s | Middleware | Middleware only sets cookies. It no longer calls `fetch`, and there is no `waitUntil`. |
| About 6 MB request body | Server routes | Uploads must stay under it. Large files need a pre-signed upload to S3, which this app does not do yet. Check the vendor upload routes before launch. |
| No background work after the response | Server routes | Applications are saved as `SUBMITTED` and the ai-check job picks them up. The submit-time check is best effort only. |
| Database login token expires | `lib/db.ts` | The Prisma client is rebuilt every `DB_CLIENT_MAX_AGE_MINUTES`. |

Affiliate clicks are counted by a small browser component (`components/AffiliateClickBeacon.tsx`) that posts to `/api/affiliate/click` once per new referral code. Visitors without JavaScript, including most crawlers, are not counted.
