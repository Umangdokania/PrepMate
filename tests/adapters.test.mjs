import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { openStore } from "../dist/store.mjs";
import { client, profile, config } from "./helpers.mjs";
import { execFileSync } from "node:child_process";
let db, user;
before(async () => {
  db = await openStore("", "memory://");
  user = client(db);
  await user.register();
  await user.call("profile", "PUT", profile);
});
after(() => db.close());
test("mocked provider transports exercise Gemini, Claude, Ollama and compatible request formats", async () => {
  const old = global.fetch;
  try {
    for (const provider of [
      "Gemini",
      "Anthropic",
      "Ollama",
      "OpenAI",
      "Groq",
      "DeepSeek",
    ]) {
      process.env[provider.toUpperCase() + "_API_KEY"] = "test-fixture";
      if (provider === "Ollama")
        process.env.OLLAMA_URL = "http://localhost:11434";
      let generated = false;
      global.fetch = async (url, opts) => {
        if (opts.method === "GET")
          return Response.json(
            provider === "Gemini"
              ? {
                  models: [
                    {
                      name: "models/test",
                      supportedGenerationMethods: ["generateContent"],
                    },
                  ],
                }
              : provider === "Ollama"
                ? { models: [{ name: "test" }] }
                : { data: [{ id: "test" }] },
          );
        const b = JSON.parse(opts.body);
        generated = true;
        let payload;
        if (provider === "Gemini") {
          assert.ok(b.systemInstruction.parts);
          assert.equal(opts.headers["x-goog-api-key"], "test-fixture");
          payload = {
            candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
            usageMetadata: { totalTokenCount: 11 },
          };
        } else if (provider === "Anthropic") {
          assert.equal(opts.headers["anthropic-version"], "2023-06-01");
          assert.ok(b.system);
          payload = {
            content: [{ text: '{"ok":true}' }],
            usage: { input_tokens: 6, output_tokens: 5 },
          };
        } else if (provider === "Ollama") {
          assert.equal(new URL(url).hostname, "localhost");
          payload = {
            message: { content: '{"ok":true}' },
            prompt_eval_count: 6,
            eval_count: 5,
          };
        } else {
          assert.ok(opts.headers.Authorization);
          assert.ok(b.messages);
          payload = {
            choices: [{ message: { content: '{"ok":true}' } }],
            usage: { total_tokens: 11 },
          };
        }
        return Response.json(payload);
      };
      const body = {
        provider,
        mode: provider === "Ollama" ? "local" : "managed",
        model: "test",
        consent: true,
      };
      assert.deepEqual(
        (await user.call("ai-providers/models", "POST", body)).data.models,
        ["test"],
      );
      assert.equal(
        (await user.call("ai-providers/connect", "POST", body)).status,
        200,
      );
      assert.equal(generated, true);
      delete process.env[provider.toUpperCase() + "_API_KEY"];
      delete process.env.OLLAMA_URL;
    }
  } finally {
    global.fetch = old;
  }
});
test("mocked Judge0 API keeps hidden cases server-side and attaches actual adapter results to the interview", async () => {
  const old = global.fetch;
  process.env.JUDGE0_URL = "https://judge.example.test";
  let output = "";
  global.fetch = async (url, opts) => {
    assert.equal(new URL(url).origin, "https://judge.example.test");
    if (String(url).endsWith("/languages"))
      return Response.json([
        { id: 71, name: "Python (3.11)" },
        { id: 99, name: "Unsupported runtime" },
      ]);
    if (opts.method === "POST") {
      const b = JSON.parse(opts.body);
      assert.equal(b.enable_network, false);
      assert.ok(b.cpu_time_limit);
      output = String(
        b.stdin
          .split(" ")
          .map(Number)
          .reduce((a, c) => a + c, 0),
      );
      return Response.json({ token: "fixture-token" });
    }
    return Response.json({
      status: { id: 3, description: "Accepted" },
      stdout: output,
      time: "0.01",
      memory: 1000,
    });
  };
  try {
    const id = randomUUID();
    await user.call("interviews", "POST", {
      id,
      config: { ...config, category: "Coding" },
    });
    const r = await user.call("code/submit", "POST", {
      source: "print(sum(map(int,input().split())))",
      language: 71,
      interviewId: id,
    });
    assert.deepEqual(r.data, { passed: 4, total: 4, score: 100, challenge: "sum", language: 71 });
    const questionId = randomUUID();
    await db.rows("UPDATE interviews SET current_question=$1 WHERE id=$2", [
      JSON.stringify({id:questionId,kind:"code",skill:"Algorithms",text:"Compute the total.",sampleInput:"10 13",sampleOutput:"24"}),id]);
    const live = await user.call("code/run","POST",{
      source:"print(sum(map(int,input().split())))", language:71, stdin:"10 13",
      challenge:"live", questionId, interviewId:id
    });
    assert.equal(live.data.output,"23");
    assert.ok(live.data.runId);
    assert.equal(live.data.status,"Wrong output");
    assert.equal(live.data.expected,"24");
    assert.equal(live.data.samplePassed,false);
    const report = await user.call("interviews/" + id + "/complete", "POST");
    assert.equal(report.data.practical.length, 2);
    assert.equal(
      (
        await user.call("code/run", "POST", {
          source: "pass",
          language: 71,
          interviewId: id,
        })
      ).status,
      409,
    );
  } finally {
    global.fetch = old;
    delete process.env.JUDGE0_URL;
  }
});
test("admin guard, reminder preferences, feedback, transcript disposal and zero-evidence reports", async () => {
  assert.equal((await user.call("admin")).status, 403);
  assert.equal(
    (await user.call("admin", "POST", { dailyCalls: 999 })).status,
    403,
  );
  assert.equal(
    (
      await user.call("preferences", "PUT", {
        reminders: false,
        timezone: "Invalid/Timezone",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await user.call("preferences", "PUT", {
        reminders: false,
        timezone: "Asia/Kolkata",
      })
    ).status,
    200,
  );
  assert.equal(
    (await user.call("feedback", "POST", { body: "Support request fixture" }))
      .status,
    201,
  );
  const id = randomUUID(),
    s = (
      await user.call("interviews", "POST", {
        id,
        config: { ...config, retainTranscript: false },
      })
    ).data;
  await user.call("interviews/" + id + "/respond", "POST", {
    requestId: randomUUID(),
    questionId: s.current_question.id,
    answer: s.current_question.options[0],
  });
  const ended = (await user.call("interviews/" + id + "/complete", "POST"))
    .data;
  assert.equal(ended.turns[0].answer, "");
  assert.equal(ended.turns[0].evaluation.quote, "");
  assert.equal(ended.report.attempted, 1);
  const empty = randomUUID();
  await user.call("interviews", "POST", { id: empty, config });
  const e = (await user.call("interviews/" + empty + "/complete", "POST")).data;
  assert.equal(e.report.score, null);
});
test("reset removes preparation history and preserves profile and account; unknown deletion route is rejected", async () => {
  assert.equal(
    (await user.call("account/unknown", "DELETE", { confirm: "DELETE" }))
      .status,
    404,
  );
  assert.equal(
    (await user.call("account/personalization", "DELETE", { confirm: "RESET" }))
      .status,
    200,
  );
  const w = (await user.call("workspace")).data;
  assert.equal(w.profile.role, profile.role);
  assert.equal(w.interviews.length, 0);
  assert.equal(w.skills.length, 0);
  assert.equal(w.lessons.length, 0);
  assert.equal(w.submissions.length, 0);
});
test("PDF extraction reads a real one-page text PDF when Poppler is installed", async (t) => {
  try {
    execFileSync(process.env.PDFTOTEXT || "pdftotext", ["-v"], {
      stdio: "ignore",
    });
  } catch {
    t.skip("Poppler unavailable");
    return;
  }
  const stream = "BT /F1 12 Tf 10 50 Td (SQL analyst experience) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((v, i) => {
    offsets.push(pdf.length);
    pdf += i + 1 + " 0 obj\n" + v + "\nendobj\n";
  });
  const offset = pdf.length;
  pdf +=
    "xref\n0 6\n0000000000 65535 f \n" +
    offsets
      .slice(1)
      .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
      .join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    offset +
    "\n%%EOF";
  const result = await user.call("documents/extract", "POST", {
    name: "resume.pdf",
    base64: Buffer.from(pdf).toString("base64"),
  });
  assert.equal(result.data.body, "SQL analyst experience");
});

