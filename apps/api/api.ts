import { queueMail } from "./mail";
import { draft } from "./drafts";
import { liveRoom } from "./live";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Store } from "../../packages/database/store";
import {
  Problem,
  configSchema,
  profileSchema,
  type Interview,
  type Turn,
  type LessonContent,
} from "../../packages/shared/types";
import {
  authenticate,
  cookie,
  sessionDigest,
  identity,
  throttle,
} from "./auth";
import { administrative } from "./admin";
import { authorize, exchange } from "./provider-flow";
import {
  hosted,
  hostedAction,
  authOptions,
  deleteHostedIdentity,
} from "./hosted-auth";
import { workspace, exportData, skills } from "./workspace";
import { configure, connectSchema, infer, managedDefault } from "./ai";
import { documentAnalysis, analyze } from "./analysis";
import { extract } from "./documents";
import {
  start,
  advance,
  respond,
  complete,
  getInterview,
  openLesson,
} from "./interviews";
import { practice, languages } from "./practice";
export const maxBody = 3 * 1024 * 1024;
const id = z.uuid(),
  str = z.string().trim(),
  authBody = z.object({
    email: z
      .email()
      .max(254)
      .transform((s) => s.toLowerCase()),
    password: z.string().min(1).max(200),
    remember: z.boolean().default(false),
  });
