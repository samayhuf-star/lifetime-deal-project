export type PayoutStatusName = "HELD" | "RELEASED" | "DEDUCTED" | "FORFEITED";

export type PayoutTotals = {
  total: number; // the vendor's whole share (every row, whatever its status), in cents
  held: number;
  released: number;
  deducted: number;
  forfeited: number;
};

/**
 * Adds up payout rows by status (all amounts in cents). The dashboard cards use this on the
 * same rows the payout table shows, so the numbers always match. Pure function.
 * total = held + released + deducted + forfeited, always.
 */
export function summarizePayouts(rows: { status: PayoutStatusName; amountCents: number }[]): PayoutTotals {
  const t: PayoutTotals = { total: 0, held: 0, released: 0, deducted: 0, forfeited: 0 };
  for (const r of rows) {
    t.total += r.amountCents;
    if (r.status === "HELD") t.held += r.amountCents;
    else if (r.status === "RELEASED") t.released += r.amountCents;
    else if (r.status === "DEDUCTED") t.deducted += r.amountCents;
    else t.forfeited += r.amountCents;
  }
  return t;
}

/** The status word shown to vendors. */
export function payoutStatusLabel(status: PayoutStatusName): string {
  return { HELD: "Held", RELEASED: "Released", DEDUCTED: "Deducted", FORFEITED: "Forfeited" }[status];
}
