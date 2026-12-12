import { describe, expect, it } from "vitest";
import { checkJobSecret, readJobSecret } from "./auth";
import { parseSteps } from "./steps";

/** Builds a minimal headers object for the tests. */
function headers(values: Record<string, string>) {
  return { get: (name: string) => values[name.toLowerCase()] ?? null };
}

describe("checkJobSecret", () => {
  it("is 503 when JOB_SECRET is not set, even if the caller sends something", () => {
    expect(checkJobSecret(headers({ authorization: "Bearer x" }), undefined)).toBe(503);
    expect(checkJobSecret(headers({}), "")).toBe(503);
  });

  it("is 401 when the secret is missing", () => {
    expect(checkJobSecret(headers({}), "s3cret")).toBe(401);
    expect(checkJobSecret(headers({ authorization: "Bearer " }), "s3cret")).toBe(401);
  });

  it("is 401 when the secret is wrong (any length)", () => {
    expect(checkJobSecret(headers({ authorization: "Bearer nope" }), "s3cret")).toBe(401);
    expect(checkJobSecret(headers({ authorization: "Bearer s3cret-and-more" }), "s3cret")).toBe(401);
    expect(checkJobSecret(headers({ "x-job-secret": "s3" }), "s3cret")).toBe(401);
    expect(checkJobSecret(headers({ authorization: "Basic s3cret" }), "s3cret")).toBe(401);
  });

  it("is 200 for the right secret in either header", () => {
    expect(checkJobSecret(headers({ authorization: "Bearer s3cret" }), "s3cret")).toBe(200);
    expect(checkJobSecret(headers({ "x-job-secret": "s3cret" }), "s3cret")).toBe(200);
  });
});

describe("readJobSecret", () => {
  it("prefers the Bearer header and returns empty text when nothing is sent", () => {
    expect(readJobSecret(headers({ authorization: "Bearer abc", "x-job-secret": "zzz" }))).toBe("abc");
    expect(readJobSecret(headers({}))).toBe("");
  });
});

describe("parseSteps", () => {
  it("runs everything by default and ignores unknown names", () => {
    expect(parseSteps(null)).toEqual(["payouts", "affiliate", "monitor"]);
    expect(parseSteps("nonsense")).toEqual(["payouts", "affiliate", "monitor"]);
  });

  it("picks the named steps", () => {
    expect(parseSteps("payouts")).toEqual(["payouts"]);
    expect(parseSteps("monitor, payouts")).toEqual(["payouts", "monitor"]);
  });
});
