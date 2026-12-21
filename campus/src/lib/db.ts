import "server-only";
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

const globalDb = globalThis as unknown as {
  campusPool?: pg.Pool;
  campusSchema?: Promise<void>;
  campusLocal?: Promise<import("@electric-sql/pglite").PGlite>;
};

export function databaseConfigured(): boolean {
  return databaseUrl !== "";
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    const pool = await postgresPool();
    return (await pool.query(text, params)).rows as T[];
  }
  globalDb.campusLocal ??= startLocal().catch((error: unknown) => {
    globalDb.campusLocal = undefined;
    throw error;
  });
  return (await (await globalDb.campusLocal).query<T>(text, params)).rows;
}

async function postgresPool(): Promise<pg.Pool> {
  globalDb.campusPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
  globalDb.campusSchema ??= applySchema(globalDb.campusPool).catch((error: unknown) => {
    globalDb.campusSchema = undefined;
    throw error;
  });
  await globalDb.campusSchema;
  return globalDb.campusPool;
}

async function applySchema(pool: pg.Pool): Promise<void> {
  const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await pool.query(await readFile(`migrations/${file}`, "utf8"));
  }
}

async function startLocal(): Promise<import("@electric-sql/pglite").PGlite> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
