import { useState } from "react";
import { ArrowUpRight, Search, Target } from "lucide-react";
import { employers, type Workspace } from "../../packages/shared/types";
import { Field, Heading, Panel, Notice, api, useTask } from "./ui";
export function Companies({
  w,
  refresh,
}: {
  w: Workspace;
  refresh: () => Promise<void>;
}) {
  const [term, set] = useState(""),
    [selected, choose] = useState(w.profile?.company || "Microsoft"),
    [message, setMessage] = useState(""),
    task = useTask();
  const list = employers.filter((p) =>
    p.toLowerCase().includes(term.toLowerCase()),
  );
  if (term.trim() && !list.includes(term.trim())) list.push(term.trim());
  const info = w.companies.find((c) => c.name === selected);
  return (
    <>
      <Heading
        kicker="TARGETING / COMPANIES"
        title="Companies"
        description="Set an employer as your practice target. Add a job description to specify the skills you want to assess."
      />
      <div className="two">
        <Panel title="Find a company">
          <Field label="Search or enter a custom company">
            <input
              value={term}
              maxLength={160}
              onChange={(e) => set(e.target.value)}
              placeholder="Company name"
            />
          </Field>
          <div className="answers">
            {list.map((v) => (
              <button
                className={v === selected ? "selected" : ""}
                onClick={() => {
                  choose(v);
                  setMessage("");
                }}
                key={v}
              >
                {v}
                <Search size={14} />
              </button>
            ))}
          </div>
        </Panel>
        <Panel title={selected}>
          <p>{info?.industry || "Practice target"}</p>
          <div className="inset">
            <p>
              {info?.overview ||
                "Create a role-specific practice simulation for this company. This entry has no verified hiring-process summary."}
            </p>
            {info?.source && (
              <a href={info.source} target="_blank" rel="noreferrer">
                Official hiring resource <ArrowUpRight size={14} /> · Checked{" "}
                {info.verified_on}
              </a>
            )}
          </div>
          <button
            disabled={!w.profile || task.busy}
            className="btn primary"
            onClick={() =>
              void task.run(async () => {
                await api("profile", "PUT", {
                  ...w.profile,
                  company: selected,
                });
                await refresh();
                setMessage("Target company updated.");
              })
            }
          >
            <Target size={15} /> Set as target company
          </button>
          <p role="status">{message}</p>
          <Notice text={task.error} />
        </Panel>
      </div>
    </>
  );
}
