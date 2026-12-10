import type { Prisma } from "@prisma/client";

type AuditClient = Pick<Prisma.TransactionClient, "auditLog">;

/** Writes one AuditLog row. Pass the transaction client to make it part of a transaction. */
export function audit(
  client: AuditClient,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  data?: Prisma.InputJsonValue
) {
  return client.auditLog.create({ data: { actorId, action, entity, entityId, data } });
}

/** Cents as a dollar string for messages, e.g. 1399 -> "$13.99". */
export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
