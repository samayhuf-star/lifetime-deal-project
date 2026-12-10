import { db } from "@/lib/db";

const MAX_CODES_PER_UPLOAD = 50_000;
const CHUNK = 5_000;

/**
 * Reads license codes from CSV or plain text: one code per line, using the FIRST column
 * (so codes themselves cannot contain commas). A first line saying "code" or "codes" is
 * treated as a header. Empty lines are skipped and duplicates inside the file are removed.
 */
export function parseCodes(text: string): string[] {
  const out = new Set<string>();
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((line, i) => {
    const first = line.split(",")[0].trim().replace(/^["']|["']$/g, "").trim();
    if (!first) return;
    if (i === 0 && /^(license[_ ]?)?codes?$/i.test(first)) return;
    if (first.length > 200) throw new Error(`Line ${i + 1} is too long to be a license code.`);
    out.add(first);
  });
  return [...out];
}

/** Adds codes to a deal. Codes the deal already has are skipped. Returns how many were added. */
export async function importCodes(dealId: string, text: string): Promise<{ added: number; skipped: number }> {
  const codes = parseCodes(text);
  if (codes.length === 0) throw new Error("No codes found in the file.");
  if (codes.length > MAX_CODES_PER_UPLOAD) throw new Error(`Too many codes (max ${MAX_CODES_PER_UPLOAD} per upload).`);

  let added = 0;
  for (let i = 0; i < codes.length; i += CHUNK) {
    const result = await db.licenseCode.createMany({
      data: codes.slice(i, i + CHUNK).map((code) => ({ dealId, code })),
      skipDuplicates: true,
    });
    added += result.count;
  }
  return { added, skipped: codes.length - added };
}
