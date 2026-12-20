import {localEnabled,localLanguages,localRun} from "./local-runner";
import { randomUUID } from "node:crypto";
import type { Store } from "../../packages/database/store";
import { Problem } from "../../packages/shared/types";
import { worker } from "./documents";
import { throttle } from "./auth";
import { challenges } from "../../packages/shared/challenges";
import { tests } from "./cases";
const allowed =
  /^(C\s*\(|C\+\+|C#|Java\s*\(|Python\s*\(3|JavaScript|TypeScript|Go\s*\(|Rust|Kotlin|PHP)/i;
async function judge(path: string, body?: unknown) {
  if (!process.env.JUDGE0_URL)
    throw new Problem(503, "The code runner is not configured.");
  const result = await fetch(new URL(path, process.env.JUDGE0_URL), {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      ...(process.env.JUDGE0_TOKEN
        ? { "X-Auth-Token": process.env.JUDGE0_TOKEN }
        : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  }).catch(() => {
    throw new Problem(503, "The code runner could not be reached.");
  });
  if (!result.ok)
    throw new Problem(503, "The isolated code runner rejected this request.");
  return result.json() as Promise<unknown>;
}
export async function languages() {
  if (localEnabled()) return localLanguages;
  const data = await judge("/languages");
  if (!Array.isArray(data)) throw new Problem(502, "Invalid runner response.");
  return (data as { id: number; name: string }[]).filter(
    (l) => Number.isInteger(l.id) && allowed.test(l.name),
  );
}
type Run = {
  status?: { id: number; description: string };
  stdout?: string;
  stderr?: string;
  compile_output?: string;
  time?: string;
  memory?: number;
};
async function execute(source: string, language: number, stdin: string) {
  if (localEnabled()) return localRun(source,language,stdin);
  const submitted = (await judge(
    "/submissions?base64_encoded=false&wait=false",
    {
      source_code: source,
      language_id: language,
      stdin,
      cpu_time_limit: 2,
      wall_time_limit: 4,
      memory_limit: 131072,
      max_processes_and_or_threads: 48,
      enable_network: false,
      max_file_size: 256,
    },
  )) as { token?: string };
  if (!submitted.token)
    throw new Problem(502, "The runner did not acknowledge the submission.");
  for (let i = 0; i < 24; i++) {
    const run = (await judge(
      "/submissions/" +
        encodeURIComponent(submitted.token) +
        "?base64_encoded=false",
    )) as Run;
    if (run.status && run.status.id > 2) return run;
    await new Promise((r) => setTimeout(r, 450));
  }
  throw new Problem(503, "Execution timed out. No score was recorded.");
}
export async function practice(
  db: Store,
  user: string,
  kind: "sql" | "code",
  source: string,
  language: number | undefined,
  stdin: string,
  submit: boolean,
  interviewId?: string,
  challenge = challenges[kind][0][0],
  questionId?: string,
) {
  const live = challenge === "live";
  if (live && (!questionId || !interviewId || submit))
    throw new Problem(400, "Run this task inside its interview.");
  if (!live && !challenges[kind].some(([key]) => key === challenge))
    throw new Problem(400, "Unknown challenge.");
  await throttle(db, "practice/" + user, 30, 600);
  if (
    interviewId &&
    !(
      await db.rows(
        live ? "SELECT id FROM interviews WHERE id=$1 AND user_id=$2 AND state='active' AND current_question->>'kind'=$3 AND current_question->>'id'=$4" :
        "SELECT id FROM interviews WHERE id=$1 AND user_id=$2 AND state='active' AND config->>'category'=$3",
        live ? [interviewId,user,kind,questionId] : [interviewId, user, kind === "sql" ? "SQL" : "Coding"],
      )
    ).length
  )
    throw new Problem(409, "Open an active interview in this subject.");
  let result: Record<string, unknown>;
  if (kind === "sql") {
    if (process.env.SQL_SERVICE_URL) {
      const remote = await fetch(
        new URL("/execute", process.env.SQL_SERVICE_URL),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ source, challenge }),
          redirect: "error",
          signal: AbortSignal.timeout(6500),
        },
      ).catch(() => {
        throw new Problem(503, "SQL worker unavailable.");
      });
      if (!remote.ok)
        throw new Problem(
          422,
          "SQL worker rejected the request or exceeded its resource limit.",
        );
      result = (await remote.json()) as Record<string, unknown>;
    } else if (process.env.NODE_ENV === "production")
      throw new Problem(503, "Configure the private SQL execution service.");
    else
      result = JSON.parse(
        await worker(
          "python3",
          ["-I", "workers/sql.py"],
          JSON.stringify({ source, challenge }),
          1000000,
        ),
      );
  } else {
    if (!language || !(await languages()).some((l) => l.id === language))
      throw new Problem(400, "Choose a supported language.");
    if (submit) {
      const cases = tests[challenge];
      let passed = 0;
      for (const [input, expected] of cases) {
        const r = await execute(source, language, input);
        if (r.status?.id === 3 && r.stdout?.trim() === expected) passed++;
      }
      result = {
        passed,
        total: cases.length,
        score: Math.round((100 * passed) / cases.length),
      };
    } else {
      const r = await execute(source, language, stdin);
      result = {
        status: r.status?.description,
        output: (r.stdout || r.compile_output || r.stderr || "").slice(
          0,
          12000,
        ),
        seconds: r.time,
        memoryKiB: r.memory,
      };
    }
  }
  const runId = randomUUID();
  if (live) {
    delete result.passed;
    result.questionId = questionId;
    if (kind === "code") {
      result.stdin = stdin;
      if (result.status === "Accepted") {
        const [row] = await db.rows<{sample:string; expected:string}>(
          "SELECT current_question->>'sampleInput' AS sample,current_question->>'sampleOutput' AS expected FROM interviews WHERE id=$1 AND user_id=$2 AND current_question->>'id'=$3",
          [interviewId,user,questionId]);
        const normalize = (v:string) => v.replace(/\r\n/g,"\n").trimEnd();
        result.status = "Program ran. Output not checked.";
        if (row?.expected && normalize(row.sample ?? "") === normalize(stdin)) {
          result.expected = row.expected;
          result.samplePassed = normalize(String(result.output)) === normalize(row.expected);
          result.status = result.samplePassed ? "Sample passed" : "Wrong output";
        }
      }
    }
  }
  result.challenge = challenge;
  if (kind === "code") result.language = language;
  await db.tx(async (q) => {
    if (
      interviewId &&
      !(
        await q.rows(
          "SELECT id FROM interviews WHERE id=$1 AND user_id=$2 AND state='active' FOR UPDATE",
          [interviewId, user],
        )
      ).length
    )
      throw new Problem(409, "Session ended before the result was saved.");
    await q.rows(
      "INSERT INTO submissions(id,user_id,kind,source,result,interview_id) VALUES($1,$2,$3,$4,$5,$6)",
      [
        runId,
        user,
        kind,
        source,
        JSON.stringify(result),
        interviewId || null,
      ],
    );
  });
  return live ? {...result,runId} : result;
}
