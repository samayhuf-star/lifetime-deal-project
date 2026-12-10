import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";

/**
 * POST /api/orders/:id/refund-request
 * A buyer asks for a refund. Allowed only for their own PAID order before refundableUntil.
 * We store the request in the AuditLog; an admin approves it in Phase 7.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please log in first." }, { status: 401 });

  const { id } = await params;
  const order = await db.order.findFirst({ where: { id, buyerId: user.id } });
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  if (order.status !== "PAID" || order.refundableUntil < new Date()) {
    return NextResponse.json({ error: "This order can no longer be refunded." }, { status: 400 });
  }

  const already = await db.auditLog.findFirst({
    where: { action: "REFUND_REQUESTED", entity: "Order", entityId: order.id },
  });
  if (!already) {
    await db.auditLog.create({
      data: { actorId: user.id, action: "REFUND_REQUESTED", entity: "Order", entityId: order.id },
    });
  }
  return NextResponse.json({ ok: true });
}
