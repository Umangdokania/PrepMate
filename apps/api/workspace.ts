import {localEnabled} from "./local-runner";
import { existsSync } from "node:fs";
import type { Store } from "../../packages/database/store";
import { isAdmin } from "./admin";
import { roleReadiness } from "./readiness";
import { publicProviders, rollingBudget } from "./ai";
import type { Skill } from "../../packages/shared/types";
export async function skills(db: Store, user: string) {
  return db.rows<Skill>(
    `WITH grouped AS (
 SELECT role,rubric,skill,interview_id,avg(score) AS score,count(*) AS n,max(created_at) AS latest
 FROM evidence WHERE user_id=$1 GROUP BY role,rubric,skill,interview_id
 ), ranked AS (SELECT *,row_number() OVER(PARTITION BY role,rubric,skill ORDER BY latest DESC,interview_id) AS rank FROM grouped)
 SELECT role,rubric,skill,round(max(score) FILTER(WHERE rank=1))::int AS score,round(max(score) FILTER(WHERE rank=2))::int AS previous,sum(n)::int AS count FROM ranked GROUP BY role,rubric,skill ORDER BY role,skill`,
    [user],
  );
}
export async function workspace(
  db: Store,
  user: { id: string; email: string },
) {
  const rows = <T extends object>(sql: string) => db.rows<T>(sql, [user.id]);
  const [
    profile,
    interviews,
    documents,
    lessons,
    history,
    links,
    usage,
    mentor,
    submissions,
  ] = await Promise.all([
    rows<{ data: { role: string } }>(
      "SELECT data FROM profiles WHERE user_id=$1",
    ),
    rows(
      "SELECT id,config,state,report,created_at,updated_at FROM interviews WHERE user_id=$1 ORDER BY created_at DESC,id DESC LIMIT 80",
    ),
    rows(
      "SELECT id,kind,name,body,approved,analysis FROM documents WHERE user_id=$1 ORDER BY created_at DESC LIMIT 25",
    ),
    rows(
      `SELECT id,skill,interview_id,generation_state,due_on::text,completed_at,
              content-'correct'-'feedback' AS content,
              coalesce(stats.attempts,0) AS attempts, coalesce(stats.passed,0) AS passed
       FROM lessons LEFT JOIN (
         SELECT lesson_id,count(*)::int AS attempts,
                count(*) FILTER (WHERE correct)::int AS passed
         FROM quiz_attempts WHERE user_id=$1 GROUP BY lesson_id
       ) stats ON stats.lesson_id=lessons.id
       WHERE user_id=$1 ORDER BY due_on,skill LIMIT 100`,
    ),
    skills(db, user.id),
    rows<{token_limit:number}>(
      "SELECT a.mode,a.provider,a.model,a.connected_at,a.token_limit,a.preferences,c.allowed FROM ai_connections a JOIN consents c ON c.user_id=a.user_id AND c.provider=a.provider WHERE a.user_id=$1",
    ),
    rows<{
      tokens: number;
      priced: number;
      cost: number | null;
      calls: number;
    }>(
      "SELECT coalesce(sum(tokens),0)::int AS tokens,count(*)::int AS calls,count(estimated_usd)::int AS priced,sum(estimated_usd)::float8 AS cost FROM usage_records WHERE user_id=$1",
    ),
    rows(
      "SELECT question,answer FROM mentor_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20",
    ),
    rows(
      "SELECT id,kind,source,result FROM submissions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20",
    ),
  ]);
  const role = profile[0]?.data.role || "";
  const currentReadiness = await roleReadiness(db, user.id, role);
  const companies = await db.rows(
    "SELECT name,industry,overview,source,verified_on::text FROM companies ORDER BY name",
  );
  const [prefs] = await db.rows<{timezone:string; reminders:boolean}>(
    "SELECT reminders,timezone FROM preferences WHERE user_id=$1",
    [user.id],
  );
  return {
    activity: await db.rows(
      `WITH events AS (
       SELECT updated_at AS stamp FROM interviews WHERE user_id=$1 AND state='reported'
       UNION ALL SELECT created_at FROM submissions WHERE user_id=$1
       UNION ALL SELECT created_at FROM quiz_attempts WHERE user_id=$1
      )
      SELECT to_char(stamp AT TIME ZONE $2,'YYYY-MM-DD') AS date,count(*)::int AS count
      FROM events GROUP BY 1 ORDER BY 1 DESC`,
      [user.id, prefs?.timezone || "UTC"],
    ),
    monaco: existsSync("dist/public/editor/vs/loader.js"),
    preferences: prefs || { reminders: true, timezone: "UTC" },
    admin: await isAdmin(db, user.id),
    companies,
    readiness: currentReadiness,
    email: user.email,
    profile: profile[0]?.data || null,
    interviews,
    documents,
    lessons,
    skills: history,
    connection: links[0] || null,
    usageDetails: usage[0],
    budget: await rollingBudget(db,user.id,links[0]?.token_limit || 50000),
    usage: usage[0].tokens,
    mentor,
    submissions,
    ...publicProviders(),
    code: localEnabled() || Boolean(process.env.JUDGE0_URL),
  };
}
export async function exportData(
  db: Store,
  user: { id: string; email: string },
) {
  const tables = [
    "profiles",
    "documents",
    "interviews",
    "evidence",
    "lessons",
    "quiz_attempts",
    "editor_drafts",
    "submissions",
    "mentor_messages",
    "consents",
    "usage_records",
    "preferences",
    "feedback",
  ];
  const data: Record<string, unknown> = { email: user.email };
  await db.tx(async (q) => {
    for (const table of tables)
      data[table] = await q.rows(
        "SELECT * FROM " + table + " WHERE user_id=$1",
        [user.id],
      );
    data.turns = await q.rows(
      "SELECT t.* FROM turns t JOIN interviews i ON i.id=t.interview_id WHERE i.user_id=$1",
      [user.id],
    );
    data.connection = await q.rows(
      "SELECT provider,model,mode,connected_at FROM ai_connections WHERE user_id=$1",
      [user.id],
    );
  });
  return data;
}
