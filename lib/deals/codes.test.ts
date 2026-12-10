import { describe, expect, it } from "vitest";
import { parseCodes } from "./codes";

describe("parseCodes", () => {
  it("reads one code per line", () => {
    expect(parseCodes("AAA\nBBB\r\nCCC\n")).toEqual(["AAA", "BBB", "CCC"]);
  });

  it("skips a header line and uses the first CSV column", () => {
    expect(parseCodes("code,note\nAAA,first\nBBB,second")).toEqual(["AAA", "BBB"]);
  });

  it("removes quotes, blanks and duplicates", () => {
    expect(parseCodes('"AAA"\n\n  BBB  \nAAA')).toEqual(["AAA", "BBB"]);
  });

  it("handles a byte-order mark at the start", () => {
    expect(parseCodes("\uFEFFcodes\nAAA")).toEqual(["AAA"]);
  });

  it("rejects absurdly long lines", () => {
    expect(() => parseCodes("x".repeat(201))).toThrow();
  });
});
