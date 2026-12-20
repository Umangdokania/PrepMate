import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { randomUUID } from "node:crypto";
import { openStore } from "../dist/store.mjs";
import { handle } from "../dist/api.mjs";
import { origin } from "./helpers.mjs";
test("DOM candidate journey through the real React UI, API and PostgreSQL engine", async () => {
  const db = await openStore("", "memory://");
  const bundle = await build({
    entryPoints: ["apps/web/main.tsx"],
    bundle: true,
    write: false,
    format: "iife",
    outdir: "unused",
    loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const dom = new JSDOM('<div id="root"></div>', {
    url: origin,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window: w } = dom;
  let cookie = "";
  w.scrollTo = () => {};
  w.confirm = () => true;
  Object.defineProperty(w, "crypto", { value: { randomUUID } });
  w.fetch = async (path, opts = {}) => {
    const req = new Request(new URL(path, w.location.href), {
      ...opts,
      headers: { ...opts.headers, origin, cookie },
    });
    const res = await handle(db, req);
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    return res;
  };
  const wait = async (fn) => {
    for (let i = 0; i < 240; i++) {
      const result = fn();
      if (result) return result;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw Error(
      "UI wait timed out at " +
        w.location.pathname +
        " " +
        w.document.body.textContent.slice(-650),
    );
  };
  const item = (sel, text) =>
    [...w.document.querySelectorAll(sel)].find(
      (n) => n.textContent.trim() === text,
    );
  const click = async (sel, text) =>
    (await wait(() => item(sel, text))).click();
  const field = (label, value) => {
    const input = [...w.document.querySelectorAll("label")]
      .find((el) => el.textContent.startsWith(label))
      ?.querySelector("input,textarea");
    assert.ok(input, label);
    const proto =
      input.tagName === "INPUT"
        ? w.HTMLInputElement.prototype
        : w.HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(input, value);
    input.dispatchEvent(new w.Event("input", { bubbles: true }));
  };
  try {
    w.eval(bundle.outputFiles.find((f) => f.path.endsWith(".js")).text);
    await click("button", "Cache repeated reads");
    assert.match(w.document.body.textContent, /keep prices current/);
    await click("a", "Get started");
    await wait(() => item("h1", "Create your account"));
    field("Email address", "ui@example.test");
    field("Password", "test-passphrase-long");
    await click("button", "Create account");
    await wait(() => item("h1", "Set up your workspace"));
    field("Full name", "Sam");
    field("Target role", "Data analyst");
    await click("button", "Continue");
    await wait(() => item("span", "Degree"));
    await click("button", "Continue");
    await click("button", "Save profile");
    await wait(() => item("h1", "Welcome, Sam."));
    const menu = w.document.querySelector(".mobile-menu");
    menu.click();
    await wait(() => w.document.activeElement.matches(".mobile-close"));
    assert.ok(w.document.querySelector("main[inert]"));
    w.document.dispatchEvent(new w.KeyboardEvent("keydown", {key:"Escape"}));
    await wait(() => w.document.activeElement === menu);
    assert.equal(menu.getAttribute("aria-expanded"),"false");
    assert.equal(w.document.querySelector("main[inert]"), null);
    menu.click();
    await wait(() => w.document.querySelector(".nav-shade"));
    await click("a", "Mock interview");
    await wait(() => w.location.pathname === "/app/setup");
    w.document.querySelector("aside .brand").click();
    await wait(() => item("h1", "Welcome, Sam."));
    assert.equal(w.location.pathname, "/app/dashboard");
    w.history.pushState({}, "", "/");
    w.dispatchEvent(new w.Event("popstate"));
    await wait(() => item("a", "Dashboard"));
    assert.equal(item("a", "Log in"), undefined);
    w.document.querySelector(".topbar .brand").click();
    await click("a", "Start practicing");
    await click("button", "Test microphone and playback");
    await wait(() => w.document.body.textContent.includes("Browser dictation is unavailable"));
    await click("button", "Close voice check");
    w.SpeechRecognition = class {
      start() { this.onresult({resultIndex: 0, results: [{0: {transcript: "Microphone check"}, isFinal: true}]}); }
      stop() { this.onend(); }
      abort() {}
    };
    await click("button", "Test microphone and playback");
    await click("button", "Dictate answer");
    await wait(() => w.document.body.textContent.includes("Microphone check"));
    await click("button", "Stop dictation");
    await click("button", "Close voice check");
    const utterances = [];
    w.speechSynthesis = Object.assign(new w.EventTarget(), {
      getVoices: () => [],
      cancel() {},
      speak: utterance => utterances.push(utterance.text),
    });
    w.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    await click("button", "Review setup");
    await click("button", "Start interview");
    await wait(() => w.document.querySelector(".answers button"));
    assert.equal(utterances.length, 0);
    await click("summary","Voice settings");
    const automatic = await wait(() => item("label","Read each question automatically"));
    automatic.querySelector("input").click();
    await wait(() => utterances.length === 1);
    const first = w.document.querySelector(".answers button");
    first.click();
    await wait(() => item("button","Submit answer")?.disabled === false);
    await click("button", "Submit answer");
    await wait(() =>
      w.document.querySelector(".room-history details summary")?.textContent.includes("1."),
    );
    await wait(() => utterances.length === 2);
    assert.notEqual(utterances[0], utterances[1]);
    await click("button", "End interview");
    await wait(() => item("h1", "Your interview report"));
    await click("a", "See lessons");
    await click("button", "Open");
    await wait(() => w.document.querySelector(".answers button"));
    w.document.querySelector(".answers button").click();
    await click("button", "Check answer");
    await wait(() => w.document.body.textContent.includes("Correct."));
    await click("a", "Try again");
    await wait(() => item("h1", "Plan your interview"));
    assert.ok(
      [...w.document.querySelectorAll("input")].some(
        (e) => e.value === "SQL joins",
      ),
    );
    await click("a", "SQL practice");
    await click("button", "Run query");
    await wait(() => item("td", "Engineering"));
    const query = () => w.document.querySelector('textarea[aria-label="SQL query"]');
    const draft = "SELECT 42 AS answer";
    Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, "value").set.call(query(), draft);
    query().dispatchEvent(new w.Event("input", { bubbles: true }));
    await click("a", "Home");
    await wait(() => !query());
    await click("a", "SQL practice");
    await wait(() => query()?.value === draft);
    await click("button", "Run query");
    await wait(() => item("td", "42"));
  } finally {
    dom.window.close();
    await db.close();
  }
});


test("email code forms preserve leading zeroes and route recovery separately",async()=>{
  const bundle = await build({
    entryPoints: ["apps/web/main.tsx"],
    bundle: true,
    write: false,
    format: "iife",
    outdir: "unused",
    loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
  });

  for (const route of ["/otp","/forgot","/?code=fixture"]) {
    const dom = new JSDOM('<div id="root"></div>', {
      url:origin+route,runScripts:"outside-only",pretendToBeVisual:true,
    });
    const w=dom.window;
    w.scrollTo=()=>{};
    const calls=[];
    w.fetch=async(path,opts={})=>{
      calls.push([path,JSON.parse(opts.body||"{}")]);
      if (path.endsWith("/options")) return Response.json({hosted:true,providers:[],phone:false});
      if (path.endsWith("/callback")) return Response.json({reset:true});
      if (path.endsWith("/verify")) return Response.json({error:"Code invalid or expired."},{status:401});
      return Response.json({ok:true});
    };
  const wait = async (fn) => {
    for (let i = 0; i < 240; i++) {
      const result = fn();
      if (result) return result;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw Error(
      "UI wait timed out at " +
        w.location.pathname +
        " " +
        w.document.body.textContent.slice(-650),
    );
  };
  const item = (sel, text) =>
    [...w.document.querySelectorAll(sel)].find(
      (n) => n.textContent.trim() === text,
    );
  const click = async (sel, text) =>
    (await wait(() => item(sel, text))).click();
  const field = (label, value) => {
    const input = [...w.document.querySelectorAll("label")]
      .find((el) => el.textContent.startsWith(label))
      ?.querySelector("input,textarea");
    assert.ok(input, label);
    const proto =
      input.tagName === "INPUT"
        ? w.HTMLInputElement.prototype
        : w.HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(input, value);
    input.dispatchEvent(new w.Event("input", { bubbles: true }));
  };
  try {
    w.eval(bundle.outputFiles.find((f) => f.path.endsWith(".js")).text);

      if (route.startsWith("/?")) {
        await wait(()=>item("h1","Set a new password"));
        assert.equal(w.location.search,"");
      } else {
        const send=route==="/forgot"?"Send reset link":"Send sign-in link";
        await wait(()=>item("button",send));
        field("Email address","candidate@example.org");
        await click("button",send);
        await wait(()=>item("button","Change address"));
        assert.equal(w.document.querySelector('input[autocomplete="one-time-code"],input[type="password"]'),null);
        await click("button","My email has a numeric code");
        field("One-time code","0012 3456");
      }
      if(route==="/otp"){
        await click("button","Verify code");
        await wait(()=>item("div","Code invalid or expired."));
        assert.equal(calls.at(-1)[1].token,"00123456");
        assert.equal(calls.at(-1)[0],"/api/v1/auth/verify");
      }else{
        field("New password","a-new-long-password");
        await click("button","Reset password");
        await wait(()=>item("h1","Password updated"));
        assert.equal(calls.at(-1)[0],route==="/forgot"?"/api/v1/auth/reset":"/api/v1/auth/reset-link");
      }
    }finally{w.close()}
  }
});