test("Gemini excludes speech and image models and prefers stable Flash",async t=>{
  const old=global.fetch;
  process.env.GEMINI_API_KEY="fixture";
  t.after(()=>{global.fetch=old;delete process.env.GEMINI_API_KEY});
  let calls=0;
  global.fetch=async()=>{
    calls++;
    if(calls===2) return Response.json({models:["gemini-3-flash","gemini-3-flash-lite"].map(id=>({name:"models/"+id,supportedGenerationMethods:["generateContent"]}))});
    return Response.json({nextPageToken:"page2",models:["gemini-2.5-flash-preview-tts","gemini-3-pro-image-preview","gemini-3-pro","gemini-3-flash"].map(id=>({name:"models/"+id,supportedGenerationMethods:["generateContent"]}))});
  };
  const data={mode:"managed",provider:"Gemini",consent:true,model:"gemini-2.5-flash-preview-tts"};
  assert.deepEqual((await user.call("ai-providers/models","POST",data)).data.models,["gemini-3-flash","gemini-3-flash-lite","gemini-3-pro"]);
  assert.equal((await user.call("ai-providers/connect","POST",data)).status,422);
  assert.equal(calls,2);
});

test("Gemini connection retries temporary downtime once and preserves saved model after rejection", async t => {
  const old = global.fetch;
  process.env.GEMINI_API_KEY = "fixture";
  t.after(() => { global.fetch = old; delete process.env.GEMINI_API_KEY; });
  const user = client(db);
  await user.register();
  const deadlines = [];
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal,"timeout",ms => { deadlines.push(ms); return timeout(ms); });
  let calls = 0;
  global.fetch = async () => {
    calls++;
    if (calls === 1) return new Response("", {status:503});
    if (calls > 2) return new Response("", {status:403});
    return Response.json({candidates:[{content:{parts:[{text:'{"ok":true}'}]}}],usageMetadata:{totalTokenCount:10}});
  };
  const config = {mode:"managed",provider:"Gemini",consent:true,model:"gemini-3.5-flash"};
  assert.equal((await user.call("ai-providers/connect","POST",config)).status,200);
  assert.equal(calls,2);
  assert.ok(deadlines.includes(65000));
  const failed = await user.call("ai-providers/connect","POST",{...config,model:"gemini-3.6-flash"});
  assert.equal(calls,3);
  assert.match(failed.data.error,/gemini-3.6-flash.*denied access/);
  assert.equal((await user.call("workspace")).data.connection.model,config.model);
});

