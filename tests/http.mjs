import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { profile, config } from "./helpers.mjs";

const directory = await mkdtemp(join(tmpdir(), "iiq-http-"));
const port = Number(process.env.TEST_PORT || 4382);
const sqlPort = Number(process.env.TEST_SQL_PORT || 4383);
const origin = "http://127.0.0.1:" + port;
const sqlOrigin = "http://127.0.0.1:" + sqlPort;
const sql = spawn("python3", ["-I", "workers/service.py"], {
  env: {
    PATH: process.env.PATH,
    SQL_WORKER_BIND: "127.0.0.1",
    SQL_WORKER_PORT: String(sqlPort),
  },
  stdio: "inherit",
});
const web = spawn(process.execPath, ["dist/server.mjs"], {
  env: {
    ...process.env,
    NODE_ENV: "test",
    PORT: String(port),
    HOST: "127.0.0.1",
    APP_ORIGIN: origin,
    DATABASE_URL: process.env.TEST_DATABASE_URL || "",
    DATA_DIR: directory,
    SQL_SERVICE_URL: sqlOrigin,
    SUPABASE_URL: "",
    SUPABASE_PUBLISHABLE_KEY: "",
  },
  stdio: "inherit",
});
let cookie = "";
async function request(path, method = "GET", body) {
  const res = await fetch(origin + "/api/v1/" + path, {
    method,
    headers: { origin, cookie, "content-type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  if (res.headers.has("set-cookie"))
    cookie = res.headers.get("set-cookie").split(";")[0];
  const data = await res.json();
  assert.ok(
    res.ok,
    method +
      " " +
      path +
      " returned " +
      res.status +
      " " +
      JSON.stringify(data),
  );
  return data;
}
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (web.exitCode !== null || sql.exitCode !== null)
      throw Error("Test service exited during startup");
    try {
      ready = (await request("health")).status === "ready";
    } catch {}
    if (ready) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, "API startup timed out");
  assert.deepEqual(await (await fetch(sqlOrigin + "/health")).json(), {status:"ready"});
  await request("auth/register", "POST", {
    email: randomUUID() + "@example.test",
    password: "http-smoke-test-password",
  });
  await request("profile", "PUT", profile);
  const doc = await request("documents", "POST", {
    name: "Analyst role",
    body: "SQL and communication",
    approved: true,
    kind: "job",
  });
  const id = randomUUID(),
    s = await request("interviews", "POST", {
      id,
      config: { ...config, documentId: doc.id },
    });
  await request("interviews/" + id + "/respond", "POST", {
    requestId: randomUUID(),
    questionId: s.current_question.id,
    answer: s.current_question.options[0],
  });
  const practical = await request("sql/execute", "POST", {
    interviewId: id,
    source:
      "SELECT t.name,COUNT(a.id) FROM teams t LEFT JOIN applications a ON a.team_id=t.id GROUP BY t.id ORDER BY t.name",
  });
  assert.equal(practical.passed, true);
  const report = await request("interviews/" + id + "/complete", "POST");
  assert.equal(report.practical.length, 1);
  assert.equal(report.report.attempted, 1);
  const w = await request("workspace");
  assert.equal(w.lessons.length, 1);
  assert.equal(w.skills[0].count, 1);
  const lesson = w.lessons[0];
  await request("lessons/" + lesson.id + "/open", "POST");
  assert.equal(
    (await request("lessons/" + lesson.id + "/quiz", "POST", { choice: 0 }))
      .correct,
    true,
  );
  const assessment = await request("interviews", "POST", {
    id: randomUUID(),
    config: { ...config, focus: lesson.skill },
  });
  assert.notEqual(assessment.current_question.id, s.current_question.id);
  assert.equal((await request("account/export")).interviews.length, 2);
  await request("account", "DELETE", { confirm: "DELETE" });
  console.log("HTTP candidate journey and private SQL service passed.");
} finally {
  for (const child of [web, sql]) {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, "exit");
      child.kill("SIGTERM");
      await stopped;
    }
  }
  await rm(directory, { recursive: true, force: true });
}