function visible(s: Interview & { turns: Turn[] }) {
  if (s.current_question?.alternate)
    s = {...s,current_question:{...s.current_question,alternate:undefined}};
  return s.config.mode === "Assessment" && s.state !== "reported"
    ? { ...s, turns: s.turns.map((t) => ({ ...t, evaluation: null })) }
    : s;
}
export async function handle(db: Store, r: Request, ip = "in-process") {
  const requestId = randomUUID();
  const send = (
    data: unknown,
    status = 200,
    headers: Record<string, string> = {},
  ) =>
    Response.json(data, {
      status,
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-request-id": requestId,
        ...headers,
      },
    });
  try {
    const url = new URL(r.url),
      parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] !== "api" || parts[1] !== "v1")
      throw new Problem(404, "API route not found.");
    if (parts.length > 5) throw new Problem(404, "API route not found.");
    const [, , resource, param, action] = parts;
    const method = r.method;
    const write = method !== "GET";
    let body: unknown = {};
    if (write) {
      if (r.headers.get("origin") !== (process.env.APP_ORIGIN || url.origin))
        throw new Problem(403, "Same-origin request required.");
      if (!r.headers.get("content-type")?.startsWith("application/json"))
        throw new Problem(415, "Send a JSON request.");
      const raw = await r.text();
      if (Buffer.byteLength(raw) > maxBody)
        throw new Problem(413, "Request exceeds 3 MiB.");
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        throw new Problem(400, "Invalid JSON body.");
      }
    }
    if (resource === "health" && method === "GET") {
      await db.rows("SELECT 1");
      return send({ status: "ready" });
    }
    if (resource === "auth" && param === "options" && method === "GET")
      return send(authOptions());
    if (
      resource === "auth" &&
      hosted() &&
      method === "POST" &&
      param !== "logout"
    ) {
      const reply = await hostedAction(db, r, param, body, ip);
      return send(
        reply.data,
        200,
        reply.cookie ? { "set-cookie": reply.cookie } : {},
      );
    }
    if (
      resource === "auth" &&
      method === "POST" &&
      (param === "register" || param === "login")
    ) {
      const value = authBody.parse(body);
      if (param === "register" && value.password.length < 12)
        throw new Problem(400, "Use at least 12 characters for your password.");
      return send({ ok: true }, param === "register" ? 201 : 200, {
        "set-cookie": await authenticate(
          db,
          param,
          value.email,
          value.password,
          value.remember,
          ip,
        ),
      });
    }
    const u = await identity(db, r),
      user = u.id;
    if (write) await throttle(db, "write/" + user, 180, 600);
    if (resource === "auth" && param === "logout" && method === "POST") {
      await db.rows("DELETE FROM sessions WHERE digest=$1", [sessionDigest(r)]);
      return send({ ok: true }, 200, { "set-cookie": cookie("", 0) });
    }
    if (resource === "drafts" && param && !action)
      return send(await draft(db,user,param,method,body));
    if (resource === "history" && method==="GET") {
      const before = z.uuid().optional().parse(param);
      return send(await db.rows(
        `SELECT id,config,state,report,created_at,updated_at FROM interviews
         WHERE user_id=$1 AND ($2::uuid IS NULL OR (created_at,id) <
           (SELECT created_at,id FROM interviews WHERE user_id=$1 AND id=$2))
         ORDER BY created_at DESC,id DESC LIMIT 80`,[user,before || null]));
    }
    if (resource === "sessions" && !action) {
      const args = [user,sessionDigest(r)];
      if (method === "GET" && !param)
        return send(await db.rows(
          "SELECT public_id AS id,signed_in,expires,digest=$2 AS current_session FROM sessions WHERE user_id=$1 AND expires>now() ORDER BY current_session DESC,expires DESC",args));
      if (method === "DELETE" && param) {
        const all = param === "others";
        const removed = await db.rows(
          "DELETE FROM sessions WHERE user_id=$1 AND digest<>$2" +
          (all ? "" : " AND public_id=$3") + " RETURNING public_id",
          all ? args : [...args,id.parse(param)]);
        return send({removed:removed.length});
      }
    }
    if (resource === "admin")
      return send(await administrative(db, user, method, body));
    if (resource === "feedback" && method === "POST") {
      const v = z.object({ body: str.min(1).max(2000) }).parse(body);
      await db.rows("INSERT INTO feedback(id,user_id,body) VALUES($1,$2,$3)", [
        randomUUID(),
        user,
        v.body,
      ]);
      return send({ ok: true }, 201);
    }
    if (resource === "preferences" && method === "PUT") {
      const v = z
        .object({ reminders: z.boolean(), timezone: str.max(128) })
        .parse(body);
      try {
        new Intl.DateTimeFormat("en", { timeZone: v.timezone });
      } catch {
        throw new Problem(400, "Invalid timezone.");
      }
      await db.rows(
        "INSERT INTO preferences(user_id,reminders,timezone) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET reminders=excluded.reminders,timezone=excluded.timezone",
        [user, v.reminders, v.timezone],
      );
      return send({ ok: true });
    }
    if (resource === "workspace" && method === "GET")
      return send(await workspace(db, u));
    if (resource === "profile" && method === "PUT") {
      const p = profileSchema.parse(body);
      await db.rows(
        "INSERT INTO profiles(user_id,data) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data,updated_at=now()",
        [user, JSON.stringify(p)],
      );
      return send({ ok: true });
    }
    if (resource === "documents") {
      if (method === "POST" && action === "analyze") {
        z.object({ consent: z.literal(true) }).parse(body);
        return send(await analyze(db, user, id.parse(param)));
      }
      if (method === "PUT" && action === "analysis") {
        const value = documentAnalysis.parse(body);
        const saved = await db.rows(
          "UPDATE documents SET analysis=$1 WHERE user_id=$2 AND id=$3 RETURNING id",
          [JSON.stringify(value), user, id.parse(param)],
        );
        if (!saved.length) throw new Problem(404, "Document not found.");
        return send({ ok: true });
      }

      if (method === "POST" && param === "extract") {
        const v = z
          .object({ name: str.max(180), base64: z.string().max(2850000) })
          .parse(body);
        return send({ body: await extract(v.name, v.base64) });
      }
      if (method === "POST" && !param) {
        const v = z
          .object({
            name: str.min(1).max(180),
            kind: z.enum(["resume", "job"]),
            body: str.min(1).max(60000),
            approved: z.literal(true),
          })
          .parse(body);
        const docId = randomUUID();
        await db.rows(
          "INSERT INTO documents(id,user_id,kind,name,body,approved) VALUES($1,$2,$3,$4,$5,true)",
          [docId, user, v.kind, v.name, v.body],
        );
        return send({ id: docId }, 201);
      }
      if (method === "DELETE" && !action) {
        await db.rows("DELETE FROM documents WHERE id=$1 AND user_id=$2", [
          id.parse(param),
          user,
        ]);
        return send({ ok: true });
      }
    }
    if (resource === "ai-providers") {
      if (method === "POST" && param === "managed-default") {
        z.object({ consent: z.literal(true) }).parse(body);
        const preset = managedDefault();
        if (!preset)
          throw new Problem(503, "No default platform model configured.");
        return send(
          await configure(
            db,
            user,
            connectSchema.parse({ ...preset, mode: "managed", consent: true }),
            true,
          ),
        );
      }
      if (method === "POST" && param === "authorize")
        return send(
          await authorize(db, user, process.env.APP_ORIGIN || url.origin),
        );
      if (method === "POST" && param === "exchange")
        return send(
          await exchange(
            db,
            user,
            z.object({ code: str.min(1).max(2048) }).parse(body).code,
          ),
        );
      if (method === "POST" && (param === "models" || param === "connect"))
        return send(
          await configure(
            db,
            user,
            connectSchema.parse(body),
            param === "connect",
          ),
        );
      if (method === "DELETE") {
        await db.tx(async (q) => {
          await q.rows("DELETE FROM provider_flows WHERE user_id=$1", [user]);
          await q.rows("DELETE FROM ai_connections WHERE user_id=$1", [user]);
          await q.rows(
            "UPDATE consents SET allowed=false,changed_at=now() WHERE user_id=$1",
            [user],
          );
        });
        return send({ ok: true });
      }
    }
    if (resource === "interviews") {
      if (method === "POST" && !param) {
        const v = z.object({ id, config: configSchema }).parse(body);
        return send(visible(await start(db, user, v.config, v.id)), 201);
      }
      const sessionId = id.parse(param);
      if (method === "GET" && action === "events")
        return await liveRoom(db,r,user,sessionId);
      if (method === "GET" && !action)
        return send(visible(await getInterview(db, user, sessionId)));
      if (method === "POST" && action === "next") {
        const v = z.object({turnId:id,requestId:id}).parse(body);
        return send(visible(await advance(db,user,sessionId,v.turnId,v.requestId)));
      }
      if (method === "POST" && action === "respond") {
        const v = z
          .object({
            requestId: id,
            runId: id.optional(),
            questionId: str.min(1).max(200),
            answer: z.string().trim().max(6000),
            skip: z.boolean().default(false),
          })
          .parse(body);
        return send(visible(await respond(db, user, sessionId, v)));
      }
      if (method === "POST" && action === "complete")
        return send(visible(await complete(db, user, sessionId)));
      if (method === "POST" && ["pause", "resume"].includes(action)) {
        const next = action === "pause" ? "paused" : "active";
        await db.rows(
          "UPDATE interviews SET state=$1, updated_at=now(), paused_ms=paused_ms+CASE WHEN state='paused' THEN greatest(0,extract(epoch from (now()-updated_at))*1000) ELSE 0 END WHERE id=$2 AND user_id=$3 AND state<>'reported' AND state<>$1",
          [next, sessionId, user],
        );
        return send(visible(await getInterview(db, user, sessionId)));
      }
      if (method === "DELETE" && !action) {
        await db.tx(async (q) => {
          await q.rows("DELETE FROM interviews WHERE id=$1 AND user_id=$2", [
            sessionId,
            user,
          ]);
          await q.rows(
            "UPDATE ai_dispatch SET result=NULL WHERE user_id=$1 AND scope=$2",
            [user, sessionId],
          );
        });
        return send({ ok: true });
      }
    }
    if (resource === "lessons" && method === "POST") {
      const lessonId = id.parse(param);
      if (action === "open")
        return send(
          await openLesson(
            db,
            user,
            lessonId,
            z.object({ retryId: z.uuid().optional() }).parse(body),
          ),
        );
      const [lesson] = await db.rows<{ content: LessonContent }>(
        "SELECT content FROM lessons WHERE id=$1 AND user_id=$2",
        [lessonId, user],
      );
      if (!lesson) throw new Problem(404, "Lesson not found.");
      if (action === "quiz") {
        const { choice } = z
          .object({ choice: z.number().int().min(0).max(2) })
          .parse(body);
        if (!lesson.content.choices)
          throw new Problem(409, "Open this lesson first.");
        const correct = choice === lesson.content.correct;
        const attemptId=randomUUID();
        await db.tx(async (q) => {
          await q.rows(
            "INSERT INTO quiz_attempts(id,user_id,lesson_id,choice,correct) VALUES($1,$2,$3,$4,$5)",
            [attemptId, user, lessonId, choice, correct],
          );
          await queueMail(q,user,"quiz",attemptId);
          if (correct)
            await q.rows(
              "UPDATE lessons SET completed_at=now(),due_on=current_date+3 WHERE id=$1 AND user_id=$2",
              [lessonId, user],
            );
        });
        return send({ correct, feedback: lesson.content.feedback });
      }
      if (action === "schedule") {
        const { date } = z.object({ date: z.iso.date() }).parse(body);
        await db.rows(
          "UPDATE lessons SET due_on=$1 WHERE id=$2 AND user_id=$3",
          [date, lessonId, user],
        );
        return send({ ok: true });
      }
    }
    if (resource === "mentor" && method === "POST") {
      const { question } = z
        .object({ question: str.min(1).max(1500) })
        .parse(body);
      const previous = await db.rows(
        "SELECT question,answer FROM mentor_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 3",
        [user],
      );
      const answer = await infer(
        db,
        user,
        "mentor",
        { question, skills: (await skills(db, user)).slice(0, 8), previous },
        z.object({ answer: str.min(1).max(3500) }),
      );
      await db.rows(
        "INSERT INTO mentor_messages(id,user_id,question,answer) VALUES($1,$2,$3,$4)",
        [randomUUID(), user, question, answer.answer],
      );
      return send(answer);
    }
    if (resource === "code" && param === "languages" && method === "GET")
      return send({ languages: await languages() });
    if (
      ((resource === "sql" && param === "execute") ||
        (resource === "code" && ["run", "submit"].includes(param))) &&
      method === "POST"
    ) {
      const v = z
        .object({
          source: str.min(1).max(resource === "sql" ? 12000 : 32000),
          interviewId: id.optional(),
          language: z.number().int().optional(),
          questionId: id.optional(),
          challenge: str.max(30).optional(),
          stdin: z.string().max(2000).default(""),
        })
        .parse(body);
      return send(
        await practice(
          db,
          user,
          resource,
          v.source,
          v.language,
          v.stdin,
          param === "submit",
          v.interviewId,
          v.challenge,
          v.questionId,
        ),
      );
    }
    if (resource === "account" && param === "export" && method === "GET")
      return send(await exportData(db, u), 200, {
        "content-disposition": 'attachment; filename="prepmate-export.json"',
      });
    if (
      resource === "account" &&
      param === "personalization" &&
      !action &&
      method === "DELETE"
    ) {
      z.object({ confirm: z.literal("RESET") }).parse(body);
      await db.tx(async (q) => {
        await q.rows("DELETE FROM interviews WHERE user_id=$1", [user]);
        await q.rows("DELETE FROM editor_drafts WHERE user_id=$1",[user]);
        await q.rows("DELETE FROM submissions WHERE user_id=$1", [user]);
        await q.rows("DELETE FROM mentor_messages WHERE user_id=$1", [user]);
        await q.rows("UPDATE ai_dispatch SET result=NULL WHERE user_id=$1", [
          user,
        ]);
      });
      return send({ ok: true });
    }
    if (resource === "account" && !param && method === "DELETE") {
      z.object({ confirm: z.literal("DELETE") }).parse(body);
      await deleteHostedIdentity(db, user);
      await db.rows("DELETE FROM users WHERE id=$1", [user]);
      return send({ ok: true }, 200, { "set-cookie": cookie("", 0) });
    }
    throw new Problem(404, "API route not found.");
  } catch (err) {
    if (err instanceof z.ZodError)
      return send(
        {
          error: err.issues
            .map((i) =>
              [i.path.join("."), i.message].filter(Boolean).join(" — "),
            )
            .slice(0, 4)
            .join(". "),
          requestId,
        },
        400,
      );
    if (err instanceof Problem)
      return send({ error: err.message, requestId }, err.status);
    const authFailure = new URL(r.url).pathname.startsWith("/api/v1/auth/");
    const dbCode = (err as {code?: unknown} | null)?.code;
    console.error(JSON.stringify({ event: authFailure ? "auth_failed" : "request_failed", requestId,
      code: typeof dbCode === "string" && /^[A-Z0-9_]{3,24}$/.test(dbCode) ? dbCode : undefined
    }));
    return send(
      { error: authFailure ? "PrepMate could not finish authentication. Retry or use Google. Reference " + requestId : "The request could not be completed.", requestId },
      500,
    );
  }
}
