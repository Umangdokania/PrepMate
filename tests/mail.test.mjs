import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {openStore} from "../dist/store.mjs";
import {queueMail,deliverMail,letter} from "../dist/mail.mjs";
test("Supabase links and private report content",()=>{
  for(const kind of ["magic","confirm","reset"]){
    const {html}=letter(kind,"");
    assert.equal(html.split('href="{{ .ConfirmationURL }}"').length,2);
    assert.ok(!html.includes(".Token"));
  }
  const msg=letter("interview","https://example.org",{interview_id:"id",report:{score:72,attempted:2,skipped:0,skills:[{skill:"<img>",score:72}],answer:"PRIVATE"}});
  assert.match(msg.html,/72\/100/);
  assert.match(msg.html,/&lt;img&gt;/);
  assert.doesNotMatch(msg.html,/<img>|PRIVATE/);
});
test("verified delivery, deduplication, retries and quiz reports",async t=>{
  const db=await openStore("","memory://");
  t.after(()=>db.close());
  Object.assign(process.env,{RESEND_API_KEY:"fixture",PREPMATE_FROM:"test@example.org",APP_ORIGIN:"https://example.org"});
  const [uid,i,l,a]=Array.from({length:4},()=>randomUUID());
  await db.rows("INSERT INTO users(id,email,password_hash) VALUES($1,'test@example.org','hosted')",[uid]);
  await queueMail(db,uid,"welcome",uid);
  assert.equal((await db.rows("SELECT id FROM candidate_mail")).length,0);
  await db.rows("UPDATE users SET auth_subject=$1",[randomUUID()]);
  await queueMail(db,uid,"welcome",uid);
  await queueMail(db,uid,"welcome",uid);
  const calls=[];
  t.mock.method(global,"fetch",async (url,opts)=>{
    calls.push({body:JSON.parse(opts.body),key:new Headers(opts.headers).get("Idempotency-Key")});
    return new Response("",{status:calls.length===1?503:200});
  });
  await deliverMail(db);
  await db.rows("UPDATE candidate_mail SET available_at=now()");
  await Promise.all([deliverMail(db),deliverMail(db)]);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0],calls[1]);
  await db.rows("INSERT INTO interviews(id,user_id,config,state,report) VALUES($1,$2,'{}','reported',$3)",[i,uid,JSON.stringify({score:64,skills:[],attempted:1,skipped:0})]);
  await queueMail(db,uid,"interview",i);
  await deliverMail(db);
  assert.match(calls[2].body.text,/64\/100/);
  await db.rows("INSERT INTO lessons(id,user_id,interview_id,skill,content,due_on) VALUES($1,$2,$3,'SQL','{}',current_date)",[l,uid,i]);
  await db.rows("INSERT INTO quiz_attempts(id,user_id,lesson_id,choice,correct) VALUES($1,$2,$3,1,false)",[a,uid,l]);
  await queueMail(db,uid,"quiz",a);
  await deliverMail(db);
  assert.match(calls[3].body.text,/Incorrect · 0\/1/);
  assert.deepEqual(calls[3].body.to,["test@example.org"]);
  assert.equal((await db.rows("SELECT id FROM candidate_mail")).length,0);
});
test("performance determines the verse and coaching in HTML and plain text",()=>{
  const check=(score,previous_score,ref,phrase,practice_index=0)=>{
    const d={report:{score,attempted:score===null?0:1,skills:[],skipped:0},previous_score,practice_index};
    const result=letter("interview","https://example.org",d);
    for(const part of [result.text,result.html]){
      assert.ok(part.includes(ref));
      assert.ok(part.includes(phrase));
    }
    assert.deepEqual(result,letter("interview","https://example.org",d));
  };
  check(null,80,"2.40","Start with one");
  check(0,null,"6.5","room to learn");
  check(60,null,"2.47","Build on");
  check(85,null,"2.50","Strong work");
  check(85,85,"4.38","Strong work",1);
  check(64,"51","2.40","13 points higher");
  check(75,90,"2.48","Questions vary");
  assert.match(letter("quiz","",{correct:true,previous_score:"0"}).text,/came back and got it/);
});
test("queued comparisons are account-specific and stable",async t=>{
  const db=await openStore("","memory://");
  t.after(()=>db.close());
  Object.assign(process.env,{RESEND_API_KEY:"fixture",PREPMATE_FROM:"test@example.org",APP_ORIGIN:"https://example.org"});
  const uid=randomUUID(),other=randomUUID();
  for(const id of [uid,other]) await db.rows("INSERT INTO users(id,email,password_hash,auth_subject) VALUES($1,$2,'hosted',$3)",[id,id+"@example.org",randomUUID()]);
  async function session(user,score,category="SQL"){
    const id=randomUUID();
    await db.rows("INSERT INTO interviews(id,user_id,config,state,report) VALUES($1,$2,$3,'reported',$4)",[id,user,JSON.stringify({category,mode:"Practice",role:"Analyst",difficulty:"Adaptive"}),JSON.stringify({score,rubric:"test"})]);
    return id;
  }
  await session(uid,50);
  await session(other,97);
  await session(uid,90,"Coding");
  const current=await session(uid,65);
  await queueMail(db,uid,"interview",current);
  await session(uid,80);
  const [row]=await db.rows("SELECT previous_score,practice_index FROM candidate_mail");
  assert.equal(Number(row.previous_score),50);
  assert.equal(row.practice_index,1);
});
test("seven welcome excerpts before reuse, even across duplicate jobs and delivery cleanup",async t=>{
  const db=await openStore("","memory://");
  t.after(()=>db.close());
  Object.assign(process.env,{RESEND_API_KEY:"fixture",PREPMATE_FROM:"test@example.org",APP_ORIGIN:"https://example.org"});
  const refs=[];
  for(let i=0;i<8;i++){
    const id=randomUUID();
    await db.tx(async q=>{
      await q.rows("INSERT INTO users(id,email,password_hash,auth_subject) VALUES($1,$2,'hosted',$3)",[id,id+"@example.org",randomUUID()]);
      await queueMail(q,id,"welcome",id);
      await queueMail(q,id,"welcome",id);
    });
    const [job]=await db.rows("DELETE FROM candidate_mail RETURNING practice_index");
    const msg=letter("welcome","https://example.org",job);
    const ref=msg.text.match(/Bhagavad Gita ([\d.]+)/)[1];
    assert.ok(msg.html.includes(ref));
    refs.push(ref);
  }
  assert.equal(new Set(refs.slice(0,7)).size,7);
  assert.equal(refs[7],refs[0]);
});
test("private mode filters both queued and new mail without redirecting any other account",async t=>{
  const db=await openStore("","memory://");
  t.after(()=>{delete process.env.PREPMATE_TEST_EMAIL;return db.close()});
  Object.assign(process.env,{RESEND_API_KEY:"fixture",PREPMATE_FROM:"test@example.org",APP_ORIGIN:"https://example.org"});
  const ids=[randomUUID(),randomUUID(),randomUUID()];
  for(const [i,id] of ids.entries()) await db.rows("INSERT INTO users(id,email,password_hash,auth_subject) VALUES($1,$2,'hosted',$3)",[id,i+"@example.org",randomUUID()]);
  await queueMail(db,ids[0],"welcome",ids[0]);
  process.env.PREPMATE_FROM="PrepMate <onboarding@resend.dev>";
  const recipients=[];
  t.mock.method(global,"fetch",async (_,opts)=>{recipients.push(...JSON.parse(opts.body).to);return new Response("ok")});
  await deliverMail(db);
  process.env.PREPMATE_TEST_EMAIL="1@EXAMPLE.org";
  for(const id of ids.slice(1)) await queueMail(db,id,"welcome",id);
  await deliverMail(db);
  await deliverMail(db);
  assert.deepEqual(recipients,["1@example.org"]);
  assert.deepEqual(await db.rows("SELECT user_id FROM candidate_mail"),[{user_id:ids[0]}]);
});

