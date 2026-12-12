import { PrismaClient } from "@prisma/client";
import { BUSINESS } from "../config/business";

// Two ways to connect:
//  - On AWS Amplify (managed Postgres): the connection uses a sign-in token that expires,
//    so a URL cannot be used. We build the client from @aws-amplifygen3/db-js + @prisma/adapter-pg
//    and rebuild it every DB_CLIENT_MAX_AGE_MINUTES.
//  - Anywhere else (local dev, the old EC2 server): a plain PrismaClient using DATABASE_URL.

type Cached = { client: PrismaClient; createdAt: number };
const globalForDb = globalThis as unknown as { dbCache?: Cached; dbPending?: Promise<PrismaClient> };

/** True when the Amplify backend variables are present (so we must use the db-js connection). */
export function isAmplifyDatabase(env: Record<string, string | undefined> = process.env): boolean {
  if (env.AMPLIFY_BACKEND_BRANCH_ARN) return true;
  return Boolean(env.AMPLIFY_BACKEND_URL && env.AMPLIFY_DATABASE_HOST);
}

/** Builds a new PrismaClient for the current environment. */
async function createClient(): Promise<PrismaClient> {
  if (!isAmplifyDatabase()) return new PrismaClient();
  // Imported only on Amplify, so local dev works without these packages being used.
  const { createDatabaseConnector } = await import("@aws-amplifygen3/db-js");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const connector = createDatabaseConnector();
  return new PrismaClient({ adapter: new PrismaPg(await connector.pgConfig()) });
}

/** Returns a usable client: the cached one while it is young, otherwise a fresh one. */
async function getClient(): Promise<PrismaClient> {
  const maxAgeMs = BUSINESS.DB_CLIENT_MAX_AGE_MINUTES * 60 * 1000;
  const cached = globalForDb.dbCache;
  // Plain DATABASE_URL clients never expire, so they are kept for good.
  if (cached && (!isAmplifyDatabase() || Date.now() - cached.createdAt < maxAgeMs)) return cached.client;

  // Several requests may arrive at once: they all wait for the same new client.
  globalForDb.dbPending ??= createClient()
    .then((client) => {
      const old = globalForDb.dbCache;
      globalForDb.dbCache = { client, createdAt: Date.now() };
      // Requests may still be using the old client: close it a little later.
      if (old) setTimeout(() => void old.client.$disconnect().catch(() => undefined), 60_000).unref?.();
      return client;
    })
    .finally(() => {
      globalForDb.dbPending = undefined;
    });
  return globalForDb.dbPending;
}

/** Calls `name` on the current client (used for $transaction, $queryRaw, $disconnect, ...). */
function callOnClient(name: string, args: unknown[]): Promise<unknown> {
  return getClient().then((c) => (c as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args));
}

/**
 * Shared database client. Import this wherever you need the database.
 * It looks like a normal PrismaClient (db.user.findMany(...), db.$transaction(...)), but the real
 * client is created on first use because the Amplify connection needs an async step.
 * Every call returns a Promise, so always use `await`. Array-style `$transaction([...])` is not supported.
 */
export const db = new Proxy({} as PrismaClient, {
  /** Returns a function for $-methods, or a model proxy (db.user) for everything else. */
  get(_target, prop) {
    if (typeof prop !== "string" || prop === "then") return undefined;
    if (prop.startsWith("$")) return (...args: unknown[]) => callOnClient(prop, args);
    return new Proxy({}, {
      /** Returns a function that runs db.<model>.<method>(...args) on the current client. */
      get(_t, method) {
        if (typeof method !== "string" || method === "then") return undefined;
        return (...args: unknown[]) =>
          getClient().then((c) => {
            const model = (c as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>)[prop];
            return model[method](...args);
          });
      },
    });
  },
});
