import { useState } from "react";
import { ArrowRight, ArrowLeft, Check } from "lucide-react";
import { Field, Heading, Panel, Notice, useTask, api, navigate } from "./ui";
import type { Profile } from "../../packages/shared/types";
export const blank: Profile = {
  name: "",
  role: "",
  company: "",
  education: "",
  college: "",
  degree: "",
  specialization: "",
  year: "",
  experience: "Student",
  employment: "",
  skills: "",
  languages: "",
  interests: "",
  history: "",
  language: "English",
  goals: "",
  minutes: 30,
  targetDate: "",
};
export default function ProfileForm({
  initial,
  refresh,
}: {
  initial: Profile | null;
  refresh: () => Promise<void>;
}) {
  const [p, set] = useState(initial || blank),
    [step, setStep] = useState(0),
    task = useTask();
  const groups: [keyof Profile, string, string?][][] = [
    [
      ["name", "Full name", "Your name"],
      ["role", "Target role", "e.g. Software engineer"],
      ["company", "Target company", "e.g. Microsoft"],
      ["experience", "Experience level"],
      ["employment", "Employment status"],
      ["language", "Interview language"],
    ],
    [
      ["education", "Education level"],
      ["college", "College or university"],
      ["degree", "Degree"],
      ["specialization", "Specialization"],
      ["year", "Graduation year"],
      [
        "skills",
        "Technical and professional skills",
        "Separate skills with commas",
      ],
      ["languages", "Programming languages"],
      ["interests", "Career interests"],
    ],
    [
      ["history", "Interview experience"],
      ["goals", "Preparation goals"],
      ["minutes", "Daily study time (minutes)"],
      ["targetDate", "Interview target date"],
    ],
  ];
  return (
    <>
      <Heading
        kicker="CAREER PROFILE"
        title={initial ? "Your profile" : "Set up your workspace"}
        description="Choose the role and preparation goals your practice should reflect."
      />
      <Panel>
        <div className="step-tabs">
          {["Career target", "Background", "Study plan"].map((s, i) => (
            <span className={step === i ? "active" : ""} key={s}>
              {i + 1} · {s}
            </span>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (step < 2) {
              setStep(step + 1);
              return;
            }
            void task.run(async () => {
              await api("profile", "PUT", p);
              await refresh();
              navigate("/app/dashboard");
            });
          }}
        >
          <div className="field-grid">
            {groups[step].map(([key, label, placeholder]) => (
              <Field key={key} label={label}>
                <input
                  required={["name", "role", "minutes"].includes(key)}
                  maxLength={key === "goals" || key === "skills" ? 1000 : 160}
                  type={
                    key === "minutes"
                      ? "number"
                      : key === "targetDate"
                        ? "date"
                        : "text"
                  }
                  min={key === "minutes" ? 5 : undefined}
                  max={key === "minutes" ? 480 : undefined}
                  value={p[key]}
                  placeholder={placeholder}
                  onChange={(e) =>
                    set({
                      ...p,
                      [key]:
                        key === "minutes"
                          ? Number(e.target.value)
                          : e.target.value,
                    })
                  }
                />
              </Field>
            ))}
          </div>
          <Notice text={task.error} />
          <div className="actions">
            {step > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => setStep(step - 1)}
              >
                <ArrowLeft size={16} /> Back
              </button>
            )}
            <button className="btn primary" disabled={task.busy}>
              {step === 2 ? "Save profile" : "Continue"}{" "}
              {step === 2 ? <Check size={16} /> : <ArrowRight size={16} />}
            </button>
          </div>
        </form>
      </Panel>
    </>
  );
}