test("Gemini quota feedback separates provider limits from local token holds", async t => {
  const old = global.fetch;
  process.env.GEMINI_API_KEY = "fixture";
  t.after(() => { global.fetch = old; delete process.env.GEMINI_API_KEY; });
  const clientSession = client(db);
  await clientSession.register();
  global.fetch = async () => Response.json({error:{message:"private error",details:[
    {violations:[{quotaId:"GenerateRequestsPerMinutePerProject"}]},{retryDelay:"24.3s"}
  ]}}, {status:429});
  const failed = await clientSession.call("ai-providers/connect","POST",
    {mode:"managed",provider:"Gemini",model:"gemini-3.5-flash",consent:true});
  assert.equal(failed.status,429);
  assert.match(failed.data.error,/Gemini reached a per-minute limit.*Retry in 25 seconds/);
  assert.doesNotMatch(failed.data.error,/private error/);
});

test("Gemini skip uses private alternate and grading returns a follow-up within the account cap",async t=>{
  const old=global.fetch;
  process.env.GEMINI_API_KEY="fixture";
  t.after(()=>{global.fetch=old;delete process.env.GEMINI_API_KEY});
  const candidate=client(db),other=client(db);
  await candidate.register();
  await other.register();
  await candidate.call("profile","PUT",profile);
  const item=text=>({kind:"sql",skill:"SQL",text});
  const messages=[{ok:true},{...item("List teams by name"),alternate:item("Count all applications")},
    {score:90,quote:"COUNT",rationale:"Correct",missing:"",example:"COUNT(*)",nextQuestion:item("Group applications by stage")}];
  let calls=0;
  global.fetch=async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(messages[calls++])}]}}],usageMetadata:{totalTokenCount:100}});
  const link={mode:"managed",provider:"Gemini",model:"gemini-3.5-flash",consent:true};
  assert.ok((await candidate.call("ai-providers/connect","POST",{...link,tokenLimit:50001})).status>=400);
  assert.equal((await candidate.call("ai-providers/connect","POST",link)).status,200);
  const id=randomUUID();
  const room=await candidate.call("interviews","POST",{id,config:{...config,engine:"ai"}});
  assert.equal(room.status,201,JSON.stringify(room.data));
  assert.equal(room.data.current_question.alternate,undefined);
  const respond=(q,skip,answer)=>candidate.call("interviews/"+id+"/respond","POST",{questionId:q.id,requestId:randomUUID(),skip,answer});
  const skipped=await respond(room.data.current_question,true,"");
  assert.equal(skipped.data.current_question.text,"Count all applications");
  assert.equal(calls,2);
  const graded=await respond(skipped.data.current_question,false,"SELECT COUNT(*) FROM applications");
  assert.equal(graded.data.current_question.text,"Group applications by stage");
  assert.equal(calls,3);
  assert.equal((await candidate.call("workspace")).data.budget.remaining,49700);
  assert.equal((await other.call("workspace")).data.budget.remaining,50000);
});

