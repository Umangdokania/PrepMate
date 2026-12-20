import { mailLogo } from "./mail-logo";
import type { Query, Store } from "../../packages/database/store";
import type { Report } from "../../packages/shared/types";
import { z } from "zod";

type Event = "welcome" | "interview" | "quiz";
type Letter = Event | "confirm" | "magic" | "reset";
type Details = {previous_score?:number|string|null;practice_index?:number;report?:Report; correct?:boolean; skill?:string; workshop?:boolean; interview_id?:string};
const escapeHtml=(text:string)=>text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const verse = {
  effort: ["कर्मण्येवाधिकारस्ते मा फलेषु कदाचन ।","2.47","You can choose your effort, even when you cannot choose the outcome."],
  kindness: ["उद्धरेदात्मनात्मानं नात्मानमवसादयेत् ।","6.5","Lift yourself up. Speak to yourself as you would to a friend learning something new."],
  start:["नेहाभिक्रमनाशोऽस्ति प्रत्यवायो न विद्यते ।","2.40","A small beginning counts. Carry one thing you learned today into your next attempt."],
  balance:["सिद्ध्यसिद्ध्योः समो भूत्वा समत्वं योग उच्यते ।","2.48","Take a steady breath after a win or a setback. Give the next question your full attention."],
  craft:["योगः कर्मसु कौशलम् ।","2.50","Skill shows in the care you take. A clear explanation can make a good solution even better."],
  ask:["तद्विद्धि प्रणिपातेन परिप्रश्नेन सेवया ।","4.34","A thoughtful question can open a new way of understanding a difficult idea."],
  learn:["न हि ज्ञानेन सदृशं पवित्रमिह विद्यते ।","4.38","Give what you’ve learned time to settle. Try using it in a different situation."],
};
export const welcomeVerses = [verse.start,verse.ask,verse.kindness,verse.craft,verse.balance,verse.learn,verse.effort];
type Verse = typeof verse.effort;
function encouragement(kind:Letter,d:Details):[string,string,Verse] | undefined {
  const pick=(a:Verse,b:Verse)=>(d.practice_index??0)%2 ? b : a;
  const prior=d.previous_score==null?null:Number(d.previous_score);
  if(kind==="quiz"){
    if(d.correct && prior===0) return ["You came back and got it.","Think about what changed your mind. Write down that clue so you can spot it again.",verse.start];
    if(d.correct) return ["You got it right.","Try explaining why the other choices don’t fit. That’s a useful way to check your understanding.",pick(verse.learn,verse.craft)];
    return ["Take another look.","Find the first step in the example that surprised you. Ask yourself why it works, then try the quiz again.",pick(verse.ask,verse.kindness)];
  }
  const r=d.report;
  if(kind!=="interview" || !r) return;
  const score=r.score;
  if(!r.attempted || score==null) return ["Start with one question.","When you’re ready, try just one question. Say what you know first and name the part you’re unsure about.",pick(verse.start,verse.kindness)];
  const delta=prior===null?0:Math.round((score-prior)*10)/10;
  if(delta>0) return ["Your score went up.","You scored "+delta+" "+(delta===1?"point":"points")+" higher than in your last comparable session. Choose one thing you did differently and try it again tomorrow.",pick(verse.start,verse.learn)];
  if(delta<0) return ["One session is a snapshot.","This score was lower than your previous one. Questions vary. Revisit one tricky example and explain the first step without looking at the solution.",pick(verse.balance,verse.kindness)];
  if(score>=85) return ["Strong work.","Give yourself a new challenge. Explain one solution to a beginner, then try an example where that solution might fail.",pick(verse.craft,verse.learn)];
  if(score>=60) return ["Build on what worked.","Pick the topic below and explain it with a real example. Then try the same explanation in half the time.",pick(verse.effort,verse.craft)];
  return ["Give yourself room to learn.","Work on one idea at a time. Read one example, close it, and try to explain the first step from memory.",pick(verse.kindness,verse.ask)];
}
export function letter(kind:Letter,origin:string,d:Details={}) {
  const quiz=d.workshop || kind==="quiz";
  const r=d.report;
  const focus=r?.skills.slice().sort((a,b)=>a.score-b.score)[0]?.skill || d.skill;
  const [subject,defaultTitle,defaultBody,action,path]={
    welcome:["Welcome to PrepMate","Glad you’re here.","Think of a project you’re proud of. What was difficult about it, and what did you do? Try saying that out loud. You’ve already started practicing.","Meet your practice partner","/app/dashboard"],
    confirm:["Confirm your PrepMate email","Let’s get you started.","Confirm your email to finish signing up. Bring one role you’re curious about and we’ll help you practice for it.","Confirm my email",""],
    magic:["Your PrepMate sign-in link","Welcome back.","A few minutes of practice can make the next conversation feel familiar. Use this private link to sign in.","Sign in to PrepMate",""],
    reset:["Reset your PrepMate password","Let’s get you back in.","Your practice history is still here. Use this private link to choose a new password and pick up where you left off.","Choose a new password",""],
    quiz:["Your PrepMate quiz report",d.correct?"You got it right.":"Give it another go.",d.correct?"Try explaining the idea in your own words tomorrow. That’s a good way to see what stuck.":"Read through the example once, then try again without looking at it. Every attempt tells you what to practice.","Review the lesson","/app/learning"],
    interview:[quiz?"Your PrepMate quiz report":"Your PrepMate interview report","You showed up for practice.",r?.attempted ? "Choose one answer you’d like to improve. Add a concrete example, then say it again in your own words." : "Next time, take one question and talk through your first thought. You can build from there.","See my report","/app/room/"+d.interview_id]
  }[kind];
  const [title,body,verseForMail]=encouragement(kind,d) ?? [defaultTitle,defaultBody,kind==="welcome" ? welcomeVerses[(d.practice_index??0)%welcomeVerses.length] : kind==="reset"?verse.kindness:verse.effort];
  const auth=!path;
  const url=auth?"{{ .ConfirmationURL }}":origin+path;
  const stats=r ? [r.score==null?"No score yet":"Score · "+r.score+"/100",r.attempted+" assessed · "+r.skipped+" skipped",
    ...r.skills.map(s=>s.skill+" · "+s.score+"/100")] : kind==="quiz"?[d.correct?"Correct · 1/1":"Incorrect · 0/1"]:[];
  if(focus) stats.push((kind==="quiz"?"Topic · ":"Practice next · ")+focus);
  const [line,ref,meaning]=verseForMail;
  const safety=auth?"Open this link in the browser where you requested it. If you didn’t request this email, ignore it and don’t share the link.":"";
  const motto="Learn. Practice. Improve. Get hired.";
  const text=["PrepMate",title,body,...stats,action+"  "+url,safety,line,"Bhagavad Gita "+ref+" · excerpt","Reflection · "+meaning,motto].filter(Boolean).join("\n\n");
  const html=`<!doctype html><html lang="en"><body style="margin:0;background:#f1f4fc;color:#172443;font:16px/1.6 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:22px;overflow:hidden;text-align:left">
<tr><td bgcolor="#202e64" style="padding:30px;background:linear-gradient(125deg,#18254d,#4944a8);color:#fff">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="32">${mailLogo}</td><td valign="middle" style="padding-left:10px;font: bold 19px Arial,sans-serif;color:#ffffff">PrepMate</td></tr></table>
<h1 style="font-size:30px;line-height:1.18;margin:24px 0 0;color:white">${title}</h1></td></tr>
<tr><td style="padding:28px;color:#354466">
${stats.length?'<div style="background:#eff3ff;border-radius:12px;padding:16px;color:#273f94;margin-bottom:18px;overflow-wrap:anywhere">'+stats.map(escapeHtml).join("<br>")+"</div>":""}
${body}<p style="margin:22px 0"><a href="${url}" style="display:inline-block;background:#394fba;padding:13px 22px;border-radius:10px;color:white;font-weight:bold;text-decoration:none">${action} →</a></p>
${auth?'<p style="font-size:13px;color:#576482">'+safety+'</p>':""}
<div style="border-left:3px solid #8478db;padding-left:16px;margin-top:26px"><span lang="sa" style="font-size:18px;color:#302c78">${line}</span><br><small>Bhagavad Gita · ${ref} · excerpt</small><p style="margin:8px 0 0;font:italic 17px/1.5 Georgia,serif">Reflection · ${meaning}</p></div>
</td></tr><tr><td style="padding:20px 28px;border-top:1px solid #e2e7f4;color:#536084;font-size:13px"><b>PrepMate</b> &nbsp; ${motto}</td></tr></table></td></tr></table></body></html>`;
  return {subject,html,text};
}

