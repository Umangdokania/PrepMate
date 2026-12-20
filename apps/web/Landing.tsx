import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  ChevronDown,
  Code2,
  Compass,
  Mic,
  RotateCcw,
  Target,
} from "lucide-react";
import { api, Brand, Link, Theme } from "./ui";
const preview = [
  {
    role: "Technical interview",
    question: "How would you keep a busy checkout service responsive?",
    choices: ["Cache repeated reads", "Measure the bottleneck"],
    follow: [
      "What would you cache, and how would you keep prices current?",
      "Which metric would you inspect first, and what decision would it inform?",
    ],
  },
  {
    role: "Product interview",
    question:
      "Signups are growing, but activation is falling. Where would you start?",
    choices: ["Segment new users", "Review the first session"],
    follow: [
      "Which segment would you compare first, and why?",
      "Which action would tell you that a new user found value?",
    ],
  },
  {
    role: "Behavioral interview",
    question: "Tell me about a time your team disagreed on a deadline.",
    choices: ["Explain the situation", "Describe my decision"],
    follow: [
      "What was your responsibility in resolving the disagreement?",
      "What changed for your teammates after that decision?",
    ],
  },
];
export function Orb({ small = false }: { small?: boolean }) {
  return (
    <div className={"orb-field " + (small ? "small" : "")} aria-hidden="true">
      <div className="orbit o1" />
      <div className="orbit o2" />
      <div className="orbit o3" />
      <div className="orb">
        {Array.from({ length: 58 }, (_, i) => (
          <i
            key={i}
            style={{
              height:
                12 +
                82 *
                  Math.sin((Math.PI * i) / 57) ** 0.8 *
                  (0.8 + 0.18 * Math.sin(i * 0.2)) +
                "%",
              transform: "rotate(" + (i - 29) * 0.42 + "deg)",
              opacity: 0.55 + 0.44 * Math.sin((Math.PI * i) / 57),
            }}
          />
        ))}
      </div>
    </div>
  );
}
function Preview() {
  const [track, setTrack] = useState(0),
    [answer, setAnswer] = useState(-1);
  const item = preview[track];
  return (
    <section
      className="preview"
      id="preview"
      aria-label="Interactive interview preview"
    >
      <div className="preview-top">
        <span>
          <span className="status-dot" /> Interview room
        </span>
        <span className="tag">Interactive preview</span>
      </div>
      <div className="visual">
        <Orb />
      </div>
      <div className="preview-content">
        <div className="preview-meta">
          <AudioLines size={15} /> AI INTERVIEWER <span>/</span>
          <select
            aria-label="Preview interview type"
            value={track}
            onChange={(e) => {
              setTrack(+e.target.value);
              setAnswer(-1);
            }}
          >
            {preview.map((v, i) => (
              <option key={v.role} value={i}>
                {v.role}
              </option>
            ))}
          </select>
        </div>
        <h3>{answer < 0 ? item.question : item.follow[answer]}</h3>
        <div className="preview-options">
          {answer < 0 ? (
            item.choices.map((c, i) => (
              <button key={c} onClick={() => setAnswer(i)}>
                {c}
                <ArrowUpRight size={13} />
              </button>
            ))
          ) : (
            <button onClick={() => setAnswer(-1)}>
              <RotateCcw size={13} /> Try another answer
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
const features = [
  {
    icon: Mic,
    title: "Mock interview",
    text: "Practice the conversation, answer a follow-up, and pick up where you left off.",
  },
  {
    icon: Code2,
    title: "Technical practice",
    text: "Write queries against a disposable dataset and test code with an isolated runner.",
  },
  {
    icon: Compass,
    title: "Learning paths",
    text: "Turn a missed concept into a focused lesson, a short quiz, and a fresh assessment.",
  },
];
export default function Landing({ hasWorkspace = false }: { hasWorkspace?: boolean }) {
  const [signedIn, setSignedIn] = useState(hasWorkspace);
  useEffect(() => {
    let active = true;
    void api("sessions").then(
      () => { if (active) setSignedIn(true); },
      (error) => { if (active && error.status === 401) setSignedIn(false); },
    );
    return () => { active = false; };
  }, []);
  const home = signedIn ? "/app/dashboard" : "/";
  return (
    <div className="landing">
      <nav className="topbar">
        <Brand to={home} />
        <div className="toplinks">
          <a href="#features">Features</a>
          <a href="#cycle">How it works</a>
          <a href="#tracks">Interview types</a>
          <a href="#pricing">Pricing</a>
        </div>
        <div className="navend">
          <Theme />
          {signedIn ? (
            <Link to={home} className="btn primary compact">Dashboard <ArrowUpRight size={15} /></Link>
          ) : <>
          <Link to="/login" className="login-link">
            Log in
          </Link>
          <Link to="/signup" className="btn primary compact">
            Get started <ArrowUpRight size={15} />
          </Link>
          </>}
        </div>
      </nav>
      <main>
        <div className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <span className="line" /> INTERVIEW PRACTICE
            </p>
            <h1>
              Practice today. <em>Speak with confidence.</em>
            </h1>
            <p className="lead">
              Bring your résumé and a job description. Practice questions for that role, talk through your answers, and see what to work on next.
            </p>
            <div className="actions">
              <Link to={signedIn ? "/app/setup" : "/signup"} className="btn primary">
                Start your AI interview <ArrowRight size={17} />
              </Link>
              <a className="btn quiet" href="#features">
                See how it works <ChevronDown size={15} />
              </a>
            </div>
            <div className="hero-foot">
              <AudioLines size={16} /> Learn. Practice. Improve. Get hired.
            </div>
          </div>
          <Preview />
        </div>
        <section className="section" id="features">
          <p className="eyebrow">THE WORKSPACE</p>
          <div className="section-head">
            <h2>One place to prepare.</h2>
            <span>From your first question to your next attempt.</span>
          </div>
          <div className="card-grid">
            {features.map(({ icon: Icon, title, text }, i) => (
              <Link
                to={["/app/setup", "/app/sql", "/app/learning"][i]}
                className={"feature tint" + i}
                key={title}
              >
                <Icon />
                <h3>{title}</h3>
                <p>{text}</p>
                <ArrowUpRight className="feature-arrow" size={18} />
              </Link>
            ))}
          </div>
        </section>
        <section id="cycle" className="section">
          <p className="eyebrow">HOW IT WORKS</p>
          <h2>Practice with a purpose.</h2>
          <div className="card-grid">
            {[
              [
                "Choose your target",
                "Add a role, target company, skills, and a job description.",
              ],
              [
                "Work through a session",
                "Connect a model or start a guided knowledge check.",
              ],
              [
                "Review and return",
                "Inspect the report, practice a weak topic, and compare a later assessment.",
              ],
            ].map(([h, p], i) => (
              <article key={h} className="step">
                <span>0{i + 1}</span>
                <h3>{h}</h3>
                <p>{p}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="section split" id="tracks">
          <div>
            <p className="eyebrow">INTERVIEW TYPES</p>
            <h2>Build around your role.</h2>
            <p>
              Target a company, an approved job description, or both.
              Company-targeted sessions are practice simulations.
            </p>
          </div>
          <div className="track-list">
            {[
              "Technical & system design",
              "Coding & SQL",
              "Communication & behavioral",
              "Business & managerial",
            ].map((t) => (
              <Link key={t} to="/app/setup">
                <Target size={18} />
                {t}
                <ArrowUpRight size={15} />
              </Link>
            ))}
          </div>
        </section>
        <section className="section split" id="pricing">
          <div>
            <p className="eyebrow">ACCESS & PRICING</p>
            <h2>Start with practice.</h2>
            <p>
              Create an account for quick quizzes, SQL practice, and progress
              tracking.
            </p>
            <Link to={signedIn ? home : "/signup"} className="more">
              {signedIn ? "Open dashboard" : "Create an account"} <ArrowRight size={16} />
            </Link>
          </div>
          <div>
            <h3>AI connections</h3>
            <p>
              Platform-managed models, approved personal credentials, and
              operator-hosted Ollama models share the same preparation history.
            </p>
            <p>
              Billing is disabled. Your external provider may charge for its API
              usage.
            </p>
          </div>
        </section>
        <section id="faq" className="section">
          <p className="eyebrow">FAQ</p>
          <h2>Before your first session.</h2>
          {[
            [
              "Do I need an API key?",
              "Quick quizzes work immediately. For a mock interview, choose an AI model in Settings.",
            ],
            [
              "What gets scored?",
              "Reports cite submitted answers. Skipped questions are excluded. Completing a lesson does not change interview mastery.",
            ],
            [
              "Can I remove my data?",
              "Export your workspace, delete documents and interviews, disconnect providers, or delete your account in Settings.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>
      <footer>
        <Brand to={home} />
        <span>Learn. Practice. Improve. Get hired.</span>
        <div>
          <a href="#faq">FAQ</a> <Link to="/about">About</Link>{" "}
          <Link to="/privacy">Privacy</Link>
        </div>
      </footer>
    </div>
  );
}
export function Info({ privacy }: { privacy: boolean }) {
  return (
    <div className="public-info">
      <Brand />
      <h1>{privacy ? "Your preparation data" : "About PrepMate"}</h1>
      {privacy ? (
        <>
          <p>
            PrepMate stores approved profile and document text, submitted
            answers, assessment evidence, practice submissions and learning
            progress. Uploaded originals are discarded after extraction.
          </p>
          <p>
            AI mode sends relevant content to the provider you connect with
            consent. Camera preview stays in your browser. Speech recognition
            may use your browser vendor’s service.
          </p>
          <p>Use Settings to export your records or delete your account.</p>
        </>
      ) : (
        <p>
          A preparation workspace for students and professionals. Choose a role,
          practice an interview, inspect the evidence, and return to concepts
          that need work. Employers do not endorse the simulations.
        </p>
      )}
      <Link to="/" className="btn primary">
        Back to home
      </Link>
    </div>
  );
}
