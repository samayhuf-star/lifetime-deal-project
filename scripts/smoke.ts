// Smoke test: starts the app, logs in as the seeded admin / vendor / buyer, and hits the key
// pages and API routes. Run it on a machine with Postgres set up and the seed loaded:
//   npx prisma db seed
//   npm run smoke          (uses the production build if you ran `npm run build`, otherwise `next dev`)
// It prints PASS/FAIL for each check and exits with code 1 if anything failed.
// It never sends real emails (EMAIL_MODE=console) and never touches Stripe unless STRIPE_SECRET_KEY is set
// (then it only creates a checkout page, no payment is made).
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { markAffiliateEarningsPayable } from "@/lib/jobs/affiliate";
import { releaseDuePayouts } from "@/lib/payouts/release";
import { db } from "@/lib/db";

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let serverLog = ""; // everything the app prints (we read login codes from it)
let failures = 0;

/** Prints one result line and counts failures. */
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n        ${detail}` : ""}`);
}

type Res = { status: number; text: string; location: string | null; cookies: string[] };

/** One HTTP request to the app (redirects are NOT followed, so we can check them). */
async function http(path: string, opts: { method?: string; body?: unknown; cookie?: string } = {}): Promise<Res> {
  const res = await fetch(BASE + path, {
    method: opts.method ?? "GET",
    redirect: "manual",
    headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.body ? { "content-type": "application/json" } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, text: await res.text(), location: res.headers.get("location"), cookies: res.headers.getSetCookie() };
}

/** True if the response sends a logged-out visitor to the login page. */
const toLogin = (r: Res) =>
  ([301, 302, 303, 307, 308].includes(r.status) && (r.location ?? "").includes("/login")) || r.text.includes("NEXT_REDIRECT;replace;/login");

/** Starts the Next.js server as a child process and waits until it answers. */
async function startServer(): Promise<ChildProcess> {
  const mode = existsSync(".next/BUILD_ID") ? "start" : "dev";
  console.log(`Starting app with "next ${mode}" on port ${PORT} ...`);
  const secret = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32 ? process.env.SESSION_SECRET : randomBytes(32).toString("hex");
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", mode, "-p", String(PORT)], {
    env: { ...process.env, APP_URL: BASE, EMAIL_MODE: "console", AWS_ACCESS_KEY_ID: "", SESSION_SECRET: secret },
    detached: true,
  });
  child.stdout?.on("data", (d) => (serverLog += d));
  child.stderr?.on("data", (d) => (serverLog += d));

  for (let i = 0; i < 180; i++) {
    try {
      const r = await fetch(BASE + "/login");
      if (r.status < 500) return child;
    } catch {
      /* not up yet */
    }
    if (child.exitCode !== null) throw new Error(`Server exited early:\n${serverLog.slice(-2000)}`);
    await sleep(1000);
  }
  throw new Error(`Server did not start in 3 minutes:\n${serverLog.slice(-2000)}`);
}

/** Logs in with the emailed code (read from the server's own output) and returns the session cookie. */
async function login(email: string): Promise<string> {
  await db.loginCode.deleteMany({ where: { email } }); // reset the 5-per-hour limit for this test account
  const from = serverLog.length;
  const req = await http("/api/auth/request", { method: "POST", body: { email } });
  if (req.status !== 200) throw new Error(`Login request for ${email} gave ${req.status}: ${req.text}`);

  let code = "";
  for (let i = 0; i < 100 && !code; i++) {
    const found = [...serverLog.slice(from).matchAll(/To: (\S+)[\s\S]*?Your login code is (\d{6})/g)].filter((m) => m[1] === email).pop();
    if (found) code = found[2];
    else await sleep(100);
  }
  if (!code) throw new Error(`No login code found in the server output for ${email}`);

  const verify = await http("/api/auth/verify", { method: "POST", body: { email, code } });
  const cookie = verify.cookies.map((c) => c.split(";")[0]).find((c) => c.startsWith("session="));
  if (verify.status !== 200 || !cookie) throw new Error(`Login verify for ${email} gave ${verify.status}: ${verify.text}`);
  return cookie;
}