test("technical coding opener survives a 19-second Gemini response without duplicate requests",async t=>{
  const old=global.fetch;
  process.env.GEMINI_API_KEY="fixture";
  t.after(()=>{global.fetch=old;delete process.env.GEMINI_API_KEY});
  const candidate=client(db);
  await candidate.register();
  await candidate.call("profile","PUT",profile);
  let calls=0;
  global.fetch=async (_,opts)=>{
    calls++;
    const probe=calls===1;
    if(!probe){
      const payload=JSON.parse(JSON.parse(opts.body).contents[0].parts[0].text);
      assert.equal(payload.round,"code");
      assert.equal(payload.nextRound,undefined);
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(resolve,19000);
        opts.signal.addEventListener("abort",()=>{clearTimeout(timer);reject(opts.signal.reason)},{once:true});
      });
    }
    const data=probe ? {ok:true} : {skill:"Parsing",kind:"code",text:"Count the words in a line.",sampleInput:"one two",sampleOutput:"2"};
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(data)}]}}],usageMetadata:{totalTokenCount:100}});
  };
  const link={mode:"managed",provider:"Gemini",model:"gemini-3.5-flash",consent:true};
  assert.equal((await candidate.call("ai-providers/connect","POST",link)).status,200);
  const room=await candidate.call("interviews","POST",{id:randomUUID(),config:{...config,engine:"ai",category:"Technical",includeBoth:true}});
  assert.equal(room.status,201,JSON.stringify(room.data));
  assert.equal(room.data.current_question.kind,"code");
  assert.equal(calls,2);
});

test("Gemini 503 recovers startup, SQL grading and next question with one committed answer",async t=>{
  const old=global.fetch;
  process.env.GEMINI_API_KEY="fixture";
  t.after(()=>{global.fetch=old;delete process.env.GEMINI_API_KEY});
  const candidate=client(db);
  await candidate.register();
  await candidate.call("profile","PUT",profile);
  const models=[];
  const question=text=>({text,kind:"sql",skill:"SQL"});
  const responses=[{ok:true},{ok:true},503,question("List teams in alphabetical order"),503,503,
    {score:90,quote:"SELECT",rationale:"Good",missing:"",example:"SELECT name FROM teams"},
    503,503,503,question("Count applications by team")];
  global.fetch=async (url,opts)=>{
    models.push(String(url).split("/models/")[1].split(":")[0]);
    const data=responses.shift();
    if(data===503) return new Response("",{status:503,headers:{"Retry-After":"0"}});
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(data)}]}}],usageMetadata:{totalTokenCount:90}});
  };
  const model="gemini-3.5-flash",backup="gemini-3-flash-lite";
  const link={mode:"managed",provider:"Gemini",model,preferences:{backup},consent:true};
  assert.equal((await candidate.call("ai-providers/connect","POST",link)).status,200);
  const id=randomUUID(),path="interviews/"+id;
  const start=await candidate.call("interviews","POST",{id,config:{...config,engine:"ai"}});
  assert.equal(start.status,201,JSON.stringify(start.data));
  const questionId=start.data.current_question.id;
  const run=await candidate.call("sql/execute","POST",{interviewId:id,questionId,challenge:"live",source:"SELECT name FROM teams ORDER BY name"});
  assert.ok(run.data.runId,JSON.stringify(run.data));
  const payload={requestId:randomUUID(),questionId,runId:run.data.runId,answer:""};
  const answer=await candidate.call(path+"/respond","POST",payload);
  assert.equal(answer.status,200,JSON.stringify(answer.data));
  assert.equal(answer.data.turns.length,1);
  assert.equal((await candidate.call(path+"/respond","POST",payload)).data.turns.length,1);
  assert.deepEqual(models,[model,backup,model,model,model,model,backup]);
  const next={turnId:answer.data.turns[0].id,requestId:randomUUID()};
  const busy=await candidate.call(path+"/next","POST",next);
  assert.equal(busy.status,503);
  assert.match(busy.data.error,/Gemini is busy/);
  const recovered=await candidate.call(path+"/next","POST",next);
  assert.equal(recovered.data.current_question.text,"Count applications by team");
  assert.equal(recovered.data.turns.length,1);
  assert.equal((await candidate.call("workspace")).data.budget.remaining,49550);
  assert.equal(responses.length,0);
});