function mailProvider(){
  return process.env.PREPMATE_MAIL_PROVIDER?.trim().toLowerCase() || "resend";
}
function brevoSender(){
  const from = process.env.PREPMATE_FROM?.trim() || "";
  const match = /^([^<>]*)<([^<>]+)>$/.exec(from);
  return {name:match?.[1].trim() || "PrepMate", email:match?.[2].trim() || from};
}
function configured(){
  const test = process.env.PREPMATE_TEST_EMAIL?.trim();
  if ((test || /@resend\.dev/i.test(process.env.PREPMATE_FROM || "")) && !z.email().safeParse(test).success) return false;
  if (mailProvider() === "brevo")
    return !!(process.env.BREVO_API_KEY?.trim() && process.env.APP_ORIGIN &&
      z.email().safeParse(brevoSender().email).success && !/@resend\.dev/i.test(brevoSender().email));
  if (mailProvider() !== "resend") return false;
  return !!(process.env.RESEND_API_KEY && process.env.PREPMATE_FROM && process.env.APP_ORIGIN);
}
export async function queueMail(q:Query,user:string,kind:Event,id:string) {
  if(!configured()) return;
  const only=process.env.PREPMATE_TEST_EMAIL?.trim().toLowerCase();
  if(only && !(await q.rows("SELECT id FROM users WHERE id=$1 AND lower(email)=$2 AND auth_subject IS NOT NULL",[user,only])).length) return;
  // Freeze context when the event occurs so retries use the same reflection.
  if(kind==="welcome"){
    // The signup transaction serializes allocations. Only a new verified job advances the cycle.
    const [cursor]=await q.rows<{position_index:number}>("SELECT position_index FROM welcome_rotation WHERE singleton FOR UPDATE");
    const inserted=await q.rows(`INSERT INTO candidate_mail(id,user_id,kind,practice_index)
      SELECT $1,id,'welcome',$3 FROM users WHERE id=$2 AND auth_subject IS NOT NULL AND email LIKE '%@%'
      ON CONFLICT DO NOTHING RETURNING id`,[id,user,cursor.position_index]);
    if(inserted.length) await q.rows("UPDATE welcome_rotation SET position_index=(position_index+1)%$1 WHERE singleton",[welcomeVerses.length]);
    return;
  }
  const [history]=await q.rows<{previous:number|null;total:number}>(
    kind==="quiz" ? `SELECT (array_agg(a.correct::int*100 ORDER BY a.created_at DESC,a.id))[1] AS previous,count(*)::int AS total
      FROM quiz_attempts a JOIN quiz_attempts current_attempt ON current_attempt.lesson_id=a.lesson_id
      WHERE current_attempt.id=$1 AND a.user_id=$2 AND current_attempt.user_id=$2 AND a.id<>$1`
    : `SELECT (array_agg((a.report->>'score')::numeric ORDER BY a.updated_at DESC,a.id)
          FILTER (WHERE a.report->>'score' IS NOT NULL))[1] AS previous,count(*)::int AS total
      FROM interviews a JOIN interviews b ON b.user_id=a.user_id
      WHERE b.id=$1 AND a.user_id=$2 AND a.id<>$1 AND a.state='reported'
        AND a.report->>'rubric'=b.report->>'rubric'
        AND a.config->>'role'=b.config->>'role'
        AND a.config->>'category'=b.config->>'category'
        AND a.config->>'difficulty'=b.config->>'difficulty'
        AND a.config->>'mode'=b.config->>'mode'`,[id,user]);
  await q.rows(`INSERT INTO candidate_mail(id,user_id,kind,interview_id,attempt_id,previous_score,practice_index)
    SELECT $1,id,$3,$4,$5,$6,$7 FROM users WHERE id=$2 AND auth_subject IS NOT NULL AND email LIKE '%@%'
    ON CONFLICT DO NOTHING`,[id,user,kind,kind==="interview"?id:null,kind==="quiz"?id:null,history?.previous??null,history?.total??0]);
}

