import { challenges } from "../../packages/shared/challenges";
import { readDraft, writeDraft } from "./drafts";
import { useEffect, useRef, useState } from "react";
import { Editor } from "./Editor";
import { Play, Send } from "lucide-react";
import type { Workspace } from "../../packages/shared/types";
import { Heading, Panel, Field, Notice, Empty, useTask, api } from "./ui";
type Result = {
  runId?: string;
  samplePassed?: boolean;
  expected?: string;
  columns?: string[];
  rows?: unknown[][];
  error?: string;
  passed?: boolean | number;
  truncated?: boolean;
  total?: number;
  score?: number;
  status?: string;
  output?: string;
  seconds?: string;
  memoryKiB?: number;
};
export default function Practice({
  w,
  sql,
  refresh,
  interviewId, live,
}: {
  interviewId?: string;
  live?: {id:string; input?:string; attach:(id?:string)=>void};
  w: Workspace;
  sql: boolean;
  refresh: () => Promise<void>;
}) {
  const kind = sql ? "sql" : "code",
    bank = challenges[kind],
    [index, choose] = useState(0),
    [challenge,title,description,input,output] = bank[index],
    matches = w.submissions.filter(s => s.kind === kind && (s.result.challenge ?? bank[0][0]) === challenge),
    last = matches[0];
  const draftKey = (id: number) =>
    JSON.stringify([w.email, ...(live ? [live.id] : []), interviewId || "practice", kind, id, ...(index ? [challenge] : [])]);
  const revision = useRef(0);
  const starter = !live && sql ? "SELECT *\nFROM teams\nORDER BY name;" : "";
  const [source, setSource] = useState(
      () => readDraft(draftKey(0)) ?? (!live && sql ? last?.source : undefined) ?? starter,
    ),
    [warning, setWarning] = useState(false),
    [result, setResult] = useState<Result | null>(null),
    [stdin, setStdin] = useState("1 2"),
    [langs, setLangs] = useState<{ id: number; name: string }[]>([]),
    [lang, setLang] = useState(0),
    task = useTask();
  useEffect(() => {
    setSource(readDraft(draftKey(lang)) ?? (!live && sql ? last?.source : undefined) ?? starter);
    setResult(null);
    setStdin(live ? live.input || "" : input || "");
  }, [index]);
  const slot = [interviewId || "practice",kind,challenge,lang].join(".");
  function switchLanguage(id: number) {
    invalidate();
    setLang(id);
    setSource(readDraft(draftKey(id)) ?? starter);
    setResult(null);
  }
  function invalidate() {
    revision.current++;
    live?.attach();
    setResult(null);
  }
  function edit(value: string) {
    invalidate();
    setSource(value);
    setResult(null);
    setWarning(!writeDraft(draftKey(lang), value));
  }
  useEffect(() => {
    if (!sql && w.code)
      void task.run(async () => {
        const r = await api<{ languages: { id: number; name: string }[] }>(
          "code/languages",
        );
        setLangs(r.languages);
        switchLanguage(r.languages[0]?.id || 0);
      });
  }, [sql, w.code]);
  async function run(submit: boolean) {
    await task.run(async () => {
      invalidate();
      const ticket = revision.current;
      const r = await api<Result>(
        sql ? "sql/execute" : "code/" + (submit ? "submit" : "run"),
        "POST",
        { source, language: lang, stdin, interviewId, challenge: live ? "live" : challenge, questionId:live?.id },
      );
      if (ticket !== revision.current) return;
      setResult(r);
      live?.attach(r.runId);
      if (!live) await refresh();
    });
  }
  return (
    <>
      {!live && <Heading
        kicker="TECHNICAL PRACTICE"
        title={sql ? "SQL practice" : "Coding practice"}
        description={
          sql
            ? "Explore a disposable SQLite dataset. Each run starts with a fresh database."
            : "Run code in the configured code runner."
        }
      />}
      <Panel title={live ? (sql ? "SQL task" : "Coding task") : "Challenge · " + title}>
        {!live && <> <Field label="Choose a challenge">
          <select value={index} disabled={task.busy} onChange={e => {
            choose(+e.target.value);
          }}>
            {bank.map(([key,name],i) => <option key={key} value={i}>{name}</option>)}
          </select>
        </Field>
        <p>{description}</p></>}
        {live && <p>Run your solution here. Submitting sends your last run, source and explanation to the interviewer. Edit and rerun to update it.</p>}
        {sql ? (
          <details open={!!live}>
            <summary>Dataset & schema</summary>
            <pre>
              {
                "teams(id, name)\n1  Design\n2  Engineering\n3  Operations\n\napplications(id, team_id, stage)\n1  2  Interview\n2  1  Applied\n3  2  Offer"
              }
            </pre>
          </details>
        ) : live ? null : (
          <pre>
            Input {input}<br />
            Output {output}
          </pre>
        )}
      </Panel>
      <Panel title="Editor">
        {!sql && !w.code ? (
          <Empty>
            The isolated code execution service has not been configured. SQL
            practice is available.
          </Empty>
        ) : (
          <>
            {!sql && (
              <Field label="Runtime">
                <select value={lang} onChange={(e) => switchLanguage(+e.target.value)}>
                  {langs.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {!live && <CloudDraft key={slot} slot={slot} source={source} edit={edit} />}
            <Editor
              available={w.monaco}
              language={
                sql
                  ? "sql"
                  : (
                      langs.find((l) => l.id === lang)?.name.split(" ")[0] ||
                      "plaintext"
                    )
                      .toLowerCase()
                      .replace("c++", "cpp")
                      .replace("c#", "csharp")
              }
              value={source}
              change={edit}
              max={sql ? 12000 : 32000}
            />
            <div className="actions">
              <button className="btn" disabled={task.busy}
                onClick={() => {
                  if (!window.confirm("Discard this draft and reset the editor?")) return;
                  edit(starter);
                }}>Reset editor</button>
              <small role="status">{warning ? "Draft storage unavailable." : "Edits autosave in this tab."}</small>
            </div>
            {!sql && (
              <Field label="Standard input">
                <textarea rows={3} maxLength={2000}
                  value={stdin}
                  onChange={(e) => { invalidate(); setStdin(e.target.value); }}
                />
              </Field>
            )}
            <div className="actions">
              <button
                className="btn primary"
                disabled={task.busy || !source.trim() || (!sql && !lang)}
                onClick={() => void run(false)}
              >
                <Play size={15} />
                {task.busy ? "Executing…" : sql ? "Run query" : "Run code"}
              </button>
              {!sql && !live && (
                <button
                  className="btn"
                  disabled={task.busy || !lang || !source.trim()}
                  onClick={() => void run(true)}
                >
                  <Send size={15} /> Submit solution
                </button>
              )}
            </div>
          </>
        )}
        <Notice text={task.error} />
      </Panel>
      {result && (
        <Panel title="Output">
          {result.samplePassed !== undefined ? (
            <div role="status">
              <strong className={result.samplePassed ? "" : "notice"}>{result.status}</strong>
              <p>Expected output</p><pre>{result.expected}</pre>
              <p>Your output</p><pre>{result.output || "(empty)"}</pre>
              <small>This checks the sample only. Submit for a full review.</small>
            </div>
          ) : result.columns ? (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      {result.columns.map((c, i) => (
                        <th key={i}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows?.map((r, i) => (
                      <tr key={i}>
                        {r.map((v, j) => (
                          <td key={j}>{String(v ?? "NULL")}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                {live ? "Query executed." : result.passed
                  ? "Result matches the challenge."
                  : "The query did not match the expected rows across the challenge datasets."}{" "}
                {result.truncated ? "Showing the first 100 rows." : ""}
              </p>
            </>
          ) : (
            <pre>
              {result.error ||
                (result.total != null
                  ? String(result.passed) +
                    "/" +
                    result.total +
                    " test cases passed"
                  : (result.status || "") +
                    "\n" +
                    (result.output || "") +
                    "\n" +
                    (result.seconds ?? "—") +
                    " s · " +
                    (result.memoryKiB ?? "—") +
                    " KiB")}
            </pre>
          )}
        </Panel>
      )}
      {!live && <Panel title="Recent submissions">
        {matches
          .map((s) => (
            <details key={s.id}>
              <summary>{s.source.split("\n")[0].slice(0, 72)}</summary>
              <pre>{s.source}</pre>
              <button
                className="btn"
                onClick={() => {
                  edit(s.source);
                  setResult(s.result as Result);
                }}
              >
                Open submission
              </button>
            </details>
          ))}
        {!last && <Empty>Your executed submissions will appear here.</Empty>}
      </Panel>}
    </>
  );
}

type Saved = {revision:string; updated_at:string; source:string};
function CloudDraft({slot,source,edit}:{slot:string;source:string;edit:(s:string)=>void}) {
  const [saved,set] = useState<Saved|null|undefined>();
  const task = useTask();
  const path = "drafts/"+slot;
  return <details>
    <summary>Cross-device draft</summary>
    <p>Save a copy to your account for this exercise and runtime. Local edits stay in this tab until you save.</p>
    <button className="btn" disabled={task.busy} onClick={()=>void task.run(async()=>set(await api<Saved|null>(path)))}>
      {saved===undefined?"Check account":"Refresh saved copy"}
    </button>
    {saved===null && <p>No saved copy.</p>}
    {saved && <>
      <p>Saved {new Date(saved.updated_at).toLocaleString()}</p>
      <pre style={{maxHeight:180,overflow:"auto"}}>{saved.source}</pre>
      <button className="btn" disabled={task.busy} onClick={()=>{
        if (source===saved.source || confirm("Replace the local editor with this saved copy?")) edit(saved.source);
      }}>Load copy</button>
      <button className="btn" disabled={task.busy} onClick={()=>{
        if (confirm("Delete the account copy? Your local text will remain.")) void task.run(async()=>{
          await api(path,"DELETE",{revision:saved.revision});
          set(null);
        });
      }}>Delete copy</button>
    </>}
    {saved!==undefined && <button className="btn" disabled={task.busy || saved?.source===source} onClick={()=>void task.run(async()=>{
      const result = await api<Omit<Saved,"source">>(path,"PUT",{source,revision:saved?.revision??null});
      set({...result,source});
    })}>Save to account</button>}
    <Notice text={task.error}/>
  </details>;
}
