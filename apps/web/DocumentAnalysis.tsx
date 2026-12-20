import { useState } from "react";
import { Sparkles, Save } from "lucide-react";
import type { Doc, Workspace } from "../../packages/shared/types";
import type { DocumentAnalysis } from "../api/analysis";
import { Field, Link, Notice, api, useTask } from "./ui";
export default function Analysis({
  doc,
  w,
  refresh,
}: {
  doc: Doc;
  w: Workspace;
  refresh: () => Promise<void>;
}) {
  const [data, set] = useState<DocumentAnalysis | null>(doc.analysis || null),
    [saved, setSaved] = useState(""),
    task = useTask();
  const [consent, setConsent] = useState(false);
  const skills = (w.profile?.skills || "")
    .split(",")
    .map((v) => v.trim().toLowerCase());
  const evidence = w.skills.filter((s) => s.role === w.profile?.role);
  return (
    <div className="inset">
      {w.connection ? (
        <>
          <label className="check">
            <input
              checked={consent}
              type="checkbox"
              onChange={(e) => setConsent(e.target.checked)}
            />{" "}
            Send the first 18,000 characters of this approved document to{" "}
            {w.connection.provider} for extraction.
          </label>
          <button
            disabled={!consent || task.busy}
            className="btn"
            onClick={() =>
              void task.run(async () => {
                set(
                  await api("documents/" + doc.id + "/analyze", "POST", {
                    consent: true,
                  }),
                );
                setSaved("Review the proposed fields before saving.");
              })
            }
          >
            <Sparkles size={15} />
            {task.busy ? "Processing…" : "Extract structured details"}
          </button>
        </>
      ) : (
        <Link to="/app/settings">Connect AI for structured extraction</Link>
      )}
      {data && (
        <>
          <div className="field-grid">
            {(Object.keys(data) as (keyof DocumentAnalysis)[]).map((k) => (
              <Field label={k.replace(/([A-Z])/g, " $1")} key={k}>
                {typeof data[k] === "string" ? (
                  <input
                    value={String(data[k])}
                    maxLength={400}
                    onChange={(e) => set({ ...data, [k]: e.target.value })}
                  />
                ) : (
                  <textarea
                    rows={2}
                    value={(data[k] as string[]).join("\n")}
                    onChange={(e) =>
                      set({ ...data, [k]: e.target.value.split("\n") })
                    }
                  />
                )}
              </Field>
            ))}
          </div>
          <button
            className="btn primary"
            disabled={task.busy}
            onClick={() =>
              void task.run(async () => {
                await api(
                  "documents/" + doc.id + "/analysis",
                  "PUT",
                  Object.fromEntries(
                    Object.entries(data).map(([k, v]) => [
                      k,
                      Array.isArray(v)
                        ? v.map((x) => x.trim()).filter(Boolean)
                        : v,
                    ]),
                  ),
                );
                await refresh();
                setSaved("Verified fields saved.");
              })
            }
          >
            <Save size={15} /> Approve extracted fields
          </button>
        </>
      )}
      {doc.analysis && doc.kind === "job" && (
        <div>
          <h3>Job-specific preparation</h3>
          {doc.analysis.skills.map((skill) => {
            const assessed = evidence.find(
              (s) => s.skill.toLowerCase() === skill.toLowerCase(),
            );
            return (
              <p key={skill}>
                <b>{skill}</b> ·{" "}
                {assessed
                  ? "Assessed " + assessed.score + "/100"
                  : skills.includes(skill.toLowerCase())
                    ? "Listed on profile · untested"
                    : "Missing from profile · untested"}{" "}
                ·{" "}
                <Link
                  to={
                    "/app/setup?focus=" +
                    encodeURIComponent(skill) +
                    "&document=" +
                    doc.id
                  }
                >
                  Practice this skill
                </Link>
              </p>
            );
          })}
        </div>
      )}
      {doc.analysis && doc.kind === "resume" && w.profile && (
        <button
          className="btn"
          onClick={() =>
            void task.run(async () => {
              await api("profile", "PUT", {
                ...w.profile,
                skills: [
                  ...new Set([
                    ...w.profile!.skills.split(",").map((v) => v.trim()),
                    ...doc.analysis!.skills,
                  ]),
                ]
                  .filter(Boolean)
                  .join(", "),
              });
              await refresh();
              setSaved("Approved résumé skills added to your profile.");
            })
          }
        >
          Add verified skills to profile
        </button>
      )}
      <p role="status">{saved}</p>
      <Notice text={task.error} />
    </div>
  );
}
