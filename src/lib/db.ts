import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  sqliteInit?: Promise<void>;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

/** Tune SQLite for concurrent writes (WAL + busy timeout) without affecting PostgreSQL. */
if (process.env.DATABASE_URL?.startsWith("file:")) {
  globalForPrisma.sqliteInit ??= (async () => {
    try {
      await prisma.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
      await prisma.$queryRawUnsafe("PRAGMA busy_timeout=15000;");
      await prisma.$queryRawUnsafe("PRAGMA synchronous=NORMAL;");
    } catch {
      // Best-effort tuning; queries still work with SQLite defaults.
    }
  })();
}
