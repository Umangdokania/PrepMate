import { clearDrafts } from "./drafts";
import { useState, useEffect, useRef } from "react";
import { Cable, Check, Download, Trash2 } from "lucide-react";
import type { Workspace } from "../../packages/shared/types";
import { Field, Heading, Panel, Notice, Empty, Link, useTask, api } from "./ui";
const docs: Record<string, string> = {
  OpenAI: "https://platform.openai.com/docs",
  Groq: "https://console.groq.com/docs",
  Gemini: "https://ai.google.dev/gemini-api/docs",
  Anthropic: "https://platform.claude.com/docs",
  DeepSeek: "https://api-docs.deepseek.com",
  OpenRouter: "https://openrouter.ai/docs",
  Ollama: "https://docs.ollama.com",
};
export default function Settings({
  w,
  refresh,
}: {
  w: Workspace;
  refresh: () => Promise<void>;
}) {
  const choices = [
    ...w.managed.map((p) => ["managed", p]),
    ...w.byok.map((p) => ["byok", p]),
    ...(w.openRouterAuth ? [["authorize", "OpenRouter"]] : []),
    ...(w.local ? [["local", "Ollama"]] : []),
  ];
  const initial = w.connection || (w.managedDefault && { ...w.managedDefault, mode:"managed" });
  const initialIndex = choices.findIndex(([m,p]) => m === initial?.mode && p === initial.provider);
  const preset = initialIndex >= 0 && initial?.mode === "managed" ? initial.model : "";
  const [selected, setSelected] = useState(Math.max(0,initialIndex)),
    [key, setKey] = useState(""),
    [models, setModels] = useState<string[]>(preset ? [...new Set([preset,...Object.values(w.connection?.preferences || {}).filter(Boolean)])] : []),
    [model, setModel] = useState(preset),
    [consent, setConsent] = useState(false),
    [confirmText, setConfirm] = useState(""),
    [message, setMessage] = useState(""),
    task = useTask();
  const [mode, provider] = choices[selected] || [];
  const once = useRef(false),
    [limit, setLimit] = useState(Math.min(50000,w.connection?.token_limit ?? 50000)),
    [prefs, setPrefs] = useState<Record<string, string>>(w.connection?.preferences || {});
  useEffect(() => {
    const code = new URLSearchParams(location.search).get("code");
    if (!code || once.current) return;
    once.current = true;
    history.replaceState({}, "", location.pathname);
    const index = choices.findIndex((c) => c[0] === "authorize");
    if (index < 0) return;
    setSelected(index);
    setModels([]);
    setModel("");
    void task.run(async () => {
      const r = await api<{ models: string[] }>(
        "ai-providers/exchange",
        "POST",
        { code },
      );
      setModels(r.models);
      setModel(r.models[0] || "");
    });
  }, []);
  return (
    <>
      <Heading
        kicker="WORKSPACE / SETTINGS"
        title="Settings"
        description="Manage which provider receives your interview context and control your saved records."
      />
      <Panel title="AI model">
        <div className="inset">
          <Cable size={20} />
          <b>
            {w.connection
              ? w.connection.provider + " · " + w.connection.model
              : w.managedDefault
                ? `Available on request · ${w.managedDefault.model}`
                : "No connected model"}
          </b>
          <p>
            {w.connection
              ? "Generation test passed on " +
                new Date(w.connection.connected_at).toLocaleString()
              : w.managedDefault
                ? <>You can enable {w.managedDefault.provider} with your consent in <Link to="/app/setup">Mock interview</Link>. You can also test and save a model below.</>
                : "Quick quizzes and SQL practice are available without a provider."}
          </p>
        </div>
        {choices.length ? (
          <>
            <Field label="Provider and access mode">
              <select
                disabled={task.busy}
                value={selected}
                onChange={(e) => {
                  const index = +e.target.value;
                  const preferred = index === initialIndex ? preset : "";
                  setSelected(index);
                  setModels(preferred ? [preferred] : []);
                  setPrefs({});
                  setModel(preferred);
                  task.clearError();
                  setKey("");
                  setConsent(false);
                  setMessage("");
                }}
              >
                {choices.map(([m, p], i) => (
                  <option value={i} key={m + p}>
                    {p} · {m === "byok" ? "Use your own API key" : m}
                  </option>
                ))}
              </select>
            </Field>
            <a href={docs[provider]} target="_blank" rel="noreferrer">
              Provider documentation ↗
            </a>
            {mode === "byok" && (
              <Field label="Dedicated API key">
                <input
                  type="password"
                  autoComplete="off"
                  value={key}
                  onChange={(e) => {
                    setKey(e.target.value);
                    setModels([]);
                    setModel("");
                  }}
                />
              </Field>
            )}
            <div className="actions">
              {mode === "authorize" ? (
                <button
                  className="btn"
                  disabled={task.busy}
                  onClick={() =>
                    void task.run(async () => {
                      const r = await api<{ url: string }>(
                        "ai-providers/authorize",
                        "POST",
                      );
                      location.assign(r.url);
                    })
                  }
                >
                  Authorize with OpenRouter
                </button>
              ) : (
                <button
                  disabled={task.busy || (mode === "byok" && !key)}
                  className="btn"
                  onClick={() =>
                    void task.run(async () => {
                      const r = await api<{ models: string[] }>(
                        "ai-providers/models",
                        "POST",
                        { mode, provider, key },
                      );
                      const preferred = [model, initial?.mode === mode && initial.provider === provider ? initial.model : "",
                        mode === "managed" && w.managedDefault?.provider === provider ? w.managedDefault.model : ""]
                        .find(name => name && r.models.includes(name));
                      setModels(r.models);
                      setModel(preferred || r.models[0] || "");
                      setPrefs(old => Object.fromEntries(Object.entries(old).filter(([,name])=>r.models.includes(name))));
                      setMessage(
                        r.models.length
                          ? "Choose a model to test generation."
                          : "No models returned by this provider.",
                      );
                    })
                  }
                >
                  {provider === "Gemini" ? "Find Gemini models" : "Retrieve models"}
                </button>
              )}
            </div>
            {models.length > 0 && (
              <>
                <Field label="Model">
                  <select
                    disabled={task.busy}
                    value={model}
                    onChange={(e) => {setModel(e.target.value); setMessage(""); task.clearError();}}
                  >
                    {models.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </Field>
                {provider==="Gemini" && <Field label="Backup Gemini model (optional)" hint="If Gemini stays busy after a retry, use this model for the final attempt. Your main choice stays saved.">
                  <select value={prefs.backup || ""} onChange={e=>setPrefs({...prefs,backup:e.target.value})}>
                    <option value="">Retry the same model</option>
                    {models.filter(m=>m!==model).map(m=><option key={m}>{m}</option>)}
                  </select>
                </Field>}
                <details>
                  <summary>Task models and token budget</summary>
                  {["evaluation", "lesson", "mentor"].map((taskName) => (
                    <Field key={taskName} label={taskName + " model"}>
                      <select
                        value={prefs[taskName] || ""}
                        onChange={(e) =>
                          setPrefs({ ...prefs, [taskName]: e.target.value })
                        }
                      >
                        <option value="">Use interview model</option>
                        {models.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </Field>
                  ))}
                  <Field label="Daily tokens · up to 50,000">
                    <input
                      type="number"
                      min={2000}
                      max={50000}
                      value={limit}
                      onChange={(e) => setLimit(+e.target.value)}
                    />
                  </Field>
                </details>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />{" "}
                  I allow PrepMate to send relevant profile details, approved
                  document text, answers, and learning evidence to {provider}{" "}
                  when I use AI features.
                </label>
                <button
                  className="btn primary"
                  disabled={task.busy || !consent}
                  onClick={() =>
                    void task.run(async () => {
                      setMessage("");
                      await api("ai-providers/connect", "POST", {
                        mode: mode === "authorize" ? "byok" : mode,
                        authorized: mode === "authorize",
                        provider,
                        key,
                        model,
                        consent,
                        tokenLimit: limit,
                        preferences: {...prefs,backup:provider==="Gemini" && prefs.backup!==model ? prefs.backup : undefined},
                      });
                      setKey("");
                      if (mode !== "managed") setModels([]);
                      setMessage(
                        "Model generation test passed. Connection saved.",
                      );
                      await refresh();
                    })
                  }
                >
                  <Check size={16} /> {task.busy ? "Checking provider…" : "Test generation and save"}
                </button>
              </>
            )}
          </>
        ) : (
          <Empty>No AI service has been configured on this installation.</Empty>
        )}
        {w.connection && (
          <button
            className="btn danger"
            disabled={task.busy}
            onClick={() => {
              if (
                confirm(
                  "Disconnect this provider and delete its stored credential?",
                )
              )
                void task.run(async () => {
                  await api("ai-providers", "DELETE");
                  setMessage("Provider disconnected.");
                  await refresh();
                });
            }}
          >
            Disconnect provider
          </button>
        )}
        <p role="status">{task.busy ? "Contacting service…" : message}</p>
        <Notice text={task.error} />
        {task.error && mode === "managed" && w.managedDefault?.provider === provider && model !== w.managedDefault.model && (
          <button className="btn" disabled={task.busy} onClick={() => {
            const name = w.managedDefault!.model;
            setModels(old => [...new Set([name,...old])]);
            setModel(name);
            setPrefs({});
            setMessage("Default selected for all tasks. Test and save to connect.");
            task.clearError();
          }}>Select default · {w.managedDefault.model}</button>
        )}
      </Panel>
      <Panel title="Usage">
        {w.budget && <>
          <b>{w.budget.remaining.toLocaleString()} of {w.budget.limit.toLocaleString()} tokens available</b>
          <p>Last 24 hours · {w.budget.reported.toLocaleString()} reported · {w.budget.estimated.toLocaleString()} estimated · {w.budget.pending.toLocaleString()} temporarily reserved</p>
          <button className="btn" disabled={task.busy} onClick={() => void task.run(refresh)}>Refresh usage</button>
        </>}
        <p>{w.usage.toLocaleString()} provider-reported tokens across all time</p>
        <p>
          {w.usageDetails.cost === null
            ? "No cost estimate is available for the configured models."
            : "Estimated $" +
              w.usageDetails.cost.toFixed(4) +
              " USD across " +
              w.usageDetails.priced +
              " of " +
              w.usageDetails.calls +
              " metered requests, using operator-configured blended rates."}{" "}
          Billing is disabled.
        </p>
      </Panel>
      <Sessions />
      <Panel title="Account data">
        <p>
          Signed in as {w.email}. Your export includes transcripts, profile,
          submissions, assessments, and learning records.
        </p>
        <a className="btn" href="/api/v1/account/export" download>
          <Download size={16} /> Download my data
        </a>
        <hr />
        <p>
          Resetting preparation history removes interviews, practical
          submissions, learning records, and mentor messages. Your account,
          career profile, documents, and provider connection stay available.
        </p>
        <button
          className="btn danger"
          disabled={task.busy}
          onClick={() => {
            if (
              confirm(
                "Reset all preparation history? This action is permanent.",
              )
            )
              void task.run(async () => {
                await api("account/personalization", "DELETE", {
                  confirm: "RESET",
                });
                await refresh();
                setMessage("Preparation history reset.");
              });
          }}
        >
          Reset preparation history
        </button>
        <hr />
        <Field label="Type DELETE to permanently remove your account">
          <input
            value={confirmText}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="DELETE"
          />
        </Field>
        <button
          disabled={confirmText !== "DELETE" || task.busy}
          className="btn danger"
          onClick={() =>
            void task.run(async () => {
              await api("account", "DELETE", { confirm: confirmText });
              clearDrafts();
              location.assign("/");
            })
          }
        >
          <Trash2 size={16} /> Delete account
        </button>
      </Panel>
    </>
  );
}

type Login = {id:string; signed_in:string|null; expires:string; current_session:boolean};
function Sessions() {
  const [list,set] = useState<Login[]>([]);
  const task = useTask();
  async function load() {
    set(await api<Login[]>("sessions"));
  }
  useEffect(()=>{void task.run(load)},[]);
  function revoke(id:string) {
    void task.run(async()=>{
      await api("sessions/"+id,"DELETE",{});
      await load();
    });
  }
  return <Panel title="Active sessions">
    <Notice text={task.error}/>
    {list.map(s=><div className="inset" key={s.id}>
      <strong>{s.current_session?"This session":"Other session"}</strong>
      <p>{s.signed_in && "Signed in "+new Date(s.signed_in).toLocaleString()+" · "}Expires {new Date(s.expires).toLocaleString()}</p>
      {!s.current_session && <button className="btn" disabled={task.busy} onClick={()=>revoke(s.id)}>Sign out this session</button>}
    </div>)}
    <div className="actions">
      <button className="btn" disabled={task.busy} onClick={()=>void task.run(load)}>Refresh sessions</button>
      {list.length>1 && <button className="btn" disabled={task.busy} onClick={()=>revoke("others")}>Sign out all other sessions</button>}
    </div>
  </Panel>;
}
