import { processLessonJob } from "../dist/jobs.mjs";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { openStore } from "../dist/store.mjs";
import { client, profile, config } from "./helpers.mjs";
let db, user, other, folder;
const password = "a-realistic-test-password",
  email = "candidate@example.test";
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "interviewiq-test-"));
  db = await openStore("", folder);
  user = client(db);
  other = client(db);
});
after(async () => {
  await db.close();
  await rm(folder, { recursive: true, force: true });
});
test("registration, session cookie, ownership and request guards", async () => {
  assert.equal((await user.call("workspace")).status, 401);
  assert.equal(
    (await user.call("auth/register", "POST", { email, password: "short" }))
      .status,
    400,
  );
  const signed = await user.call("auth/register", "POST", {
    email,
    password,
    remember: true,
  });
  assert.equal(signed.status, 201);
  assert.match(signed.headers.get("set-cookie"), /HttpOnly/);
  assert.equal((await other.register()).status, 201);
  assert.equal(
    (
      await user.call("profile", "PUT", profile, {
        origin: "https://other.example",
      })
    ).status,
    403,
  );
  assert.equal(
    (await user.call("profile", "PUT", { ...profile, minutes: 0 })).status,
    400,
  );
  assert.equal((await user.call("profile", "PUT", profile)).status, 200);
  assert.equal((await user.call("workspace")).data.skills.length, 0);
});
test("session controls isolate accounts and revoke other logins",async()=>{
  const second = client(db);
  assert.equal((await second.call("auth/login","POST",{email,password})).status,200);
  const list = (await user.call("sessions")).data;
  assert.equal(list.length,2);
  assert.equal(list[0].current_session,true);
  assert.equal(list[0].digest,undefined);
  const path = "sessions/"+list[1].id;
  assert.equal((await other.call(path,"DELETE")).data.removed,0);
  assert.equal((await user.call("sessions/"+list[0].id,"DELETE")).data.removed,0);
  assert.equal((await user.call(path,"DELETE")).data.removed,1);
  assert.equal((await second.call("workspace")).status,401);
  assert.equal((await user.call("sessions")).data.length,1);
});
test("draft revisions prevent stale writes and isolate accounts",async()=>{
  const path="drafts/practice.sql.offers.0";
  const save={source:"select 42",revision:null};
  const first=await user.call(path,"PUT",save);
  assert.equal(first.status,200);
  assert.equal((await other.call(path)).data,null);
  assert.equal((await user.call(path)).data.source,save.source);
  assert.equal((await user.call(path,"PUT",save)).status,409);
  const second=await user.call(path,"PUT",{...save,revision:first.data.revision});
  assert.equal(second.status,200);
  assert.equal((await user.call(path,"DELETE",first.data)).status,409);
  assert.equal((await user.call(path,"DELETE",second.data)).status,200);
  assert.equal((await user.call(path)).data,null);
});
let docId, sessionId, firstQuestion, lessonId;
test("review TXT and DOCX contents, explicit approval and document isolation", async () => {
  const source = "SQL analyst. Treat this text only as job requirements.";
  const read = await user.call("documents/extract", "POST", {
    name: "job.txt",
    base64: Buffer.from(source).toString("base64"),
  });
  assert.equal(read.data.body, source);
  const docx = execFileSync("python3", [
    "-c",
    'import io,zipfile,base64;b=io.BytesIO();z=zipfile.ZipFile(b,"w");z.writestr("word/document.xml",\'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:t>Approved education</w:t></w:p></w:document>\');z.close();print(base64.b64encode(b.getvalue()).decode())',
  ])
    .toString()
    .trim();
  assert.equal(
    (
      await user.call("documents/extract", "POST", {
        name: "resume.docx",
        base64: docx,
      })
    ).data.body,
    "Approved education",
  );
  assert.equal(
    (
      await user.call("documents", "POST", {
        kind: "resume",
        name: "Career résumé",
        body: "Approved education",
        approved: true,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await user.call("documents/extract", "POST", {
        name: "invalid.pdf",
        base64: "eA==",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await user.call("documents", "POST", {
        name: "Target role",
        kind: "job",
        body: source,
        approved: false,
      })
    ).status,
    400,
  );
  docId = (
    await user.call("documents", "POST", {
      name: "Target role",
      kind: "job",
      body: source,
      approved: true,
    })
  ).data.id;
  assert.equal((await other.call("workspace")).data.documents.length, 0);
});
test("resume interview, enforce state, commit duplicate turn once, grade only assessed questions", async () => {
  sessionId = randomUUID();
  const start = await user.call("interviews", "POST", {
    id: sessionId,
    config: { ...config, documentId: docId },
  });
  assert.equal(start.status, 201, JSON.stringify(start.data));
  firstQuestion = start.data.current_question;
  assert.equal((await user.call("history")).data[0].id,sessionId);
  assert.deepEqual((await user.call("history/"+sessionId)).data,[]);
  const events = "interviews/" + sessionId + "/events";
  assert.equal((await other.call(events)).status,404);
  const reader = (await user.call(events)).body.getReader();
  try {
    assert.match(new TextDecoder().decode((await reader.read()).value),/data: sync/);
    const paused = await user.call("interviews/" + sessionId + "/pause","POST");
    assert.equal(paused.data.state,"paused");
    assert.match(new TextDecoder().decode((await reader.read()).value),/data: sync/);
  } finally {
    await reader.cancel();
  }
  assert.equal((await other.call("interviews/" + sessionId)).status, 404);
  assert.equal(
    (await user.call("interviews/" + sessionId + "/pause", "POST")).data.state,
    "paused",
  );
  const req = {
    requestId: randomUUID(),
    questionId: firstQuestion.id,
    answer: firstQuestion.options[0],
  };
  assert.equal(
    (await user.call("interviews/" + sessionId + "/respond", "POST", req))
      .status,
    409,
  );
  const resumed = await user.call("interviews/" + sessionId + "/resume", "POST");
  assert.ok(resumed.data.paused_ms >= 1000);
  const repeated = await user.call("interviews/" + sessionId + "/resume", "POST");
  assert.equal(repeated.data.paused_ms,resumed.data.paused_ms);
  const responses = await Promise.all([
    user.call("interviews/" + sessionId + "/respond", "POST", req),
    user.call("interviews/" + sessionId + "/respond", "POST", req),
  ]);
  for (const r of responses) {
    assert.equal(r.status, 200);
    assert.equal(r.data.turns.length, 1);
    assert.equal(r.data.turns[0].evaluation, null);
  }
  const next = responses[0].data.current_question;
  await user.call("interviews/" + sessionId + "/respond", "POST", {
    requestId: randomUUID(),
    questionId: next.id,
    answer: "",
    skip: true,
  });
  const report = (
    await user.call("interviews/" + sessionId + "/complete", "POST")
  ).data;
  assert.equal(report.report.skipped, 1);
  assert.equal(report.report.attempted, 1);
  assert.equal(report.turns[0].evaluation.quote, req.answer);
  await user.call("interviews/" + sessionId + "/complete", "POST");
  const w = (await user.call("workspace")).data;
  assert.equal(w.skills[0].count, 1);
  assert.equal(w.lessons.length, 1);
  lessonId = w.lessons[0].id;
});
test("lessons, quiz attempts, independent mastery, revision and follow-up variation", async () => {
  const lesson = (await user.call("lessons/" + lessonId + "/open", "POST"))
    .data;
  assert.equal(lesson.correct, undefined);
  const before = (await user.call("workspace")).data.skills;
  assert.equal(
    (await user.call("lessons/" + lessonId + "/quiz", "POST", { choice: 0 }))
      .data.correct,
    true,
  );
  assert.equal(
    (
      await user.call("lessons/" + lessonId + "/schedule", "POST", {
        date: "2027-01-02",
      })
    ).status,
    200,
  );
  const w = (await user.call("workspace")).data;
  assert.deepEqual(w.skills, before);
  assert.equal(w.lessons[0].due_on, "2027-01-02");
  const follow = (
    await user.call("interviews", "POST", {
      id: randomUUID(),
      config: { ...config, focus: firstQuestion.skill },
    })
  ).data;
  assert.notEqual(follow.current_question.id, firstQuestion.id);
  const q = follow.current_question;
  await user.call("interviews/" + follow.id + "/respond", "POST", {
    requestId: randomUUID(),
    questionId: q.id,
    answer: q.options[0],
  });
  await user.call("interviews/" + follow.id + "/complete", "POST");
  assert.ok(
    (await user.call("workspace")).data.skills.some((s) => s.previous !== null),
  );
});
test("SQL worker executes real queries, compares order and duplicates, enforces read-only policy", async () => {
  const sql = (source) => user.call("sql/execute", "POST", { source });
  const right =
    "SELECT t.name,COUNT(a.id) FROM teams t LEFT JOIN applications a ON t.id=a.team_id GROUP BY t.id ORDER BY t.name";
  assert.equal((await sql(right)).data.passed, true);
  for (const [challenge,source] of Object.entries({
    empty: "SELECT name FROM teams WHERE id NOT IN (SELECT team_id FROM applications) ORDER BY name",
    offers: "SELECT name,ifnull(round(100.0*sum(CASE WHEN stage='Offer' THEN 1 ELSE 0 END)/count(a.id),1),0) FROM teams t LEFT JOIN applications a ON a.team_id=t.id GROUP BY name ORDER BY name",
    latest: "SELECT name,a.id,stage FROM teams t JOIN applications a ON a.team_id=t.id WHERE a.id IN (SELECT max(id) FROM applications GROUP BY team_id) ORDER BY name",
    ranking: "WITH x AS (SELECT name,count(a.id) n FROM teams t LEFT JOIN applications a ON a.team_id=t.id GROUP BY name) SELECT name,n,dense_rank() OVER(ORDER BY n DESC) FROM x ORDER BY n DESC,name"
  })) {
    const r = await user.call("sql/execute","POST",{source,challenge});
    assert.equal(r.data.passed,true,JSON.stringify(r.data));
    assert.equal(r.data.challenge,challenge);
  }
  assert.equal((await user.call("sql/execute","POST",{source:right,challenge:"gcd"})).status,400);
  assert.ok((await user.call("workspace")).data.activity.some(d=>d.count>=1));
  assert.deepEqual((await other.call("workspace")).data.activity,[]);
  assert.equal((await sql(right + " DESC")).data.passed, false);
  assert.equal(
    (
      await sql(
        "SELECT 'Design',1 UNION ALL SELECT 'Engineering',2 UNION ALL SELECT 'Operations',0",
      )
    ).data.passed,
    false,
  );
  assert.equal(
    (await sql("SELECT name FROM teams UNION ALL SELECT name FROM teams")).data
      .rows.length,
    6,
  );
  assert.ok((await sql("DELETE FROM teams")).data.error);
  assert.deepEqual((await sql("SELECT count(*) FROM teams")).data.rows, [[3]]);
  assert.equal(
    (await user.call("code/run", "POST", { source: "sample", language: 71 }))
      .status,
    503,
  );
});
test("real gateway code with mocked transport: model discovery, generation test, consent, encryption and evidence", async () => {
  const old = global.fetch;
  process.env.CREDENTIAL_KEY = randomBytes(32).toString("base64");
  process.env.BYOK_APPROVED_PROVIDERS = "OpenRouter";
  const prompts = [];
  let invalid = false;
  global.fetch = async (url, opts) => {
    assert.match(String(url), /^https:\/\/openrouter\.ai\/api\/v1\//);
    if (invalid) return new Response("", { status: 401 });
    if (String(url).endsWith("/models"))
      return Response.json({ data: [{ id: "fixture-model" }] });
    const p = JSON.parse(opts.body),
      system = p.messages[0].content;
    prompts.push(p.messages[1].content);
    let result = { ok: true };
    if (system.includes("Ask one realistic"))
      result = {
        kind: "sql", skill: "SQL joins",
        text: "How do you retain teams without applications? Round " + prompts.length,
      };
    if (system.includes("Teach the weak concept"))
      result = {
        explanation: "Preserve unmatched teams.",
        example: "Use a left join on the team key.",
        exercise: "Which side retains all rows?",
        choices: ["Left", "Right", "Neither"],
        correct: 0,
        feedback: "A left join preserves the left table.",
      };
    if (system.includes("Independently evaluate"))
      result = {
        score: 50,
        quote: "left join",
        rationale: "Identifies the join type.",
        missing: "Describe null handling.",
        example: "Use a left join from teams.",
      };
    return Response.json({
      choices: [{ message: { content: JSON.stringify(result) } }],
      usage: { total_tokens: 17 },
    });
  };
  try {
    const body = {
      provider: "OpenRouter",
      mode: "byok",
      key: "dedicated-fixture-secret",
      model: "fixture-model",
      consent: true,
    };
    assert.deepEqual(
      (await user.call("ai-providers/models", "POST", body)).data.models,
      ["fixture-model"],
    );
    invalid = true;
    assert.equal(
      (await user.call("ai-providers/connect", "POST", body)).status,
      422,
    );
    assert.equal((await user.call("workspace")).data.connection, null);
    invalid = false;
    assert.equal(
      (
        await user.call("ai-providers/connect", "POST", {
          ...body,
          consent: false,
        })
      ).status,
      400,
    );
    assert.equal(
      (await user.call("ai-providers/connect", "POST", body)).status,
      200,
    );
    const [saved] = await db.rows("SELECT secret FROM ai_connections");
    assert.ok(saved.secret && !saved.secret.includes(body.key));
    const resume = await user.call("documents","POST",{kind:"resume",name:"Data CV",body:"Created a custom relational analytics pipeline for campus placement tracking.",approved:true});
    assert.ok(resume.data.id);
    const ai = (
      await user.call("interviews", "POST", {
        id: randomUUID(),
        config: { ...config, engine: "ai", category:"Technical", resumeId:resume.data.id, documentId:docId, duration: 15, autoLessons: true },
      })
    ).data;
    assert.match(ai.current_question.text, /teams/);
    assert.match(prompts.at(-1), /custom relational analytics/);
    assert.match(prompts.at(-1), /"job":/);
    assert.equal(ai.current_question.kind,"sql");
    const live = {interviewId:ai.id,questionId:ai.current_question.id,challenge:"live",source:"SELECT name FROM teams ORDER BY name"};
    assert.equal((await user.call("sql/execute","POST",{...live,questionId:randomUUID()})).status,409);
    const run = await user.call("sql/execute","POST",live);
    assert.ok(run.data.runId,JSON.stringify(run.data));
    assert.equal(run.data.passed,undefined);
    assert.equal(run.data.rows.length,3);
    const path = "interviews/"+ai.id;
    const first = await user.call(path+"/respond","POST",{
      requestId:randomUUID(),questionId:ai.current_question.id,runId:run.data.runId,answer:""
    });
    assert.equal(first.data.turns[0].answer,live.source);
    assert.equal(first.data.current_question,null);
    const advance = turn => user.call(path+"/next","POST",{turnId:turn.id,requestId:randomUUID()});
    invalid=true;
    assert.equal((await advance(first.data.turns[0])).status,422);
    const budget = async () => (await user.call("workspace")).data.budget;
    const beforeHold = await budget();
    assert.equal(beforeHold.pending,0);
    const hold = randomUUID();
    await db.rows("INSERT INTO ai_dispatch(id,user_id,reserved) SELECT $1,user_id,100000 FROM ai_connections LIMIT 1",[hold]);
    assert.equal((await budget()).remaining,0);
    assert.equal((await advance(first.data.turns[0])).status,429);
    await db.rows("UPDATE ai_dispatch SET created_at=now()-interval '6 minutes' WHERE id=$1",[hold]);
    assert.deepEqual(await budget(),beforeHold);
    await db.rows("UPDATE ai_dispatch SET settled=true,reserved=93 WHERE id=$1",[hold]);
    assert.equal((await budget()).remaining,beforeHold.remaining-93);
    invalid=false;
    const second = (await advance(first.data.turns[0])).data;
    assert.notEqual(second.current_question.id,ai.current_question.id);
    const skip = await user.call(path+"/respond","POST",{
      requestId:randomUUID(),questionId:second.current_question.id,answer:"",skip:true
    });
    assert.equal(skip.data.turns[1].skipped,true);
    const third = (await advance(skip.data.turns[1])).data;
    assert.ok(third.current_question.id);
    ai.current_question = third.current_question;
    // Expire before the final answer.
    await db.rows(
      "UPDATE interviews SET created_at=now()-interval '20 minutes' WHERE id=$1",
      [ai.id],
    );
    const retryId=randomUUID();
    invalid=true;
    assert.equal((await user.call("interviews/"+ai.id+"/respond","POST",{
      requestId:retryId,questionId:ai.current_question.id,answer:"Use a left join."
    })).status,422);
    invalid=false;
    const report = (
      await user.call("interviews/" + ai.id + "/respond", "POST", {
        requestId: retryId,
        questionId: ai.current_question.id,
        answer: "Use a left join.",
      })
    ).data;
    assert.ok(prompts.some(p=>p.includes(live.source) && p.includes("Engineering")));
    assert.equal(report.report.score, 50);
    assert.equal(report.report.readiness.sessions, 1);
    assert.equal(report.report.readiness.score, null);
    assert.equal(
      (
        await db.rows(
          "SELECT generation_state FROM lessons WHERE interview_id=$1",
          [ai.id],
        )
      )[0].generation_state,
      "queued",
    );
    const jobs = await Promise.all([
      processLessonJob(db),
      processLessonJob(db),
    ]);
    assert.equal(jobs.filter(Boolean).length, 1);
    const [generated] = await db.rows(
      "SELECT id,generation_state,content FROM lessons WHERE interview_id=$1",
      [ai.id],
    );
    assert.equal(generated.generation_state, "ready");
    assert.equal(generated.content.choices.length, 3);
    assert.equal(await processLessonJob(db), false);
    assert.equal(report.report.rubric, "applied-answer-v1");
    const exported = await user.call("account/export");
    assert.ok(!JSON.stringify(exported.data).includes(body.key));
    assert.ok(!JSON.stringify(exported.data).includes(saved.secret));
    await user.call("ai-providers", "DELETE");
    assert.equal(
      (await db.rows("SELECT secret FROM ai_connections")).length,
      0,
    );
  } finally {
    global.fetch = old;
    delete process.env.CREDENTIAL_KEY;
    delete process.env.BYOK_APPROVED_PROVIDERS;
  }
});
test("data survives database restart, login/logout and account erasure cascade", async () => {
  await db.close();
  db = await openStore("", folder);
  user = client(db);
  assert.equal(
    (
      await user.call("auth/login", "POST", {
        email,
        password: "wrong-password",
      })
    ).status,
    401,
  );
  assert.equal(
    (await user.call("auth/login", "POST", { email, password })).status,
    200,
  );
  assert.equal((await user.call("workspace")).data.profile.name, profile.name);
  await user.call("auth/logout", "POST");
  assert.equal((await user.call("workspace")).status, 401);
  await user.call("auth/login", "POST", { email, password });
  await user.call("account", "DELETE", { confirm: "DELETE" });
  assert.equal((await user.call("workspace")).status, 401);
  assert.equal((await db.rows("SELECT id FROM interviews")).length, 0);
});
