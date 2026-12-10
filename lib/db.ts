import { PrismaClient } from "@prisma/client";

// Reuse one Prisma client in dev (hot reload would otherwise open many connections).
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Shared database client. Import this wherever you need the database. */
export const db = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