export async function deliverMail(db:Store){
  if(!configured()) return;
  const [job]=await db.rows<Details & {id:string;email:string;kind:Event;attempts:number}>(`
    WITH claimed AS (
      UPDATE candidate_mail SET attempts=attempts+1, available_at=now()+interval '2 minutes'
      WHERE id=(SELECT id FROM candidate_mail WHERE available_at<=now() AND attempts<6
        AND ($1::text IS NULL OR user_id IN (SELECT id FROM users WHERE lower(email)=$1 AND auth_subject IS NOT NULL))
        AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
        AND created_at>now()-interval '23 hours' ORDER BY available_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING *
    )
    SELECT c.id,c.kind,c.previous_score,c.practice_index,c.attempts,c.interview_id,u.email,i.report,i.config->>'engine'='workshop' AS workshop,a.correct,l.skill
    FROM claimed c JOIN users u ON u.id=c.user_id AND u.auth_subject IS NOT NULL
    LEFT JOIN interviews i ON i.id=c.interview_id AND i.user_id=c.user_id
    LEFT JOIN quiz_attempts a ON a.id=c.attempt_id AND a.user_id=c.user_id
    LEFT JOIN lessons l ON l.id=a.lesson_id AND l.user_id=c.user_id`,[process.env.PREPMATE_TEST_EMAIL?.trim().toLowerCase() || null,process.env.PREPMATE_MAIL_SINCE || null]);
  if(!job) return;
  if(!z.email().safeParse(job.email).success) return;
  const payload=letter(job.kind,new URL(process.env.APP_ORIGIN!).origin,job);
  const brevo = mailProvider() === "brevo";
  const headers = new Headers({"Content-Type":"application/json"});
  if (brevo) headers.set("api-key", process.env.BREVO_API_KEY!);
  else {
    headers.set("Authorization","Bearer "+process.env.RESEND_API_KEY);
    headers.set("Idempotency-Key","prepmate/"+job.id);
  }
  const message = brevo ? {
    sender:brevoSender(), to:[{email:job.email}], subject:payload.subject,
    htmlContent:payload.html, textContent:payload.text, headers:{idempotencyKey:job.id}
  } : {from:process.env.PREPMATE_FROM,to:[job.email],...payload};
  const endpoint = brevo ? "https://api.brevo.com/v3/smtp/email" : "https://api.resend.com/emails";
  const sent=await fetch(endpoint,{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(12000),
    headers, body:JSON.stringify(message)
  }).then(r=>r.ok).catch(()=>false);
  if(sent) await db.rows("DELETE FROM candidate_mail WHERE id=$1",[job.id]);
  else {
    await db.rows("UPDATE candidate_mail SET available_at=now()+$2::int*interval '1 minute' WHERE id=$1",[job.id,2**job.attempts]);
    console.error("PrepMate email delivery failed",job.kind,job.attempts);
  }
}
export function startMailWorker(db:Store){
  let active:Promise<void>|undefined;
  const timer=setInterval(()=>{
    if(!active && configured()) active=deliverMail(db).catch(()=>console.error("Email queue unavailable")).finally(()=>{active=undefined});
  },3000);
  timer.unref();
  return async()=>{clearInterval(timer);await active;};
}
