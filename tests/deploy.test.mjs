import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import test from "node:test";
import proxy from "../deploy/frontend.mjs";

test("Production stops before database startup on invalid origin or missing hosted sign-in", () => {
  for (const [origin, message] of [["https://prep.example/path", /APP_ORIGIN/], ["https://prep.example", /SUPABASE_URL/]]) {
    const result = spawnSync(process.execPath, ["dist/server.mjs"], {
      env: {NODE_ENV:"production", APP_ORIGIN:origin}, encoding:"utf8", timeout:8000
    });
    assert.equal(result.status,1);
    assert.match(result.stderr,message);
  }
});

test("Frontend forwards session and request once and handles unavailable upstream", async t => {
  const env = {API_ORIGIN:"https://api.example"};
  const url = "https://prep.example/api/v1/session?page=2";
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (target, init) => {
    calls++;
    if (calls > 1) throw Error("offline");
    assert.equal(target.href,"https://api.example/api/v1/session?page=2");
    assert.equal(init.headers.get("cookie"),"session=test");
    assert.equal(init.headers.get("host"),null);
    assert.equal(init.redirect,"manual");
    assert.equal(await new Response(init.body).text(),"draft");
    return new Response("saved",{headers:{"set-cookie":"session=new; Secure"}});
  });
  for (const API_ORIGIN of ["http://api.example","https://prep.example","https://api.example/path"]) {
    assert.equal((await proxy.fetch(new Request(url),{API_ORIGIN})).status,503);
  }
  assert.equal((await proxy.fetch(new Request("https://prep.example/login"),env)).status,404);
  assert.equal(calls,0);
  const saved = await proxy.fetch(new Request(url,{method:"POST",body:"draft",headers:{cookie:"session=test",host:"prep.example"}}),env);
  assert.equal(await saved.text(),"saved");
  assert.equal(saved.headers.get("set-cookie"),"session=new; Secure");
  const failed = await proxy.fetch(new Request(url),env);
  assert.equal(failed.status,503);
  assert.match((await failed.json()).error,/saved progress/);
  assert.equal(calls,2);
});
