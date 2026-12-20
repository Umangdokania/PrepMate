import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Store } from "../../packages/database/store";
import { Problem } from "../../packages/shared/types";
export async function isAdmin(db: Store, user: string) {
  const ids = (process.env.ADMIN_AUTH_SUBJECTS || "")
    .split(",")
    .filter(Boolean);
  if (!ids.length) return false;
  const [u] = await db.rows<{ auth_subject: string | null }>(
    "SELECT auth_subject FROM users WHERE id=$1",
    [user],
  );
  return Boolean(u?.auth_subject && ids.includes(u.auth_subject));
}
export async function administrative(
  db: Store,
  user: string,
  method: string,
  body: unknown,
) {
  if (!(await isAdmin(db, user)))
    throw new Problem(403, "Administrator authorization required.");
  if (method === "POST") {
    const { dailyCalls } = z
      .object({ dailyCalls: z.number().int().min(1).max(1000) })
      .parse(body);
    await db.tx(async (q) => {
      await q.rows(
        "INSERT INTO app_settings(name,value) VALUES('daily_ai_calls',$1) ON CONFLICT(name) DO UPDATE SET value=excluded.value",
        [dailyCalls],
      );
      await q.rows(
        "INSERT INTO audit_log(id,actor,action) VALUES($1,$2,'updated daily AI call entitlement')",
        [randomUUID(), user],
      );
    });
  } else if (method !== "GET")
    throw new Problem(405, "Unsupported administrative action.");
  const [stats] = await db.rows(
    "SELECT (SELECT count(*)::int FROM users) AS accounts,(SELECT count(*)::int FROM interviews WHERE state='reported') AS reports,(SELECT coalesce(sum(tokens),0)::int FROM usage_records) AS tokens",
  );
  const [limit] = await db.rows<{ value: number }>(
    "SELECT value FROM app_settings WHERE name='daily_ai_calls'",
  );
  return {
    stats,
    dailyCalls: limit?.value ?? Number(process.env.AI_DAILY_CALLS || 40),
    feedback: await db.rows(
      "SELECT body,created_at FROM feedback ORDER BY created_at DESC LIMIT 30",
    ),
    audit: await db.rows(
      "SELECT action,created_at FROM audit_log ORDER BY created_at DESC LIMIT 30",
    ),
  };
}
