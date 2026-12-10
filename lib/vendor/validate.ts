export type DealEditResult =
  | { ok: true; data: { title: string; features: string[] } }
  | { ok: false; error: string };

/**
 * Checks a vendor's proposed deal text. Only the title and the feature list can be edited
 * (price and category are not editable). Features come as one text with one feature per line.
 * Pure function.
 */
export function validateDealEdit(raw: { title: unknown; features: unknown }): DealEditResult {
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) return { ok: false, error: "Title is required." };
  if (title.length > 200) return { ok: false, error: "Title is too long (max 200 characters)." };

  const features = (typeof raw.features === "string" ? raw.features : "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (features.length === 0) return { ok: false, error: "Add at least one feature." };
  if (features.length > 30) return { ok: false, error: "Too many features (max 30)." };
  if (features.some((f) => f.length > 300)) return { ok: false, error: "A feature is too long (max 300 characters)." };

  return { ok: true, data: { title, features } };
}