async function main() {
  const server = await startServer();
  try {
    // ---------- Public pages ----------
    for (const path of ["/", "/browse", "/mobile-apps", "/sell", "/login"]) {
      const r = await http(path);
      check(`GET ${path} is 200`, r.status === 200, `status ${r.status}`);
    }
    const deal = await http("/deals/mailpilot");
    check("Deal page shows MailPilot and the refund note", deal.status === 200 && deal.text.includes("MailPilot") && deal.text.includes("money-back"), `status ${deal.status}`);
    check("Unknown deal is 404", (await http("/deals/does-not-exist")).status === 404);
    check("Search finds MailPilot only", (await http("/browse?q=mail")).text.includes("MailPilot") && !(await http("/browse?q=mail")).text.includes("LinkTrackr"));
    check("Browse hides mobile apps", !(await http("/browse")).text.includes("HabitLoop"));
    const mobile = await http("/mobile-apps");
    check("Mobile Apps page shows only mobile deals", mobile.text.includes("HabitLoop") && !mobile.text.includes("MailPilot"));

    // ---------- Logged-out protection ----------
    for (const path of ["/dashboard", "/vendor", "/affiliate", "/admin", "/sell/apply"]) {
      const r = await http(path);
      check(`${path} sends logged-out visitors to login`, toLogin(r), `status ${r.status}, location ${r.location}`);
    }
    for (const [path, status] of [["/api/checkout", 401], ["/api/credits/checkout", 401], ["/api/applications", 401], ["/api/orders/x/refund-request", 401]] as const) {
      check(`POST ${path} without login is ${status}`, (await http(path, { method: "POST", body: {} })).status === status);
    }
    check("POST /api/auth/request with a bad email is 400", (await http("/api/auth/request", { method: "POST", body: { email: "nope" } })).status === 400);
    check("Webhook with a bad signature is 400", (await http("/api/webhooks/stripe", { method: "POST", body: { x: 1 } })).status === 400);
    check("Affiliate click endpoint answers ok", (await http("/api/affiliate/click", { method: "POST", body: { code: "unknown" } })).status === 200);

    // ---------- Login rate limit (5 per hour per email) ----------
    const rl = "ratelimit-test@example.com";
    await db.loginCode.deleteMany({ where: { email: rl } });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await http("/api/auth/request", { method: "POST", body: { email: rl } })).status);
    check("Login limit: 5 requests ok, 6th is 429", statuses.slice(0, 5).every((s) => s === 200) && statuses[5] === 429, statuses.join(","));
    await db.loginCode.deleteMany({ where: { email: rl } });

    // ---------- Buyer ----------
    const buyer = await login("buyer1@example.com");
    const dash = await http("/dashboard", { cookie: buyer });
    check("Buyer dashboard shows the demo purchase and its code", dash.status === 200 && dash.text.includes("MailPilot") && dash.text.includes("MAILPILOT-"), `status ${dash.status}`);
    const aff = await http("/affiliate", { cookie: buyer });
    check("Affiliate dashboard shows the link", aff.status === 200 && aff.text.includes("?ref="), `status ${aff.status}`);
    check("Buyer cannot open /admin (404)", (await http("/admin", { cookie: buyer })).status === 404);
    check("Buyer without a vendor record is sent away from /vendor", (await http("/vendor", { cookie: buyer })).status !== 200);

    const mailpilot = await db.deal.findUnique({ where: { slug: "mailpilot" } });
    if (!mailpilot) throw new Error("Seed data missing: run `npx prisma db seed` first");
    check("Checkout: unknown deal is 404", (await http("/api/checkout", { method: "POST", cookie: buyer, body: { dealId: "nope", quantity: 1 } })).status === 404);
    check("Checkout: quantity 0 is 400", (await http("/api/checkout", { method: "POST", cookie: buyer, body: { dealId: mailpilot.id, quantity: 0 } })).status === 400);
    check("Checkout: more than the stock is 400", (await http("/api/checkout", { method: "POST", cookie: buyer, body: { dealId: mailpilot.id, quantity: 100000 } })).status === 400);
    check("Checkout: bad coupon is 400", (await http("/api/checkout", { method: "POST", cookie: buyer, body: { dealId: mailpilot.id, quantity: 1, couponCode: "NOPE" } })).status === 400);
    if (process.env.STRIPE_SECRET_KEY) {
      const r = await http("/api/checkout", { method: "POST", cookie: buyer, body: { dealId: mailpilot.id, quantity: 1, couponCode: "TEST20" } });
      check("Checkout with TEST20 returns a Stripe payment page", r.status === 200 && r.text.includes("stripe.com"), `status ${r.status} ${r.text.slice(0, 200)}`);
    } else {
      console.log("SKIP  Stripe checkout (STRIPE_SECRET_KEY is not set)");
    }

    // ---------- Affiliate click counting ----------
    const buyer2 = await db.user.findUnique({ where: { email: "buyer2@example.com" } });
    if (buyer2) {
      const before = await db.affiliateClick.count({ where: { affiliateUserId: buyer2.id } });
      // The click is counted by the browser beacon: the middleware only leaves a "ref_click" note
      // for a NEW code. We play the beacon's part by hand (smoke has no browser).
      const first = await http(`/?ref=${buyer2.affiliateCode}`);
      const noted = first.cookies.some((c) => c.startsWith(`ref_click=${buyer2.affiliateCode}`));
      check("Visiting /?ref=CODE leaves a click note for the beacon", noted, first.cookies.join(" | "));
      const repeat = await http(`/?ref=${buyer2.affiliateCode}`, { cookie: `ref=${buyer2.affiliateCode}` });
      check("Same code again leaves no click note (not counted twice)", !repeat.cookies.some((c) => c.startsWith("ref_click=")));
      await http("/api/affiliate/click", { method: "POST", body: { code: buyer2.affiliateCode } });
      const after = await db.affiliateClick.count({ where: { affiliateUserId: buyer2.id } });
      check("The beacon request records one click", after === before + 1, `before ${before}, after ${after}`);
    }

    // ---------- Job routes ----------
    for (const path of ["/api/jobs/daily", "/api/jobs/ai-check"]) {
      const none = await http(path, { method: "POST", body: {} });
      // 503 when JOB_SECRET is not set on the server, otherwise 401 without the secret.
      check(`POST ${path} without the secret is refused`, none.status === (process.env.JOB_SECRET ? 401 : 503), `status ${none.status}`);
      check(`GET ${path} is not allowed`, (await http(path)).status === 405);
    }

    // ---------- Vendor ----------
    const vendor = await login("vendor@example.com");
    const v = await http("/vendor", { cookie: vendor });
    check("Vendor dashboard shows the payout table", v.status === 200 && v.text.includes("Payout table") && v.text.includes("Held"), `status ${v.status}`);
    check("Vendor can open their deal page", (await http(`/vendor/deals/${mailpilot.id}`, { cookie: vendor })).status === 200);
    check("Vendor applications page works", (await http("/sell/applications", { cookie: vendor })).status === 200);
    check("Vendor cannot open /admin (404)", (await http("/admin", { cookie: vendor })).status === 404);
    if (!process.env.STRIPE_SECRET_KEY) {
      // Only without a Stripe key: with a key this would create a real Stripe account for the vendor.
      check("Vendor payout setup without a Stripe key redirects back (no crash)", [301, 302, 303, 307, 308].includes((await http("/api/vendor/payout-setup", { method: "POST", cookie: vendor })).status));
    } else {
      console.log("SKIP  Vendor payout setup (it would create a Stripe Connect account)");
    }

    // ---------- Admin ----------
    const admin = await login("admin@example.com");
    for (const path of ["/admin", "/admin/deals", `/admin/deals/${mailpilot.id}`, "/admin/refunds", "/admin/vendors", "/admin/coupons", "/admin/edits"]) {
      const r = await http(path, { cookie: admin });
      check(`Admin ${path} is 200`, r.status === 200, `status ${r.status}`);
    }

    // ---------- Daily job (dry run) and database rules ----------
    const dry = await releaseDuePayouts({ dry: true });
    check("Daily job (dry): the seeded due payout is found", dry.released + dry.skippedNoAccount >= 1, JSON.stringify(dry));
    await markAffiliateEarningsPayable({ dry: true });
    check("Affiliate payable check runs", true);
    let capHeld = false;
    try {
      await db.deal.update({ where: { id: mailpilot.id }, data: { price: 25 } });
    } catch {
      capHeld = true;
    }
    check("Database rejects a deal price above the cap", capHeld, "Run: npm run db:add-checks on your migration");
  } finally {
    try {
      if (server.pid) process.kill(-server.pid, "SIGTERM"); // stop the app and its children
    } catch {
      /* already stopped */
    }
  }

  console.log(failures === 0 ? "\nAll smoke checks passed." : `\n${failures} smoke check(s) FAILED.`);
}

main()
  .catch((err) => {
    console.error("\nSmoke test could not finish:", err instanceof Error ? err.message : err);
    failures++;
  })
  .finally(async () => {
    await db.$disconnect();
    process.exit(failures === 0 ? 0 : 1);
  });
