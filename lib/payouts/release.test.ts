import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  findMany: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
  transfer: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: { payout: { count: mocks.count, findMany: mocks.findMany, update: mocks.update }, $transaction: mocks.transaction },
}));
vi.mock("@/lib/payments", () => ({ getPaymentProvider: () => ({ transfer: mocks.transfer }) }));

import { FAILED_MARK, releaseDuePayouts } from "./release";

/** Builds a fake due payout row. */
function row(id: string) {
  return { id, orderId: `o_${id}`, vendorId: "v1", amount: 10, vendor: { payoutAccountId: "acct_1" } };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.count.mockResolvedValue(0);
  mocks.update.mockResolvedValue({});
  // Runs the callback with a transaction that locks the row and updates it.
  mocks.transaction.mockImplementation(async (fn: (tx: unknown) => Promise<boolean>) =>
    fn({ $queryRaw: async () => [{ id: "x" }], payout: { update: mocks.update } })
  );
});

describe("releaseDuePayouts", () => {
  it("asks for limit + 1 rows and sets more only when the extra row exists", async () => {
    mocks.findMany.mockResolvedValue([row("a"), row("b"), row("c")]);
    const r = await releaseDuePayouts({ dry: false, limit: 2 });
    expect(mocks.findMany.mock.calls[0][0].take).toBe(3);
    expect(r.released).toBe(2);
    expect(r.more).toBe(true);

    mocks.findMany.mockResolvedValue([row("a"), row("b")]);
    expect((await releaseDuePayouts({ dry: false, limit: 2 })).more).toBe(false);
  });

  it("never reports more on a dry run", async () => {
    mocks.findMany.mockResolvedValue([row("a"), row("b"), row("c")]);
    const r = await releaseDuePayouts({ dry: true, limit: 2 });
    expect(r.more).toBe(false);
    expect(r.released).toBe(2);
    expect(mocks.transfer).not.toHaveBeenCalled();
  });

  it("marks a failed payout so it is skipped for a while", async () => {
    mocks.findMany.mockResolvedValue([row("a")]);
    mocks.transfer.mockRejectedValue(new Error("account revoked"));
    const r = await releaseDuePayouts({ dry: false, limit: 5 });
    expect(r.failed).toEqual([{ payoutId: "a", error: "account revoked" }]);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "a" }, data: { reason: FAILED_MARK } });
    // The selection leaves out recently failed rows.
    expect(JSON.stringify(mocks.findMany.mock.calls[0][0].where)).toContain(FAILED_MARK);
  });

  it("stops starting payouts after the deadline and sets more", async () => {
    mocks.findMany.mockResolvedValue([row("a"), row("b")]);
    const r = await releaseDuePayouts({ dry: false, limit: 5, deadline: Date.now() - 1 });
    expect(r.released).toBe(0);
    expect(r.more).toBe(true);
    expect(mocks.transfer).not.toHaveBeenCalled();
  });

  it("uses the shorter transaction timeout inside an HTTP call", async () => {
    mocks.findMany.mockResolvedValue([row("a")]);
    await releaseDuePayouts({ dry: false, limit: 5, deadline: Date.now() + 60_000 });
    expect(mocks.transaction.mock.calls[0][1]).toEqual({ timeout: 10000 });
  });
});
