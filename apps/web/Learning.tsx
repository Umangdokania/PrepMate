import { useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, Check } from "lucide-react";
import type { Workspace, LessonContent } from "../../packages/shared/types";
import {
  Field,
  Heading,
  Panel,
  Notice,
  Empty,
  useTask,
  api,
  Link,
  day,
} from "./ui";
export function Learning({
  w,
  refresh,
  revision,
}: {
  w: Workspace;
  refresh: () => Promise<void>;
  revision: boolean;
}) {
  const [active, setActive] = useState<
      | ({ id: string; skill: string } & Omit<
          LessonContent,
          "correct" | "feedback"
        >)
      | null
    >(null),
    [choice, setChoice] = useState(-1),
    [result, setResult] = useState(""),
    task = useTask();
  const [retryOnly, setRetryOnly] = useState(false);
  const retry = w.lessons.filter(l => (l.attempts ?? 0) > (l.passed ?? 0));
  const [search, setSearch] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const visible = (retryOnly && retry.length ? retry : w.lessons).filter(lesson =>
    (!dueOnly || lesson.due_on <= today) &&
    lesson.skill.toLowerCase().includes(search.trim().toLowerCase())
  );
  const completed = w.lessons.filter(lesson => lesson.completed_at).length;
  return (
    <>
      <Heading
        kicker={"LEARNING / " + (revision ? "REVISION" : "LESSONS")}
        title={revision ? "Review plan" : "Your lessons"}
        description={
          revision
            ? "Review concepts on their scheduled dates or adjust the plan."
            : "Study concepts from your own answers, check your understanding, and reassess."
        }
      />
      <Notice text={task.error} />
      {revision && <Deck w={w} refresh={refresh} />}
      {active && (
        <Panel title={active.skill}>
          <p>{active.explanation}</p>
          <div className="inset">
            <b>Worked example</b>
            <p>{active.example}</p>
          </div>
          <h3>{active.exercise}</h3>
          <div className="answers">
            {active.choices.map((v, i) => (
              <button
                key={v}
                className={choice === i ? "selected" : ""}
                onClick={() => setChoice(i)}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="actions">
            <button
              className="btn primary"
              disabled={task.busy || choice < 0}
              onClick={() =>
                void task.run(async () => {
                  const r = await api<{ correct: boolean; feedback: string }>(
                    "lessons/" + active.id + "/quiz",
                    "POST",
                    { choice },
                  );
                  setResult(
                    (r.correct ? "Correct. " : "Try again. ") + r.feedback,
                  );
                  await refresh();
                })
              }
            >
              <Check size={16} /> Check answer
            </button>
            <Link
              className="btn"
              to={"/app/setup?focus=" + encodeURIComponent(active.skill)}
            >
              Try again <ArrowRight size={15} />
            </Link>
          </div>
          <p role="status">{result}</p>
        </Panel>
      )}
      <Panel title={revision ? "Scheduled concepts" : "Recommended lessons"}>
        {w.lessons.length ? (
          <>
          <p>{completed} of {w.lessons.length} quizzes completed</p>
          <progress className="iq-progress" aria-label="Completed lesson quizzes"
            value={completed} max={w.lessons.length} />
          <Field label="Search concepts">
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
          </Field>
          <label className="check">
            <input type="checkbox" checked={dueOnly} onChange={event => setDueOnly(event.target.checked)} />
            Due today or overdue
          </label>
          {retry.length > 0 && <button className="btn" aria-pressed={retryOnly}
            onClick={() => setRetryOnly(!retryOnly)}>
            {retryOnly ? "Show all lessons" : `Review lessons with missed questions (${retry.length})`}
          </button>}
          {!visible.length && <Empty>No lessons match these filters.</Empty>}
          {visible.map((l) => (
            <div className="lesson-row" key={l.id}>
              <BookOpen size={20} />
              <div>
                <b>{l.skill}</b>
                <small>
                  {l.completed_at
                    ? "Quiz completed"
                    : {
                        queued: "Queued for generation",
                        running: "Generating",
                        attention: "Generation needs attention",
                        ready: "Ready to study",
                      }[l.generation_state] || "Generate on open"}{" "}
                  · Review {day(l.due_on)}
                  {!!l.attempts && ` · ${l.passed} correct in ${l.attempts} attempts`}
                </small>
              </div>
              {revision && (
                <input
                  aria-label={"Revision date for " + l.skill}
                  type="date"
                  defaultValue={l.due_on}
                  onChange={(e) => {
                    const date = e.target.value;
                    if (date)
                      void task.run(async () => {
                        await api("lessons/" + l.id + "/schedule", "POST", {
                          date,
                        });
                        await refresh();
                      });
                  }}
                />
              )}
              <button
                className="btn compact"
                disabled={task.busy}
                onClick={() =>
                  void task.run(async () => {
                    const retry = l.generation_state === "attention";
                    if (
                      retry &&
                      !confirm(
                        "Authorize a new AI lesson request? Your provider may charge for this request.",
                      )
                    )
                      return;
                    try {
                      setActive(
                        await api(
                          "lessons/" + l.id + "/open",
                          "POST",
                          retry ? { retryId: crypto.randomUUID() } : {},
                        ),
                      );
                    } finally {
                      await refresh();
                    }
                    setChoice(-1);
                    setResult("");
                    window.scrollTo(0, 0);
                  })
                }
              >
                {revision ? <CalendarDays size={14} /> : <BookOpen size={14} />}{" "}
                {l.generation_state === "attention"
                  ? "Retry generation"
                  : "Open"}
              </button>
            </div>
          ))}
          </>
        ) : (
          <Empty>
            Complete an interview with at least one assessed answer to unlock
            your first lesson and revision date.
          </Empty>
        )}
      </Panel>
    </>
  );
}
export function Mentor({
  w,
  refresh,
}: {
  w: Workspace;
  refresh: () => Promise<void>;
}) {
  const [question, setQuestion] = useState(""),
    task = useTask();
  return (
    <>
      <Heading
        kicker="LEARNING / MENTOR"
        title="Ask your AI mentor"
        description="Discuss a concept, review your practice history, or plan your next study session."
      />
      <Panel>
        {w.connection ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void task.run(async () => {
                await api("mentor", "POST", { question });
                setQuestion("");
                await refresh();
              });
            }}
          >
            <Field label="Your question">
              <textarea
                required
                maxLength={1500}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="What should I practice today?"
              />
            </Field>
            <button className="btn primary" disabled={task.busy}>
              {task.busy ? "Thinking…" : "Ask mentor"}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : (
          <>
            <p>Connect a model to discuss your learning evidence.</p>
            <Link to="/app/settings" className="btn primary">
              AI settings
            </Link>
          </>
        )}
        <Notice text={task.error} />
      </Panel>
      {w.mentor.map((m, i) => (
        <Panel title={m.question} key={i}>
          <p className="preserve">{m.answer}</p>
        </Panel>
      ))}
    </>
  );
}

function Deck({w,refresh}:{w:Workspace;refresh:()=>Promise<void>}) {
  const [reviewed,mark] = useState<string[]>([]);
  const [shown,show] = useState("");
  const task = useTask();
  const cards = w.lessons.filter(l=>l.content?.example && l.content?.explanation);
  if (!cards.length) return null;
  const card = cards.find(l=>!reviewed.includes(l.id));
  const revealed = shown === card?.id;
  function schedule(days:number) {
    if (!card) return;
    const today = new Intl.DateTimeFormat("sv-SE",{timeZone:w.preferences.timezone}).format(new Date());
    const date = new Date(Date.parse(today)+days*86400000).toISOString().slice(0,10);
    void task.run(async()=>{
      await api("lessons/"+card.id+"/schedule","POST",{date});
      mark(old=>[...old,card.id]);
      show("");
      await refresh();
    });
  }
  return <Panel title="Recall cards">
    {card ? <>
      <small>{reviewed.length} reviewed · {cards.length} cards</small>
      <h3>How would you explain {card.skill} in an interview?</h3>
      <p>Give a concrete example before revealing the lesson.</p>
      {!revealed ? <button className="btn primary" onClick={()=>show(card.id)}>Reveal lesson</button> :
        <><div className="inset"><p>{card.content.explanation}</p><p>{card.content.example}</p></div>
        <p>Schedule your next review. This does not affect your score.</p>
        <div className="actions">{[[1,"Hard"],[3,"Good"],[7,"Easy"]].map(([days,label])=>
          <button className="btn" key={label} disabled={task.busy} onClick={()=>schedule(Number(days))}>{label} · {days} {days===1?"day":"days"}</button>)}</div></>}
    </> : <button className="btn" onClick={()=>mark([])}>Review again</button>}
    <Notice text={task.error}/>
  </Panel>;
}
