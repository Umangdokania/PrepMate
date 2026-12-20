import Analysis from "./DocumentAnalysis";
import { useState } from "react";
import { FileText, Save, Trash2, Upload } from "lucide-react";
import { type Workspace } from "../../packages/shared/types";
import { Field, Heading, Panel, Notice, Empty, useTask, api } from "./ui";
const tags = [
  "JavaScript",
  "TypeScript",
  "Python",
  "Java",
  "C++",
  "SQL",
  "React",
  "PostgreSQL",
  "Excel",
  "Accounting",
  "Marketing",
  "Communication",
  "Leadership",
  "Sales",
  "Analytics",
  "Project management",
  "Customer service",
  "Git",
  "Data analysis",
  "Finance",
  "Recruitment",
  "Machine learning",
  "Operations",
  "Design",
  "Go",
  "Rust",
];
export default function Documents({
  w,
  refresh,
}: {
  w: Workspace;
  refresh: () => Promise<void>;
}) {
  const [kind, setKind] = useState<"job" | "resume">("job"),
    [name, setName] = useState(""),
    [body, setBody] = useState(""),
    [note, setNote] = useState(""),
    task = useTask();
  const profile = (w.profile?.skills || "")
      .toLowerCase()
      .split(",")
      .map((x) => x.trim()),
    requirements = tags.filter((t) =>
      (" " + body.toLowerCase() + " ").includes(t.toLowerCase()),
    ),
    matched = requirements.filter((t) => profile.includes(t.toLowerCase()));
  return (
    <>
      <Heading
        kicker="TARGETING / DOCUMENTS"
        title="Résumés & job descriptions"
        description="Review extracted text before saving it to your interview context."
      />
      <Panel>
        <div className="segmented">
          {(["job", "resume"] as const).map((k) => (
            <button
              className={kind === k ? "active" : ""}
              key={k}
              onClick={() => {
                setKind(k);
                setName("");
                setBody("");
                setNote("");
              }}
            >
              {k === "job" ? "Job description" : "Résumé"}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              await api("documents", "POST", {
                kind,
                name,
                body,
                approved: true,
              });
              setBody("");
              setName("");
              setNote("Document approved and saved.");
              await refresh();
            });
          }}
        >
          <label className="upload">
            <Upload size={21} />
            <span>
              Import PDF, DOCX, or TXT{" "}
              <small>Up to 2 MiB · text-based documents</small>
            </span>
            <input
              type="file"
              disabled={task.busy}
              accept=".pdf,.docx,.txt"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void task.run(async () => {
                  if (file.size > 2 * 1024 * 1024)
                    throw Error("Choose a file under 2 MiB.");
                  const data = await new Promise<string>((ok, bad) => {
                    const r = new FileReader();
                    r.onload = () => ok(String(r.result).split(",")[1]);
                    r.onerror = bad;
                    r.readAsDataURL(file);
                  });
                  const result = await api<{ body: string }>(
                    "documents/extract",
                    "POST",
                    { name: file.name, base64: data },
                  );
                  setName(file.name);
                  setBody(result.body);
                  setNote("Review and edit the extracted text before saving.");
                });
              }}
            />
          </label>
          <Field label="Document name">
            <input
              required
              maxLength={180}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Paste or edit document text">
            <textarea
              required
              rows={7}
              maxLength={60000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </Field>
          {kind === "job" && body && (
            <div className="inset">
              <h3>Skill comparison</h3>
              <p>Profile matches · {matched.join(", ") || "None identified"}</p>
              <p>
                Other mentioned skills ·{" "}
                {requirements.filter((v) => !matched.includes(v)).join(", ") ||
                  "None identified"}
              </p>
              <small>
                Keyword comparison with self-reported skills. Assessment
                evidence appears in Analytics.
              </small>
            </div>
          )}
          <button className="btn primary" disabled={task.busy}>
            <Save size={15} /> Approve and save
          </button>
        </form>
        <Notice text={task.error} />
        <p role="status">{note}</p>
      </Panel>
      <Panel title="Saved documents">
        {w.documents.length ? (
          w.documents.map((d) => (
            <details key={d.id}>
              <summary>
                <FileText size={15} /> {d.name} · {d.kind}
              </summary>
              <p className="preserve">{d.body}</p>
              <Analysis doc={d} w={w} refresh={refresh} />
              <button
                className="btn danger"
                onClick={() => {
                  if (confirm("Delete " + d.name + "?"))
                    void task.run(async () => {
                      await api("documents/" + d.id, "DELETE");
                      await refresh();
                    });
                }}
              >
                <Trash2 size={15} /> Delete
              </button>
            </details>
          ))
        ) : (
          <Empty>
            Your approved résumés and job descriptions will appear here.
          </Empty>
        )}
      </Panel>
    </>
  );
}
