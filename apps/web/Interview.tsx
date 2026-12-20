import { SpokenTurn } from "./SpokenTurn";
import {ReadAloud} from "./ReadAloud";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowRight,
  AudioLines,
  Check,
  Pause,
  Play,
  Printer,
  Send,
  SkipForward,
  Trash2,

} from "lucide-react";
import {
  categories,
  employers,
  type Config,
  type Interview,
  type Workspace,
} from "../../packages/shared/types";
import {
  api,
  Field,
  Heading,
  Panel,
  Notice,
  Empty,
  Link,
  Loading,
  navigate,
  useTask,
} from "./ui";
import Practice from "./Practice";
import { VoiceControls } from "./Voice";
export function Setup({
  w,
  refresh,
}: {
  w: Workspace;
  refresh: () => Promise<void>;
}) {
  const query = new URLSearchParams(location.search);
  const [cfg, set] = useState<Config>({
    role: query.get("role") || w.profile?.role || "",
    company: w.profile?.company || "",
    category: "Technical",
    difficulty: "Adaptive",
    style: "Professional",
    mode: "Practice",
    engine: w.connection || w.managedDefault ? "ai" : "workshop",
    duration: 15,
    language: w.profile?.language || "English",
    experience: w.profile?.experience || "Student",
    autoLessons: false,
    retainTranscript: true,
    resumeId: w.documents.find(d => d.kind === "resume" && d.approved)?.id,
    documentId: w.documents.find(
      (d) => d.kind === "job" && d.approved && (!query.has("document") || d.id === query.get("document")),
    )?.id,
    focus: query.get("focus") || "",
  });
  const [checkingVoice, setCheckingVoice] = useState(false);
  const [sample, setSample] = useState("");
  const [refreshError, setRefreshError] = useState("");
  useEffect(() => {
    let mounted = true;
    const sync = async () => {
      try {
        await refresh();
        if (mounted) setRefreshError("");
      } catch {
        if (mounted) setRefreshError("Could not update your AI connection. Reopen settings to check it.");
      }
    };
    void sync();
    window.addEventListener("focus", sync);
    return () => {
      mounted = false;
      window.removeEventListener("focus", sync);
    };
  }, [refresh]);
  const [allow, setAllow] = useState(false);
  const [confirm, setConfirm] = useState(false),
    task = useTask(),
    sessionId = useRef(crypto.randomUUID());
  const [waiting,setWaiting]=useState(0);
  useEffect(()=>{
    if (!task.busy) {setWaiting(0);return;}
    const started=Date.now();
    const timer=window.setInterval(()=>setWaiting(Math.floor((Date.now()-started)/1000)),1000);
    return ()=>window.clearInterval(timer);
  },[task.busy]);
  function update<K extends keyof Config>(k: K, v: Config[K]) {
    set({ ...cfg, ...(k === "category" ? {includeBoth:false} : {}), [k]: v });
    sessionId.current = crypto.randomUUID();
  }
  if (!w.profile)
    return (
      <Panel title="Add your career target">
        <p>
          Your profile supplies the role and experience level for an interview.
        </p>
        <Link to="/app/profile" className="btn primary">
          Set up profile
        </Link>
      </Panel>
    );
  return (
    <>
      <Heading
        kicker="INTERVIEW STUDIO / SETUP"
        title={confirm ? "Ready to start?" : "Plan your interview"}
        description={confirm ? "Check your choices before you begin." : "What role are you preparing for?"}
      />
      <Notice text={refreshError} />
      <Panel>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!confirm) {
              setConfirm(true);
              return;
            }
            void task.run(async () => {
              if (cfg.engine === "ai" && !w.connection) {
                if (!allow) throw Error("Confirm AI processing first.");
                await api("ai-providers/managed-default", "POST", {
                  consent: allow,
                });
              }
              const s = await api<Interview>("interviews", "POST", {
                id: sessionId.current,
                config: cfg,
              });
              navigate("/app/room/" + s.id);
              void refresh().catch(() => {});
            });
          }}
        >
          {confirm ? (
            <dl className="summary">
              {Object.entries(cfg)
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k === "documentId" ? "Job description" : k === "resumeId" ? "Résumé" : k === "includeBoth" ? "Coding and SQL" : k==="autoLessons" ? "Auto lessons" : k==="retainTranscript" ? "Save transcript" : k}</dt>
                    <dd>
                      {k === "documentId" || k === "resumeId"
                        ? w.documents.find((d) => d.id === v)?.name
                        : typeof v==="boolean" ? (v?"Yes":"No") : k==="duration" ? v+" minutes" : k==="engine" ? (v==="ai"?"AI interview":"Quick quiz") : String(v)}
                    </dd>
                  </div>
                ))}
            </dl>
          ) : (
            <>
              <div className="segmented">
                {(["workshop", "ai"] as const).map((v) => (
                  <button
                    type="button"
                    key={v}
                    className={cfg.engine === v ? "active" : ""}
                    disabled={v === "ai" && !w.connection && !w.managedDefault}
                    onClick={() => update("engine", v)}
                  >
                    {v === "ai" ? "AI interview" : "Quick quiz"}
                  </button>
                ))}
              </div>
              <p className="muted">
                {cfg.engine === "workshop"
                  ? "Answer three multiple-choice questions and get instant feedback."
                  : "Your AI interviewer uses your role, selected files and answers to tailor each question."}{" "}
                {!w.connection && <Link to="/app/settings">Connect AI</Link>}
              </p>
              {cfg.engine === "ai" && !w.connection && w.managedDefault && (
                <label className="check">
                  <input
                    type="checkbox"
                    required
                    checked={allow}
                    onChange={(e) => setAllow(e.target.checked)}
                  />{" "}
                  Use the platform model {w.managedDefault.model}. I allow{" "}
                  {w.managedDefault.provider} to process relevant profile,
                  approved document, interview, and learning data.
                </label>
              )}
              <div className="field-grid">
                <Field label="Target role">
                  <input
                    required
                    value={cfg.role}
                    onChange={(e) => update("role", e.target.value)}
                  />
                </Field>
                <Field label="Target company">
                  <input
                    list="employers"
                    value={cfg.company}
                    onChange={(e) => update("company", e.target.value)}
                  />
                  <datalist id="employers">
                    {employers.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </datalist>
                </Field>
                <Field label="Interview category">
                  <select
                    value={cfg.category}
                    onChange={(e) =>
                      update("category", e.target.value as Config["category"])
                    }
                  >
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Mode">
                  <select
                    value={cfg.mode}
                    onChange={(e) =>
                      update("mode", e.target.value as Config["mode"])
                    }
                  >
                    <option>Practice</option>
                    <option>Assessment</option>
                  </select>
                </Field>
                <Field label="Duration (minutes)">
                  <input
                    type="number"
                    min="5"
                    max="180"
                    required
                    value={cfg.duration}
                    onChange={(e) => update("duration", +e.target.value)}
                  />
                </Field>
                <Field label="Topic (optional)">
                  <input
                    value={cfg.focus || ""}
                    onChange={(e) => update("focus", e.target.value)}
                  />
                </Field>
                {cfg.engine === "ai" && (
                  <>
                    <Field label="Difficulty">
                      <select
                        value={cfg.difficulty}
                        onChange={(e) =>
                          update(
                            "difficulty",
                            e.target.value as Config["difficulty"],
                          )
                        }
                      >
                        {[
                          "Beginner",
                          "Intermediate",
                          "Advanced",
                          "Expert",
                          "Adaptive",
                        ].map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </Field>
                    {["Technical","Placement"].includes(cfg.category) && (
                      <label className="check">
                        <input type="checkbox" checked={!!cfg.includeBoth} onChange={e => update("includeBoth",e.target.checked)} />
                        Start with coding and SQL before the discussion
                      </label>
                    )}
                    <Field label="Approved résumé">
                      <select value={cfg.resumeId || ""} onChange={e => update("resumeId", e.target.value || undefined)}>
                        <option value="">No résumé</option>
                        {w.documents.filter(d => d.kind === "resume" && d.approved).map(d =>
                          <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Approved job description">
                      <select
                        value={cfg.documentId || ""}
                        onChange={(e) =>
                          update("documentId", e.target.value || undefined)
                        }
                      >
                        <option value="">No document</option>
                        {w.documents
                          .filter((d) => d.kind === "job" && d.approved)
                          .map((d) => (
                            <option value={d.id} key={d.id}>
                              {d.name}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <p>Both selected files will be shared with your AI model. <Link to="/app/documents">Manage files</Link></p>
                    <details className="interview-options"><summary>Style and language · {cfg.style} · {cfg.language}</summary>
                    <div className="field-grid">
                    <Field label="Interviewer style">
                      <select
                        value={cfg.style}
                        onChange={(e) =>
                          update("style", e.target.value as Config["style"])
                        }
                      >
                        {[
                          "Friendly",
                          "Professional",
                          "Strict",
                          "Panel",
                          "Rapid-fire",
                        ].map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Interview language">
                      <input
                        value={cfg.language}
                        onChange={(e) => update("language", e.target.value)}
                      />
                    </Field>
                    </div></details>
                  </>
                )}
              </div>
              {cfg.engine === "ai" && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={cfg.autoLessons}
                    onChange={(e) => update("autoLessons", e.target.checked)}
                  />
                  Use my AI budget to create lessons for scores below 70.
                </label>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={cfg.retainTranscript}
                  onChange={(e) => update("retainTranscript", e.target.checked)}
                />{" "}
                Save my answers and feedback. Turn this off to keep only scores and topics.
              </label>
            </>
          )}
          <Notice text={task.error} />
          {task.busy && cfg.engine==="ai" && <p role="status" className="muted">
            {waiting<15 ? "Preparing your first question" : "Still waiting for the AI response. Keep this page open. Your interview timer has not started."} · {waiting}s
          </p>}
          {task.error && cfg.engine==="ai" && /did not respond|Gemini is busy/.test(task.error) && <p>
            Your setup is still here. Retry or <Link to="/app/settings">choose another model</Link>.
          </p>}
          {task.error && /budget|quota|429/i.test(task.error) && cfg.engine === "ai" && w.budget && (
            <p>PrepMate budget at last refresh · {w.budget.remaining.toLocaleString()} tokens available.
              {" "}<Link to="/app/settings">Check current usage</Link>
              {task.error.includes("HTTP 429") && <> · <a href="https://aistudio.google.com/usage" target="_blank" rel="noreferrer">Google AI Studio usage</a></>}
            </p>
          )}
          <div className="actions">
            {confirm && (
              <button
                type="button"
                className="btn"
                disabled={task.busy} onClick={() => setConfirm(false)}
              >
                Edit setup
              </button>
            )}
            <button className={task.busy ? "btn primary thinking" : "btn primary"} disabled={task.busy}>
              {task.busy
                ? "Opening session…"
                : confirm
                  ? "Start interview"
                  : "Review setup"}
              <ArrowRight size={16} />
            </button>
          </div>
        </form>
      </Panel>
      <Panel>
        <button className="btn" aria-expanded={checkingVoice} onClick={() => {
          setCheckingVoice(!checkingVoice);
          setSample("");
        }}>{checkingVoice ? "Close voice check" : "Test microphone and playback"}</button>
        {checkingVoice && <div>
          <p>Try your microphone and speaker before starting an interview. This check uses no Gemini tokens.</p>
          {"speechSynthesis" in window && <ReadAloud text="Welcome to your practice interview. Can you hear this question?" language={cfg.language || "English"} />}
          <VoiceControls language={cfg.language || "English"} onTranscript={part => setSample(previous => (previous + " " + part).trim().slice(-6000))} />
          {sample && <p role="status">{sample}</p>}
        </div>}
      </Panel>
    </>
  );
}
export function Room({
  id,
  refresh,
  w,
}: {
  w: Workspace;
  id: string;
  refresh: () => Promise<void>;
}) {
  const [s, set] = useState<Interview | null>(null),
    [answer, setAnswer] = useState(""),
    [now, clock] = useState(Date.now()),
    task = useTask(),
    request = useRef(crypto.randomUUID());
  const [runId, attach] = useState<string>();
  const [spoken, setSpoken] = useState(false);
  const [loadedError, setError] = useState("");
  useEffect(() => {
    let live = true, sequence = 0;
    const path = "interviews/" + id;
    const events = typeof EventSource === "undefined" ? null : new EventSource("/api/v1/" + path + "/events");
    function sync() {
      const ticket = ++sequence;
      void api<Interview>(path)
      .then((v) => {
        if (!live || ticket !== sequence) return;
        setError("");
        set(old => old && old.id === v.id && new Date(old.updated_at) > new Date(v.updated_at) ? old : v);
        if (v.state === "reported") events?.close();
      })
      .catch((e) => {
        if (live && ticket === sequence) setError(e.message);
      });
    }
    sync();
    if (events) {
      events.onmessage = event => {
        if (event.data === "removed") {
          ++sequence;
          events.close();
          set(null);
          setError("This interview has been deleted.");
        } else sync();
      };
      events.onerror = () => setError("Live updates interrupted. Reconnecting…");
    }
    window.addEventListener("online", sync);
    return () => {
      window.removeEventListener("online", sync);
      events?.close();
      live = false;
    };
  }, [id]);
  useEffect(() => {
    const t = setInterval(() => clock(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useLayoutEffect(() => {
    attach(undefined);
    if (s?.current_question?.kind === "sql" || s?.current_question?.kind === "code") setSpoken(false);
    setAnswer("");
    request.current = crypto.randomUUID();
  }, [id,s?.current_question?.id]);
  useLayoutEffect(() => {
    if (s?.state !== "active") attach(undefined);
  }, [s?.state]);
  useLayoutEffect(() => {
    if (s && (s.turns?.length || s.state === "reported")) window.scrollTo(0,0);
  }, [s?.current_question?.id, s?.state, s?.turns?.length]);
  if (!s) return loadedError ? <Notice text={loadedError} /> : <Loading />;
  const q = s.current_question,
    practical = q?.kind === "sql" || q?.kind === "code",
    reported = s.state === "reported",
    turns = s.turns || [],
    previous = turns.at(-1),
    elapsed = Math.floor(((s.state === "paused" ? new Date(s.updated_at).valueOf() : now) - (s.paused_ms ?? 0) - new Date(s.created_at).valueOf()) / 1000);
  async function act(action: string, data?: unknown) {
    await task.run(async () => {
      const updated = await api<Interview>(
        "interviews/" + id + "/" + action,
        "POST",
        data,
      );
      set(updated);
      if (action === "respond" || action === "complete") setAnswer("");
      request.current = crypto.randomUUID();
      if (action === "respond" && updated.state === "active" && !updated.current_question) {
        const following = await api<Interview>("interviews/" + id + "/next","POST", {
          turnId: updated.turns?.at(-1)?.id, requestId: request.current,
        });
        set(following);
      }
      if (updated.state === "reported" || action === "pause" || action === "resume")
        void refresh().catch(() => setError("Progress saved. Refresh to update your dashboard."));
    });
  }
  const submit = (skip: boolean, response = answer) =>
    void act("respond", {
      requestId: request.current,
      questionId: q?.id,
      runId: skip ? undefined : runId,
      answer: skip ? "" : response,
      skip,
    });
  return (
    <>
      <Notice text={loadedError} />
      <Heading
        kicker={
          reported ? "INTERVIEW STUDIO / REPORT" : "INTERVIEW STUDIO / SESSION"
        }
        title={
          reported ? "Your interview report" : s.config.category + " interview"
        }
        description={[
          s.config.role,
          s.config.company,
          s.config.engine === "ai"
            ? "AI simulation · " + s.config.model
            : "Quick quiz",
        ]
          .filter(Boolean)
          .join(" · ")}
        action={
          reported ? (
            <button className="btn" onClick={() => window.print()}>
              <Printer size={16} /> Print / save PDF
            </button>
          ) : undefined
        }
      />
      {(!q || s.state!=="active") && <Notice text={task.error} />}
      {q && !task.error.includes("Gemini is busy") && task.error && s.config.engine === "ai" && !reported && (
        <button
          className="btn"
          disabled={task.busy}
          onClick={() => {
            void task.run(async () => {
              const saved = await api<Interview>("interviews/" + id);
              set(saved);
              request.current = crypto.randomUUID();
            });
          }}
        >
          Check saved progress and keep draft
        </button>
      )}
      {reported ? (
        <>
          <div className="stat-grid">
            <div className="stat">
              <span>Assessment score</span>
              <strong>{s.report?.score ?? "—"}</strong>
            </div>
            <div className="stat">
              <span>Answers assessed</span>
              <strong>{s.report?.attempted}</strong>
            </div>
            <div className="stat">
              <span>Skipped</span>
              <strong>{s.report?.skipped}</strong>
            </div>
            <div className="stat">
              <span>Skills sampled</span>
              <strong>{s.report?.skills.length}</strong>
            </div>
          </div>
          <Panel title="What to practice next">
            {s.report?.skills.length ? (
              <>
                {[...s.report.skills]
                  .sort((a, b) => a.score - b.score)
                  .map((v) => (
                    <p key={v.skill}>
                      <b>{v.skill}</b> · {v.score}/100 across {v.count} answer
                      {v.count !== 1 ? "s" : ""}
                    </p>
                  ))}
                <Link className="btn primary" to="/app/learning">
                  See lessons <ArrowRight size={15} />
                </Link>
              </>
            ) : (
              <Empty>This session contains no scored answers.</Empty>
            )}
          </Panel>
        </>
      ) : (
        <Panel>
          <div className="room-meta">
            <span className="pill">
              <span className="status-dot" /> {s.state}
            </span>
            <span>
              Elapsed {Math.max(0, Math.floor(elapsed / 60))}m{" "}
              {Math.max(0, elapsed % 60)}s · {s.config.duration} min target
            </span>
          </div>
          <progress className="iq-progress" aria-label="Interview time used"
            max={s.config.duration * 60} value={Math.max(0, elapsed)} />
          {elapsed >= s.config.duration * 60 && <p role="status">Target time reached. Finish this turn or end the interview to see your report.</p>}
          {previous && s.state === "active" && (
            <div role="status" className="last-turn">
              <strong>{previous.skipped ? "Question skipped" : previous.evaluation
                ? "Last answer · " + previous.evaluation.score + "/100" : "Answer saved"}</strong>
              {previous.evaluation && <p>{previous.evaluation.rationale}</p>}
            </div>
          )}
          {s.state === "active" && !q && previous && (
            task.busy ? <p className="thinking" role="status">Preparing your next question…</p> :
            <button className="btn primary" onClick={() => void act("next",{
              turnId:previous.id,requestId:crypto.randomUUID(),
            })}>Get next question</button>
          )}
          {s.state === "paused" ? (
            <>
              <h2>Session paused</h2>
              <button
                className="btn primary"
                onClick={() => void act("resume")}
                disabled={task.busy}
              >
                <Play size={16} /> Resume interview
              </button>
            </>
          ) : (
            q && (
              <>
                <p className="eyebrow">
                  <AudioLines size={16} />{" "}
                  {s.config.engine === "ai"
                    ? "AI INTERVIEWER"
                    : "KNOWLEDGE CHECK"}{" "}
                  / {turns.length + 1}
                </p>
                <h2 key={q.id} className="question" style={{whiteSpace:"pre-wrap"}}>{q.text}</h2>
                {q.options ? (
                  <div className="answers">
                    {q.options.map((o) => (
                      <button
                        className={answer === o ? "selected" : ""}
                        key={o}
                        onClick={() => setAnswer(o)}
                      >
                        {o}
                        {answer === o && <Check size={16} />}
                      </button>
                    ))}
                  </div>
                ) : (
                  <>
                    {practical && <Practice key={q.id} w={w} refresh={refresh} sql={q.kind === "sql"} interviewId={s.id}
                      live={{id:q.id,input:q.sampleInput,attach}} />}
                    <Field label={practical ? runId ? "Explain your solution (optional)" : "Explain your approach or paste a solution without running" : "Your response"}>
                      <textarea
                        readOnly={task.busy || spoken}
                        value={answer}
                        maxLength={6000}
                        onChange={(e) => setAnswer(e.target.value)}
                        rows={5}
                      />
                    </Field>
                    {answer.trim() && <small>
                      {answer.trim().split(/\s+/).length} words · {6000 - answer.length} characters left
                    </small>}
                    {!practical && !spoken && !task.busy && !answer && "speechSynthesis" in window &&
                      ("SpeechRecognition" in window || "webkitSpeechRecognition" in window) && (
                      <button type="button" className="btn" onClick={() => {
                        if (window.confirm("Start voice conversation? Your browser may process speech online. After each spoken question, the microphone listens and gives you four seconds to edit before sending your finished answer to the connected model for evaluation.")) setSpoken(true);
                      }}>Start voice conversation</button>
                    )}
                    {spoken && !task.busy && !task.error && <SpokenTurn key={q.id}
                      question={q.text} language={s.config.language || "English"}
                      receive={setAnswer} submit={text => submit(false,text)} exit={() => setSpoken(false)} />}
                    {spoken && task.error && <button className="btn" onClick={() => setSpoken(false)}>Review answer in text</button>}
                    {!spoken && <VoiceControls key={q.id} language={s.config.language || "English"}
                      onTranscript={(v) =>
                        setAnswer((prev) =>
                          (prev + " " + v).trim().slice(0, 6000),
                        )
                      }
                    />}
                  </>
                )}
                <Notice text={task.error} />
                {task.error.includes("Gemini is busy") && <p role="status">Your question is still open. {runId ? "Submit the same run again without rerunning your code." : "Your draft is still here."}</p>}
                <div className="actions">
                  <button
                    className="btn primary"
                    disabled={task.busy || spoken || (!answer.trim() && !runId)}
                    onClick={() => submit(false)}
                  >
                    {task.busy ? <span className="thinking" /> : <Send size={15} />}
                    {task.busy ? (s.config.engine === "ai" ? "Waiting for AI…" : "Saving…") : runId ? "Submit solution" : "Submit answer"}
                  </button>
                  <button
                    className="btn"
                    disabled={task.busy}
                    onClick={() => submit(true)}
                  >
                    <SkipForward size={15} /> Skip
                  </button>
                  {!spoken && "speechSynthesis" in window && (
                    <ReadAloud questionId={q.id} text={q.text} language={s.config.language||"English"}/>
                  )}
                </div>
              </>
            )
          )}
          <div className="room-controls">
            {s.state === "active" && (
              <button disabled={task.busy} onClick={() => { setSpoken(false); void act("pause"); }}>
                <Pause size={14} /> Pause session
              </button>
            )}
            <button
              disabled={task.busy}
              onClick={() => {
                if (
                  window.confirm("End the interview and generate your report?")
                )
                  void act("complete");
              }}
            >
              End interview
            </button>
          </div>
        </Panel>
      )}
      {reported && Boolean(s.practical?.length) && (
        <Panel title="Code and query results">
          {s.practical?.map((p) => (
            <details key={p.id}>
              <summary>
                {p.kind === "sql" ? "SQL execution" : "Coding submission"}
              </summary>
              <pre>{JSON.stringify(p.result, null, 2)}</pre>
            </details>
          ))}
        </Panel>
      )}
      <details className="room-history" open={reported}>
        <summary>{reported ? "Answers and feedback" : "Session transcript · "+turns.length}</summary>
      <Panel
      >
        {turns.length ? (
          turns.map((t, i) => (
            <details key={t.id} open={reported || i === turns.length - 1}>
              <summary>
                {i + 1}. {t.question.text}
              </summary>
              <p>
                <b>Your response</b>
                <br />
                {t.skipped ? "Skipped" : ["code","sql"].includes(t.question.kind || "") ? <code style={{whiteSpace:"pre-wrap"}}>{t.answer}</code> : t.answer}
              </p>
              {t.evaluation && (
                <>
                  <p>
                    <b>{t.evaluation.score}/100</b> · {t.evaluation.rationale}
                  </p>
                  <blockquote>{t.evaluation.quote}</blockquote>
                  {t.evaluation.missing && <p>{t.evaluation.missing}</p>}
                  <p>
                    <b>Example answer</b>
                    <br />
                    {t.evaluation.example}
                  </p>
                </>
              )}
            </details>
          ))
        ) : (
          <Empty>Submitted turns will appear here.</Empty>
        )}
      </Panel>
      <button
        className="btn danger"
        disabled={task.busy}
        onClick={() => {
          if (
            window.confirm("Delete this interview and its learning evidence?")
          )
            void task.run(async () => {
              await api("interviews/" + id, "DELETE");
              await refresh();
              navigate("/app/history");
            });
        }}
      >
        <Trash2 size={15} /> Delete interview
      </button>
      </details>
    </>
  );
}
