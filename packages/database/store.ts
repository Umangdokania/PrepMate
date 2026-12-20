import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { mkdir, readFile } from "node:fs/promises";
export interface Query {
  rows<T extends object>(sql: string, args?: unknown[]): Promise<T[]>;
}
export interface Store extends Query {
  tx<T>(work: (q: Query) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export async function openStore(
  url = process.env.DATABASE_URL,
  directory = process.env.DATA_DIR || ".data/postgres",
): Promise<Store> {
  let store: Store;
  if (url) {
    const pool = new Pool({ connectionString: url, max: 12 });
    const tx: Store["tx"] = async (work) => {
      const conn = await pool.connect();
      try {
        await conn.query("BEGIN");
        const result = await work({
          rows: async <T extends object>(sql: string, args?: unknown[]) =>
            (await conn.query(sql, args)).rows as T[],
        });
        await conn.query("COMMIT");
        return result;
      } catch (err) {
        await conn.query("ROLLBACK");
        throw err;
      } finally {
        conn.release();
      }
    };
    store = {
      tx,
      rows: (sql, args) => tx((q) => q.rows(sql, args)),
      close: () => pool.end(),
    };
  } else {
    if (process.env.NODE_ENV === "production")
      throw Error("DATABASE_URL is required in production");
    if (directory !== "memory://")
      await mkdir(directory, { recursive: true, mode: 0o700 });
    const pg = new PGlite(directory);
    store = {
      rows: async <T extends object>(sql: string, args?: unknown[]) =>
        (await pg.query<T>(sql, args)).rows,
      tx: (work) =>
        pg.transaction((t) =>
          work({
            rows: async <T extends object>(sql: string, args?: unknown[]) =>
              (await t.query<T>(sql, args)).rows,
          }),
        ),
      close: () => pg.close(),
    };
  }
  const files = [
    "001_core.sql",
    "002_identity.sql",
    "003_practice.sql",
    "004_controls.sql",
    "005_documents.sql",
    "006_usage.sql",
    "007_lesson_jobs.sql",
    "008_clock.sql",
    "009_sessions.sql",
    "010_drafts.sql",
    "011_ai_budget.sql",
    "012_account_limit.sql",
    "013_mail.sql",
    "014_mail_progress.sql",
    "015_welcome_rotation.sql",
  ];
  await store.tx(async (q) => {
    if (url) await q.rows("SELECT pg_advisory_xact_lock(7362934)");
    await q.rows(
      "CREATE TABLE IF NOT EXISTS schema_versions(version integer PRIMARY KEY, applied_at timestamptz DEFAULT now())",
    );
    for (const [i, file] of files.entries()) {
      if (
        (
          await q.rows("SELECT version FROM schema_versions WHERE version=$1", [
            i + 1,
          ])
        ).length
      )
        continue;
      const migration = await readFile("packages/database/" + file, "utf8");
      for (const statement of migration.split(";").filter((s) => s.trim()))
        await q.rows(statement);
    }
  });
  return store;
}
