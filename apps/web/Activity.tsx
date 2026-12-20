import { useEffect, useState } from "react";
import type { Workspace } from "../../packages/shared/types";
import { Heading, Panel, Field, Empty, Link, Notice, api, useTask } from "./ui";
export function Activity({
  w,
  refresh,
}: {
  w: Workspace;
  refresh: () => Promise<void>;
}) {
  const [feedback, setFeedback] = useState(""),
    [message, setMessage] = useState(""),
    task = useTask();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: w.preferences.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const date = ["year", "month", "day"]
    .map((k) => today.find((p) => p.type === k)?.value)
    .join("-");
  const due = w.lessons.filter((l) => l.due_on <= date);
  return (
    <>
      <Heading kicker="WORKSPACE / ACTIVITY" title="Inbox & help" />
      <Panel title="Preparation reminders">
        <label className="check">
          <input
            type="checkbox"
            checked={w.preferences.reminders}
            onChange={(e) => {
              const reminders = e.target.checked;
              void task.run(async () => {
                await api("preferences", "PUT", {
                  reminders,
                  timezone:
                    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
                });
                await refresh();
              });
            }}
          />{" "}
          Show in-app revision reminders
        </label>
        {w.preferences.reminders &&
          due.map((l) => (
            <p key={l.id}>
              <Link to="/app/revision">Revise {l.skill}</Link> · Due {l.due_on}
            </p>
          ))}
        {w.preferences.reminders && !due.length && (
          <Empty>No revisions are due today.</Empty>
        )}
      </Panel>
      <Panel title="Recent reports">
        {w.interviews
          .filter((i) => i.state === "reported")
          .slice(0, 5)
          .map((i) => (
            <p key={i.id}>
              <Link to={"/app/room/" + i.id}>
                {i.config.category} report · {i.config.role}
              </Link>
            </p>
          ))}
        {!w.interviews.some((i) => i.state === "reported") && (
          <Empty>Completed reports will appear here.</Empty>
        )}
      </Panel>
      <Panel title="Contact the workspace administrator">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              await api("feedback", "POST", { body: feedback });
              setFeedback("");
              setMessage("Feedback saved for administrator review.");
            });
          }}
        >
          <Field label="Feedback">
            <textarea
              required
              maxLength={2000}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
            />
          </Field>
          <button disabled={task.busy} className="btn primary">
            Send feedback
          </button>
        </form>
        <p role="status">{message}</p>
      </Panel>
      <Notice text={task.error} />
    </>
  );
}
type AdminData = {
  dailyCalls: number;
  stats: { accounts: number; reports: number; tokens: number };
  feedback: { body: string }[];
  audit: { action: string; created_at: string }[];
};
export function Admin() {
  const [data, set] = useState<AdminData | null>(null),
    [calls, setCalls] = useState(40),
    task = useTask();
  useEffect(() => {
    void task.run(async () => {
      const r = await api<AdminData>("admin");
      set(r);
      setCalls(r.dailyCalls);
    });
  }, []);
  return (
    <>
      <Heading kicker="ADMINISTRATION" title="Platform operations" />
      <Notice text={task.error} />
      {data && (
        <>
          <Panel title="Platform totals">
            <p>
              {data.stats.accounts} accounts · {data.stats.reports} completed
              reports · {data.stats.tokens} reported tokens
            </p>
          </Panel>
          <Panel title="Usage entitlements">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void task.run(async () =>
                  set(await api("admin", "POST", { dailyCalls: calls })),
                );
              }}
            >
              <Field label="AI calls per user per 24 hours">
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={calls}
                  onChange={(e) => setCalls(+e.target.value)}
                />
              </Field>
              <button className="btn primary" disabled={task.busy}>
                Save limit
              </button>
            </form>
          </Panel>
          <Panel title="Feedback">
            {data.feedback.length ? (
              data.feedback.map((f, i) => <p key={i}>{f.body}</p>)
            ) : (
              <Empty>No feedback received.</Empty>
            )}
          </Panel>
          <Panel title="Administrative audit">
            {data.audit.map((a, i) => (
              <p key={i}>
                {new Date(a.created_at).toLocaleDateString()} · {a.action}
              </p>
            ))}
          </Panel>
        </>
      )}
    </>
  );
}
