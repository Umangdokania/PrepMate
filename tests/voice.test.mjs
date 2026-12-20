import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {JSDOM} from "jsdom";

test("spoken interview interruption, final transcript and late events", async () => {
  const bundle = await build({stdin:{contents:`
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {flushSync} from 'react-dom';
    import {SpokenTurn} from './apps/web/SpokenTurn';
    const root=createRoot(document.querySelector('main'));
    window.renderTurn = question => flushSync(()=>root.render(<SpokenTurn question={question}
      language="English" receive={window.receive} submit={window.submit} exit={()=>{}} />));
    window.closeRoom=()=>root.unmount();
  `,loader:"tsx",resolveDir:process.cwd()},bundle:true,write:false,jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'}});
  const dom = new JSDOM("<main></main>",{runScripts:"outside-only",url:"http://localhost"});
  const w=dom.window, answers=[],drafts=[],spoken=[];
  let listener, starts=0;
  const timers = new Map();
  const schedule = w.setTimeout.bind(w);
  w.setTimeout = (callback, delay) => {
    if (delay !== 4000) return schedule(callback, delay);
    timers.set(100, callback);
    return 100;
  };
  const cancel = w.clearTimeout.bind(w);
  w.clearTimeout = id => timers.delete(id) || cancel(id);
  w.receive=value=>drafts.push(value);
  w.submit=value=>answers.push(value);
  w.SpeechRecognition=class {start(){listener=this; starts++} abort(){}};
  w.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
  w.speechSynthesis={speak:msg=>spoken.push(msg),cancel(){}};
  try {
    w.eval(bundle.outputFiles[0].text);
    w.renderTurn("First question");
    w.document.querySelector("button").click();
    spoken[0].onend();
    assert.equal(starts,1);
    listener.onresult({results:[{isFinal:true,0:{transcript:"My answer"}}]});
    listener.onend();
    listener.onend();
    assert.deepEqual(answers,[]);
    const previous = listener;
    w.document.querySelector("button").click();
    assert.equal(timers.size,0);
    previous.onend();
    listener.onresult({results:[{isFinal:true,0:{transcript:"continued"}}]});
    listener.onend();
    timers.get(100)();
    timers.clear();
    assert.deepEqual(answers,["My answer continued"]);
    assert.deepEqual(drafts,["My answer","My answer continued"]);
    w.renderTurn("Second question");
    spoken[1].onend();
    assert.equal(starts,3);
    listener.onresult({results:[{isFinal:true,0:{transcript:"Edit this"}}]});
    listener.onend();
    assert.equal(timers.size,1);
    w.closeRoom();
    assert.equal(timers.size,0);
    listener.onend();
    assert.equal(answers.length,1);
  } finally {dom.window.close()}
});