test("Brevo sends both formats to the intended candidate without leaking Resend credentials",async t=>{
  const id=randomUUID();
  const calls=[];
  const db={rows:async sql=>sql.includes("WITH claimed")?[{id,email:"candidate@example.org",kind:"welcome",attempts:1}]:[]};
  const previous={...process.env};
  t.after(()=>{process.env=previous;});
  Object.assign(process.env,{PREPMATE_MAIL_PROVIDER:"brevo",PREPMATE_TEST_EMAIL:"",BREVO_API_KEY:"",
    RESEND_API_KEY:"unused",PREPMATE_FROM:"PrepMate <sender@example.org>",APP_ORIGIN:"https://example.org"});
  t.mock.method(global,"fetch",async (url,opts)=>{
    calls.push({url,headers:new Headers(opts.headers),body:JSON.parse(opts.body)});
    return new Response("{}",{status:201});
  });
  await deliverMail(db);
  assert.equal(calls.length,0);
  process.env.BREVO_API_KEY="fixture";
  await deliverMail(db);
  assert.equal(calls.length,1);
  const {url,headers,body}=calls[0];
  assert.equal(url,"https://api.brevo.com/v3/smtp/email");
  assert.equal(headers.get("api-key"),"fixture");
  assert.equal(headers.has("authorization"),false);
  assert.deepEqual(body.sender,{name:"PrepMate",email:"sender@example.org"});
  assert.deepEqual(body.to,[{email:"candidate@example.org"}]);
  assert.equal(body.headers.idempotencyKey,id);
  assert.match(body.htmlContent,/Bhagavad Gita/);
  assert.match(body.textContent,/PrepMate/);
});

test("all email headers include the embedded PrepMate mark",()=>{
  for(const kind of ["welcome","confirm","magic","reset","quiz","interview"]){
    const {html}=letter(kind,"https://example.org");
    assert.equal(html.split('title="PrepMate"').length,2);
    assert.match(html,/bgcolor="#8ff6cd"/);
  }
});

test("verified Brevo mode delivers new events to each owner and skips old jobs",async t=>{
  const previous={...process.env};
  const db=await openStore("","memory://");
  t.after(async()=>{process.env=previous;await db.close()});
  Object.assign(process.env,{PREPMATE_MAIL_PROVIDER:"brevo",PREPMATE_TEST_EMAIL:"",BREVO_API_KEY:"fixture",
    PREPMATE_FROM:"sender@example.org",APP_ORIGIN:"https://example.org",PREPMATE_MAIL_SINCE:new Date(Date.now()-60000).toISOString()});
  const recipients=[];
  t.mock.method(global,"fetch",async (_,opts)=>{recipients.push(JSON.parse(opts.body).to[0].email);return new Response("{}",{status:201})});
  for(let i=0;i<4;i++){
    const id=randomUUID();
    await db.rows("INSERT INTO users(id,email,password_hash,auth_subject) VALUES($1,$2,'hosted',$3)",[id,i+"@example.org",i===3?null:randomUUID()]);
    await queueMail(db,id,"welcome",id);
    if(!i)await db.rows("UPDATE candidate_mail SET created_at=now()-interval '2 hours' WHERE id=$1",[id]);
  }
  for(let i=0;i<4;i++)await deliverMail(db);
  assert.deepEqual(recipients.sort(),["1@example.org","2@example.org"]);
});
