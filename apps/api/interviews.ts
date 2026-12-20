import { queueMail } from "./mail";
import { roleReadiness } from "./readiness";
import {
  planTurn,
  type Mastery,
} from "../../packages/interview-engine/planner";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  Problem,
  evaluationSchema,
  type Interview,
  type Config,
  type Turn,
  type Question,
  type LessonContent,
  type Profile,
} from "../../packages/shared/types";
import type { Store, Query } from "../../packages/database/store";
import {
  selectQuestion,
  gradeWorkshop,
  reportFrom,
  revisionDays,
  topics,
} from "../../packages/interview-engine/workshop";
import { infer, connection } from "./ai";
import { lessonSchema } from "../../packages/ai/gateway";
export async function getInterview(
  q: Query,
  user: string,
  id: string,
  lock = false,
) {
  const [s] = await q.rows<Interview>(
    "SELECT id,config,state,current_question,report,created_at,updated_at,paused_ms FROM interviews WHERE id=$1 AND user_id=$2" +
      (lock ? " FOR UPDATE" : ""),
    [id, user],
  );
  if (!s) throw new Problem(404, "Interview not found.");
  const turns = await q.rows<Turn>(
    "SELECT id,question,answer,evaluation,skipped FROM turns WHERE interview_id=$1 ORDER BY created_at,id",
    [id],
  );
  const practical = await q.rows<{
    id: string;
    kind: string;
    result: Record<string, unknown>;
  }>(
    "SELECT id,kind,result FROM submissions WHERE user_id=$1 AND interview_id=$2 ORDER BY created_at",
    [user, id],
  );
  return { ...s, turns, practical };
}
async function context(db:Store,user:string,cfg:Config) {
  const [profile] = await db.rows<{ data: Profile }>(
    "SELECT data FROM profiles WHERE user_id=$1",
    [user],
  );
  const [job] = cfg.documentId
    ? await db.rows<{ body: string; analysis?: { skills: string[] } }>(
        "SELECT body,analysis FROM documents WHERE id=$1 AND user_id=$2 AND kind='job' AND approved",
        [cfg.documentId, user],
      )
    : [];
  const [resume] =
    cfg.resumeId
      ? await db.rows<{ body: string }>(
          "SELECT body FROM documents WHERE user_id=$1 AND kind='resume' AND approved AND id=$2 ORDER BY created_at DESC LIMIT 1",
          [user, cfg.resumeId ?? null],
        )
      : [];
  if ((cfg.resumeId && !resume) || (cfg.documentId && !job))
    throw new Problem(400, "Selected documents must be approved and available.");
  return {profile,job,resume};
}
function roundFor(cfg:Config,index:number) {
  const coverBoth = cfg.includeBoth && ["Technical","Placement"].includes(cfg.category);
  return coverBoth && index === 0 ? "code"
    : coverBoth && index === 1 ? "sql"
    : cfg.category === "SQL" ? "sql" : cfg.category === "Coding" ? "code"
    : ["Technical", "Placement", "Project", "Resume", "Custom"].includes(cfg.category) ? "mixed" : "discussion";
}
const extra = z.object({
  skill:z.string().trim().min(1).max(100), text:z.string().trim().min(5).max(3000),
  kind:z.enum(["discussion","code","sql"]),
  sampleInput:z.string().max(2000).nullish(), sampleOutput:z.string().max(2000).nullish()
}).nullish().catch(null);
function acceptExtra(value: z.infer<typeof extra>,cfg:Config,seen:{text:string}[]):Question|null {
  const round=roundFor(cfg,seen.length);
  if (!value || (round!=="mixed" && value.kind!==round) ||
      seen.some(q=>q.text.trim().toLowerCase()===value.text.toLowerCase()) ||
      (value.kind==="code" && !value.sampleOutput?.trim())) return null;
  return {...value,id:randomUUID(),sampleInput:value.sampleInput??"",sampleOutput:value.sampleOutput??""};
}
async function next(
  db: Store,
  user: string,
  cfg: Config,
  turns: Turn[],
  key: string,
): Promise<Question | null> {
  const weak = await db.rows<{ skill: string }>(
    "SELECT skill FROM evidence WHERE user_id=$1 AND role=$2 GROUP BY skill ORDER BY avg(score) ASC LIMIT 4",
    [user, cfg.role],
  );
  const recent = await db.rows<{ question: Question }>(
    "SELECT t.question FROM turns t JOIN interviews i ON i.id=t.interview_id WHERE i.user_id=$1 AND i.config->>'role'=$2 AND i.config->>'engine'=$3 ORDER BY t.created_at DESC LIMIT 12",
    [user, cfg.role, cfg.engine],
  );
  const current = turns.map((t) => t.question.id);
  if (cfg.engine === "workshop") {
    const weakSkills = weak.map((v) => v.skill);
    return (
      selectQuestion(
        cfg,
        [...current, ...recent.map((r) => r.question.id)],
        weakSkills,
        turns.length,
      ) || selectQuestion(cfg, current, weakSkills, turns.length)
    );
  }
  const {profile,job,resume}=await context(db,user,cfg);
  const round=roundFor(cfg,turns.length);
  const history = await db.rows<Mastery>(
    "SELECT skill,round(avg(score))::int AS score,count(*)::int AS count,max(created_at) AS last FROM evidence WHERE user_id=$1 AND role=$2 AND rubric='applied-answer-v1' GROUP BY skill ORDER BY max(created_at) DESC LIMIT 25",
    [user, cfg.role],
  );
  const plan = planTurn(
    history,
    job?.analysis?.skills?.length
      ? job.analysis.skills
      : (profile?.data.skills || "").split(","),
    cfg.focus,
    turns.length,
    turns.at(-1)?.evaluation?.score,
  );
  const question = await infer(
    db,
    user,
    "interview",
    {
      plan, round,
      // Keep the opening hands-on request focused on one runnable problem.
      nextRound: !turns.length && (round==="code" || round==="sql")
        ? undefined : roundFor(cfg,turns.length+1),
      config: cfg,
      skills: profile?.data.skills,
      experience: profile?.data.experience,
      job: job?.body.slice(0, 2200),
      resume: resume?.body.slice(0, 2500),
      weakSkills: weak,
      recentQuestions: recent.slice(0, 3).map((t) => t.question.text.slice(0,160)),
      conversation: turns.slice(-2).map((t) => ({
        question: t.question.text,
        answer: t.answer.slice(0, 900),
        skipped: t.skipped,
        kind: t.question.kind,
        feedback: t.evaluation?.rationale,
      })),
      turn: turns.length + 1,
    },
    z.object({
      skill: z.string().trim().min(1).max(100),
      text: z.string().trim().min(5).max(3000),
      alternate:extra,
      kind: round === "mixed" ? z.enum(["discussion","code","sql"]) : z.enum(["discussion","code","sql"]).optional(),
      sampleInput: z.string().max(2000).nullish().transform(v => v ?? ""),
      sampleOutput: z.string().max(2000).nullish().transform(v => v ?? ""),
    }),
    cfg,
    key,
  );
  if (
    turns.some(
      (t) =>
        t.question.text.trim().toLowerCase() === question.text.toLowerCase(),
    )
  )
    throw new Problem(
      502,
      "The model repeated a question. Retry to request a variation.",
    );
  return { ...question, alternate:acceptExtra(question.alternate,cfg,[...turns.map(t=>t.question),question])??undefined, kind: round === "mixed" ? question.kind ?? "discussion" : round, id: randomUUID() } as Question;
}
export async function start(
  db: Store,
  user: string,
  config: Config,
  id: string,
) {
  const existing = await db.rows(
    "SELECT id FROM interviews WHERE id=$1 AND user_id=$2",
    [id, user],
  );
  if (existing.length) return getInterview(db, user, id);
  if (
    !(await db.rows("SELECT user_id FROM profiles WHERE user_id=$1", [user]))
      .length
  )
    throw new Problem(409, "Complete your career profile first.");
  if (
    config.documentId &&
    !(
      await db.rows(
        "SELECT id FROM documents WHERE id=$1 AND user_id=$2 AND kind='job' AND approved",
        [config.documentId, user],
      )
    ).length
  )
    throw new Problem(400, "Select an approved job description.");
  const cfg = { ...config };
  if (cfg.engine === "ai") {
    const link = await connection(db, user);
    cfg.provider = link.provider;
    cfg.model = link.model;
  }
  const question = await next(db, user, cfg, [], id);
  await db.rows(
    "INSERT INTO interviews(id,user_id,config,state,current_question) VALUES($1,$2,$3,'active',$4) ON CONFLICT(id) DO NOTHING",
    [id, user, JSON.stringify(cfg), JSON.stringify(question)],
  );
  return getInterview(db, user, id);
}
async function finish(
  q: Query,
  user: string,
  s: Interview & { turns: Turn[] },
) {
  if (s.state === "reported") return s;
  const rubric =
    s.config.engine === "ai" ? "applied-answer-v1" : "knowledge-check-v1";
  const report = reportFrom(s.turns, rubric);
  for (const t of s.turns)
    if (t.evaluation)
      await q.rows(
        "INSERT INTO evidence(id,user_id,interview_id,turn_id,skill,rubric,role,score) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(turn_id) DO NOTHING",
        [
          randomUUID(),
          user,
          s.id,
          t.id,
          t.question.skill,
          rubric,
          s.config.role,
          t.evaluation.score,
        ],
      );
  for (const skill of report.skills) {
    const topic = topics.find((v) => v.skill === skill.skill);
    const content = s.config.engine === "workshop" ? topic?.lesson : null;
    await q.rows(
      "INSERT INTO lessons(id,user_id,interview_id,skill,content,due_on,generation_state) VALUES($1,$2,$3,$4,$5,current_date+$6::int,$7) ON CONFLICT(interview_id,skill) DO NOTHING",
      [
        randomUUID(),
        user,
        s.id,
        skill.skill,
        JSON.stringify(content || {}),
        revisionDays(skill.score),
        content
          ? "ready"
          : s.config.autoLessons && skill.score < 70
            ? "queued"
            : "manual",
      ],
    );
  }
  await q.rows(
    "UPDATE interviews SET state='reported',report=$1,current_question=NULL,updated_at=now() WHERE id=$2 AND user_id=$3",
    [JSON.stringify(report), s.id, user],
  );
  if (s.config.engine === "ai") {
    const snapshot = await roleReadiness(q, user, s.config.role);
    await q.rows(
      "UPDATE interviews SET report=jsonb_set(report,'{readiness}',$1::jsonb) WHERE id=$2 AND user_id=$3",
      [JSON.stringify(snapshot), s.id, user],
    );
  }
  await queueMail(q,user,"interview",s.id);
  if (s.config.retainTranscript === false) {
    await q.rows("DELETE FROM submissions WHERE interview_id=$1 AND result->>'challenge'='live'", [s.id]);
    await q.rows(
      "UPDATE turns SET answer='',question=jsonb_build_object('id',question->>'id','skill',question->>'skill','text','Transcript discarded'),evaluation=CASE WHEN evaluation IS NULL THEN NULL ELSE jsonb_build_object('score',evaluation->'score','rationale','Detailed evidence discarded by preference.','quote','','missing','','example','') END WHERE interview_id=$1",
      [s.id],
    );
    await q.rows(
      "UPDATE ai_dispatch SET result=NULL WHERE user_id=$1 AND scope=$2",
      [user, s.id],
    );
  }
  return getInterview(q, user, s.id);
}
export async function complete(db: Store, user: string, id: string) {
  return db.tx(async (q) =>
    finish(q, user, await getInterview(q, user, id, true)),
  );
}
export async function respond(
  db: Store,
  user: string,
  id: string,
  input: {
    requestId: string;
    runId?: string;
    questionId: string;
    answer: string;
    skip: boolean;
  },
) {
  const s = await getInterview(db, user, id);
  const duplicate = async (q: Query) =>
    (
      await q.rows(
        "SELECT id FROM turns WHERE interview_id=$1 AND request_id=$2",
        [id, input.requestId],
      )
    ).length > 0;
  if (await duplicate(db)) return s;
  const question = s.current_question;
  if (s.state !== "active" || !question || question.id !== input.questionId)
    throw new Problem(409, "Interview changed. Refresh this session.");
  const alternate=question.alternate;
  delete question.alternate;
  let execution;
  if (!input.skip && input.runId) {
    const [run] = await db.rows<{source:string;result:Record<string,unknown>}>(
      "SELECT source,result FROM submissions WHERE id=$1 AND user_id=$2 AND interview_id=$3 AND kind=$4 AND result->>'questionId'=$5",
      [input.runId,user,id,question.kind,question.id]);
    if (!run) throw new Problem(409,"Run your solution again for this question.");
    execution = JSON.stringify(run.result).slice(0,3000);
    input.answer = run.source + (input.answer ? "\n\nExplanation\n" + input.answer : "");
  }
  if (!input.skip && !input.answer.trim())
    throw new Problem(400, "Enter an answer or skip the question.");
  if (
    !input.skip &&
    question.options &&
    !question.options.includes(input.answer)
  )
    throw new Problem(400, "Choose one of the listed answers.");
  const link = !input.skip && s.config.engine==="ai" ? await connection(db,user) : null;
  const combine=link && (link.preferences?.evaluation||link.model)===(link.preferences?.interview||link.model)
    && s.turns.length+1 < Math.min(15,Math.ceil(s.config.duration/4));
  const docs=combine ? await context(db,user,s.config) : null;
  const schema=evaluationSchema.extend({nextQuestion:extra});
  const result = input.skip
    ? null
    : s.config.engine === "workshop"
      ? gradeWorkshop(question, input.answer)
      : await infer(
          db,
          user,
          "evaluation",
          { config: s.config, question, answer: input.answer, execution,
            nextRound:combine ? roundFor(s.config,s.turns.length+1) : undefined,
            job:docs?.job?.body.slice(0,1400),resume:docs?.resume?.body.slice(0,1600),
            skills:docs?.profile?.data.skills,
            recent:s.turns.slice(-3).map(t=>t.question.text.slice(0,120)) },
          input.runId ? schema.extend({quote:z.string().optional()}).transform(v => ({
            ...v, quote: v.quote && v.quote.length <= 1000 && input.answer.includes(v.quote)
              ? v.quote : input.answer.slice(0,240),
          })) : schema.refine(value => input.answer.includes(value.quote)),
          s.config,
          id + input.requestId + JSON.stringify([question.id,input.answer,input.runId]),
        );
  const proposed=combine && result && "nextQuestion" in result ? extra.parse(result.nextQuestion) : null;
  const evaluation=result ? evaluationSchema.parse(result) : null;
  if (evaluation && !input.answer.includes(evaluation.quote))
    throw new Problem(
      502,
      "The evaluation did not cite your answer accurately. Retry this turn.",
    );
  const turn = {
    id: randomUUID(),
    question,
    answer: input.skip ? "" : input.answer,
    evaluation,
    skipped: input.skip,
  };
  const turns = [...s.turns, turn];
  const expired =
    Date.now() - (s.paused_ms ?? 0) - new Date(s.created_at).valueOf() >= s.config.duration * 60000;
  const finished = expired || turns.length >= (s.config.engine === "workshop"
    ? 3 : Math.min(15, Math.ceil(s.config.duration / 4)));
  // An active AI room with no current question has committed the turn and can retry generation.
  const following = !finished && s.config.engine === "workshop"
    ? await next(db, user, s.config, turns, id + input.requestId) : finished ? null : input.skip ? alternate??null : acceptExtra(proposed,s.config,turns.map(t=>t.question));
  return db.tx(async (q) => {
    const locked = await getInterview(q, user, id, true);
    if (await duplicate(q)) return locked;
    if (
      locked.state !== "active" ||
      locked.current_question?.id !== question.id
    )
      throw new Problem(409, "Another tab changed this interview.");
    await q.rows(
      "INSERT INTO turns(id,interview_id,request_id,question,answer,evaluation,skipped) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        turn.id,
        id,
        input.requestId,
        JSON.stringify(question),
        turn.answer,
        evaluation ? JSON.stringify(evaluation) : null,
        input.skip,
      ],
    );
    if (finished || (!following && s.config.engine === "workshop")) return finish(q, user, { ...locked, turns });
    await q.rows(
      "UPDATE interviews SET current_question=$1,updated_at=now() WHERE id=$2 AND user_id=$3",
      [following ? JSON.stringify(following) : null, id, user],
    );
    return getInterview(q, user, id);
  });
}
export async function advance(db: Store, user: string, id: string, turnId: string, requestId: string) {
  const room = await getInterview(db,user,id);
  if (room.state !== "active" || room.current_question) return room;
  if (room.config.engine !== "ai" || room.turns.at(-1)?.id !== turnId)
    throw new Problem(409,"This turn has changed. Reload the interview.");
  const question = await next(db,user,room.config,room.turns,id + turnId + requestId);
  if (!question) throw new Problem(502,"No question returned. Try again.");
  return db.tx(async q => {
    const locked = await getInterview(q,user,id,true);
    if (locked.state !== "active" || locked.current_question || locked.turns.at(-1)?.id !== turnId)
      return locked;
    await q.rows("UPDATE interviews SET current_question=$1,updated_at=now() WHERE id=$2 AND user_id=$3",
      [JSON.stringify(question),id,user]);
    return getInterview(q,user,id);
  });
}
export async function openLesson(
  db: Store,
  user: string,
  id: string,
  options: { background?: boolean; retryId?: string } = {},
) {
  const [l] = await db.rows<{
    id: string;
    skill: string;
    content: Partial<LessonContent>;
    generation_state: string;
    interview_id: string;
  }>(
    "SELECT id,skill,content,interview_id,generation_state FROM lessons WHERE id=$1 AND user_id=$2",
    [id, user],
  );
  if (!l) throw new Problem(404, "Lesson not found.");
  if (!l.content.choices) {
    if (l.generation_state === "running" && !options.background)
      throw new Problem(
        409,
        "This lesson is generating. Open it again shortly.",
      );
    if (l.generation_state === "attention" && !options.retryId)
      throw new Problem(
        409,
        "Automatic generation stopped. Choose Retry generation to authorize a new request.",
      );
    if (!options.background) {
      const claimed = await db.rows(
        "UPDATE lessons SET generation_state='running',lease_until=now()+interval '90 seconds' WHERE id=$1 AND user_id=$2 AND generation_state=$3 RETURNING id",
        [id, user, l.generation_state],
      );
      if (!claimed.length)
        throw new Problem(
          409,
          "Lesson changed. Reload before starting another request.",
        );
    }
    try {
      const s = await getInterview(db, user, l.interview_id);
      const link = await connection(db, user);
      l.content = await infer(
        db,
        user,
        "lesson",
        {
          skill: l.skill,
          role: s.config.role,
          evidence: s.turns
            .filter((t) => t.question.skill === l.skill)
            .slice(-2),
        },
        lessonSchema,
        options.background ? s.config : link,
        s.id + id + (options.retryId || ""),
      );
      await db.rows(
        "UPDATE lessons SET content=$1,generation_state='ready',lease_until=NULL WHERE id=$2 AND user_id=$3",
        [JSON.stringify(l.content), id, user],
      );
    } catch (error) {
      await db.rows(
        "UPDATE lessons SET generation_state='attention',lease_until=NULL WHERE id=$1 AND user_id=$2 AND generation_state='running'",
        [id, user],
      );
      throw error;
    }
  }
  const { explanation, example, exercise, choices } = l.content;
  return { id, skill: l.skill, explanation, example, exercise, choices };
}
