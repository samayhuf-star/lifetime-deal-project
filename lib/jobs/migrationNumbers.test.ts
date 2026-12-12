import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUSINESS } from "../../config/business";

const dir = join(__dirname, "../../migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = (name: string) => readFileSync(join(dir, name), "utf8");
const allSql = files.map(sql).join("\n");

describe("Amplify migrations", () => {
  it("use the <14 digit timestamp>_<description>.sql names", () => {
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
  });

  it("price CHECK constraints use the numbers from config/business.ts", () => {
    const checks = files.filter((f) => f.includes("price_checks"));
    expect(checks.length).toBe(1);
    const text = sql(checks[0]);
    const max = String(BUSINESS.MAX_DEAL_PRICE);
    const mobile = String(BUSINESS.MOBILE_APP_DEAL_PRICE);
    expect(text).toContain(`"topupPrice" <= ${max}`);
    expect(text).toContain(`"price" > 0 AND "price" <= ${max}`);
    expect(text).toContain(`"price" = ${mobile}`);
    // No other price number may sneak in.
    const numbers = new Set((text.replace(/--.*$/gm, "").match(/\d+\.\d+/g) ?? []));
    expect([...numbers].sort()).toEqual([max, mobile].sort());
  });

  it("define all five price constraints", () => {
    for (const name of ["deal_price_cap", "deal_original_price_positive", "deal_mobile_price", "deal_topup_price_cap", "deal_topup_pair"]) {
      expect(allSql).toContain(`"${name}"`);
    }
  });

  it("create every Prisma model as a table with row level security on", () => {
    const schema = readFileSync(join(__dirname, "../../prisma/schema.prisma"), "utf8");
    const models = [...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]);
    expect(models.length).toBeGreaterThan(0);
    for (const m of models) {
      expect(allSql).toContain(`CREATE TABLE "${m}"`);
      expect(allSql).toContain(`ALTER TABLE "${m}" ENABLE ROW LEVEL SECURITY`);
    }
    expect(allSql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(allSql).not.toMatch(/DISABLE ROW LEVEL SECURITY/i);
  });
});
