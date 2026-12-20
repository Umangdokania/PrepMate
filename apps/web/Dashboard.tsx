import { SkillChart } from "./SkillChart";
import { useState } from "react";
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  ChevronRight,
  Code2,
  Database,
  Target,
  TrendingUp,
} from "lucide-react";
import type { Interview, Workspace } from "../../packages/shared/types";
import { api, Notice, useTask, Heading, Panel, Link, Empty, More, day } from "./ui";
import { Trail } from "./Trail";
export function History({ items: initial }: { items: Interview[] }) {
  const [more,append] = useState<Interview[]>([]);
  const [end,finish] = useState(false);
  const task = useTask();
  const items = [...initial,...more];
  return items.length ? (
    <div className="row-list">
      {items.map((s) => (
        <Link key={s.id} to={"/app/room/" + s.id}>
          <span className="list-icon">
            <AudioLines size={17} />
          </span>
          <div>
            <b>{s.config.category} interview</b>
            <small>
              {[s.config.role, s.config.company, day(s.created_at)]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
          <span className="pill">
            {s.state === "reported"
              ? s.report?.score == null
                ? "Unassessed"
                : s.report.score + "/100"
              : s.state}
          </span>
          <ChevronRight size={15} />
        </Link>
      ))}
      {initial.length===80 && !end && <button className="btn" disabled={task.busy} onClick={()=>void task.run(async()=>{
        const page = await api<Interview[]>("history/"+items[items.length-1].id);
        append(old=>[...old,...page]);
        finish(page.length<80);
      })}>Load older interviews</button>}
      <Notice text={task.error}/>
    </div>
  ) : (
    <Empty>
      Your first session will appear here. You can leave an active interview and
      return to the same question.
    </Empty>
  );
}
export default function Dashboard({ w }: { w: Workspace }) {
  const role = w.profile?.role || w.interviews[0]?.config.role;
  const priorities = w.skills
    .filter(item => item.role === role && item.score < 70)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3);
  const completed = w.interviews.filter((s) => s.state === "reported"),
    last = completed.find((s) => s.report?.score != null),
    due = w.lessons.filter(
      (l) => l.due_on <= new Date().toISOString().slice(0, 10),
    ),
    active = w.interviews.find((s) => s.state !== "reported");
  return (
    <>
      <div className="hello">
        <h1>Welcome{w.profile ? ", "+w.profile.name.trim().split(/\s+/)[0] : ""}.</h1>
        <time>{new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",timeZone:w.preferences.timezone}).format(new Date())}</time>
      </div>
      <section className="journey">
        <Trail/>
        <div>
          <span><AudioLines size={17}/>{active ? "In progress" : "Mock interview"}</span>
          <h2>{active ? "Pick up where you left off." : "Make your next interview feel familiar."}</h2>
          <p>{[(active?.config||w.profile)?.role,(active?.config||w.profile)?.company].filter(Boolean).join(" at ") || "Choose a role and practice at your own pace."}</p>
          <Link className="btn" to={active ? "/app/room/"+active.id : "/app/setup"}>
            {active ? "Resume interview" : "Start practicing"} <ArrowRight size={16}/>
          </Link>
          {active && <Link className="fresh" to="/app/setup">Start fresh</Link>}
        </div>
      </section>
      <div className="snapshot">
        {[[Target,"Last score",last?.report?.score==null?"—":last.report.score+"/100","history"],
          [AudioLines,"Interviews done",completed.length,"history"],
          [BookOpen,"Due for review",due.length,"revision"],
          [TrendingUp,"Skills practiced",new Set(w.skills.map(i=>i.skill)).size,"analytics"]].map(([Icon,label,value,to])=>{
            const Glyph=Icon as typeof Target;
            return <Link key={String(label)} to={"/app/"+to}><Glyph size={19}/><span>{String(label)}</span><b>{String(value)}</b></Link>
          })}
      </div>
      <div className="home-grid">
        <Panel title="Recent interviews">
          <History items={w.interviews.slice(0,3)}/>
          <More to="/app/history">View all interviews</More>
        </Panel>
        <Week w={w}/>
      </div>
      <div className="shortcuts">
        <Link to="/app/code"><Code2/>Write code<ChevronRight/></Link>
        <Link to="/app/sql"><Database/>Practice SQL<ChevronRight/></Link>
        <Link to="/app/learning"><BookOpen/>My lessons<ChevronRight/></Link>
      </div>
      {due.length > 0 && (
        <Panel title="Due for review">
          <p>{due.slice(0, 3).map(lesson => lesson.skill).join(" · ")}
            {due.length > 3 && ` and ${due.length - 3} more`}
          </p>
          <Link className="btn primary" to="/app/revision">Review now <ArrowRight size={16} /></Link>
        </Panel>
      )}
      {priorities.length > 0 && (
        <Panel title={`Practice next for ${role}`}>
          <div className="row-list">
            {priorities.map(item => (
              <Link key={item.rubric + ":" + item.skill}
                to={"/app/setup?" + new URLSearchParams({focus: item.skill, role: item.role})}>
                <Target size={18} />
                <div>
                  <b>{item.skill}</b>
                  <small>{item.rubric} · Latest score {item.score}/100
                    {item.previous != null && ` · Previous ${item.previous}/100`}
                  </small>
                </div>
                <span>Practice</span>
                <ChevronRight size={16} />
              </Link>
            ))}
          </div>
        </Panel>
      )}
      <details className="deep-dive"><summary>Practice calendar and readiness</summary>
      <Calendar w={w} />
      <Panel title="Role readiness">
        <p>
          <b>
            {w.readiness.score == null
              ? "Keep practicing"
              : w.readiness.score + "/100"}
          </b>{" "}
          · {w.readiness.coverage}% of the assessment criteria covered for{" "}
          {w.profile?.role || "your target role"}.
        </p>
        <p>
          Requires at least three AI-evaluated answers across two sessions and
          two competency groups. Evidence confidence ·{" "}
          {w.readiness.confidence.toLowerCase()}.
        </p>
        <small>Unassessed · {w.readiness.missing.join(", ") || "None"}</small>
      </Panel>
      </details>
    </>
  );
}
export function Analytics({ w }: { w: Workspace }) {
  const [role, setRole] = useState(w.profile?.role || w.interviews[0]?.config.role || ""),
    [rubric, setRubric] = useState("applied-answer-v1");
  const [days, setDays] = useState(0),
    [company, setCompany] = useState(""),
    [category, setCategory] = useState("");
  const history = w.interviews
    .filter(
      (s) =>
        s.state === "reported" &&
        s.config.role === role &&
        s.report?.rubric === rubric &&
        s.report.score != null &&
        (!days ||
          Date.now() - new Date(s.created_at).getTime() <= days * 86400000) &&
        (!company || s.config.company === company) &&
        (!category || s.config.category === category),
    )
    .reverse();
  const scores = history.map(session => session.report!.score!);
  const change = scores.length > 1 ? scores[scores.length - 1] - scores[0] : null;
  const skills = w.skills.filter((s) => s.role === role && s.rubric === rubric);
  return (
    <>
      <Heading
        kicker="PROGRESS / ANALYTICS"
        title="Your progress"
        description="See how your scores changed across interviews for the same role."
      />
      <Panel>
        <div className="field-grid">
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {[
                ...new Set([
                  w.profile?.role || "",
                  ...w.interviews.map((s) => s.config.role),
                ]),
              ].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            Evidence type
            <select value={rubric} onChange={(e) => setRubric(e.target.value)}>
              <option value="applied-answer-v1">AI interview rubric</option>
              <option value="knowledge-check-v1">
                Guided knowledge checks
              </option>
            </select>
          </label>
          <label>
            Timeline range
            <select value={days} onChange={(e) => setDays(+e.target.value)}>
              <option value={0}>All dates</option>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </label>
          <label>
            Target company
            <select
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            >
              <option value="">All companies</option>
              {[
                ...new Set(
                  w.interviews.map((s) => s.config.company).filter(Boolean),
                ),
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Interview type
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All types</option>
              {[...new Set(w.interviews.map((s) => s.config.category))].map(
                (c) => (
                  <option key={c}>{c}</option>
                ),
              )}
            </select>
          </label>
        </div>
      </Panel>
      {scores.length > 0 && (
        <section className="stat-grid" aria-label="Selected assessments">
          <div className="stat"><span>Assessments</span><strong>{scores.length}</strong></div>
          <div className="stat"><span>Average score</span><strong>{Math.round(scores.reduce((total, score) => total + score, 0) / scores.length)}/100</strong></div>
          <div className="stat"><span>Best score</span><strong>{Math.max(...scores)}/100</strong></div>
          <div className="stat"><span>First to latest</span><strong>{change == null ? "—" : (change > 0 ? "+" : "") + change + " pts"}</strong></div>
        </section>
      )}
      <Panel title="Assessment timeline">
        {history.length ? (
          <div className="bars">
            {history.map((s) => (
              <div key={s.id}>
                <Link to={"/app/room/" + s.id} aria-label={`View report for ${day(s.created_at)}`}>{day(s.created_at)}</Link>
                <meter min={0} max={100} value={s.report!.score!} />
                <b>{s.report!.score}</b>
              </div>
            ))}
          </div>
        ) : (
          <Empty>
            Complete an interview for this role and rubric to see a score.
          </Empty>
        )}
      </Panel>
      {history.some(session => session.report?.readiness) && <Panel title="Readiness at interview completion">
        <table>
          <thead><tr><th>Interview date</th><th>Role readiness</th><th>Coverage</th><th>Sessions assessed</th></tr></thead>
          <tbody>{history.map(session => {
            const snapshot = session.report?.readiness;
            return snapshot && <tr key={session.id}>
              <td>{day(session.updated_at)}</td><td>{snapshot.score == null ? "Keep practicing" : snapshot.score + "/100"}</td>
              <td>{snapshot.coverage}%</td><td>{snapshot.sessions}</td>
            </tr>;
          })}</tbody>
        </table>
      </Panel>}
      <Calendar w={w} />
      <SkillChart skills={skills} />
      <Panel title="Skill evidence for this role and rubric">
        {skills.length ? (
          <table>
            <thead>
              <tr>
                <th>Skill</th>
                <th>Current</th>
                <th>Previous</th>
                <th>Answers</th>
              </tr>
            </thead>
            <tbody>
              {skills.map((s) => (
                <tr key={s.skill}>
                  <td>{s.skill}</td>
                  <td>{s.score}</td>
                  <td>{s.previous ?? "—"}</td>
                  <td>{s.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No assessed skills in this selection.</Empty>
        )}
      </Panel>
    </>
  );
}

function Calendar({w}:{w:Workspace}) {
  const zone = w.preferences.timezone;
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:zone}).format(new Date());
  const date = (offset:number) => new Date(Date.parse(today)-offset*86400000).toISOString().slice(0,10);
  const counts = new Map((w.activity || []).map(d=>[d.date,d.count]));
  const start = counts.has(today) ? 0 : 1;
  let streak = 0;
  while (counts.has(date(streak+start))) streak++;
  const days = Array.from({length:84},(_,i)=>date(83-i));
  const total = (offset:number,n:number) => days.slice(84-offset-n,84-offset).reduce((sum,d)=>sum+(counts.get(d)||0),0);
  const [chosen,select] = useState(today);
  return <Panel title="Practice calendar">
    <h3>{streak} day streak · {total(0,7)} activities in the past week</h3>
    <p>Previous week {total(7,7)} · Last 30 days {total(0,30)} · Previous 30 days {total(30,30)}</p>
    <div className="practice-grid">
      {days.map(d=>{
        const n = counts.get(d)||0;
        return <button key={d} type="button" aria-pressed={chosen===d} aria-label={d+", "+n+" activities"}
          title={d+" · "+n} onClick={()=>select(d)}
          style={{background:n ? "rgba(99,102,241,"+Math.min(1,.32+n*.16)+")":"rgba(148,163,184,.17)"}} />;
      })}
    </div>
    <p aria-live="polite">{chosen} · {counts.get(chosen)||0} activities · {zone}</p>
    <small>Each completed interview, code or SQL run, and quiz attempt counts once. Darker purple indicates more activity.</small>
  </Panel>;
}

function Week({w}:{w:Workspace}) {
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:w.preferences.timezone}).format(new Date());
  const counts=new Map((w.activity||[]).map(a=>[a.date,a.count]));
  const days=Array.from({length:7},(_,i)=>{
    const day=new Date(Date.parse(today)-(6-i)*86400000);
    const date=day.toISOString().slice(0,10);
    return {date,n:counts.get(date)||0,label:day.toLocaleDateString("en",{weekday:"short",timeZone:"UTC"})};
  });
  const peak=Math.max(1,...days.map(d=>d.n));
  const active=days.filter(d=>d.n).length;
  return <Panel title="Last 7 days">
    <p>{active ? "You practiced on "+active+(active===1?" day.":" days.") : "Finish an interview, quiz or code run to get started."}</p>
    <div className="week">{days.map(d=><div key={d.date} title={d.date+" · "+d.n+" activities"}>
      <b>{d.n||"–"}</b><div><i style={{height:d.n/peak*100+"%"}}/></div>{d.label}
    </div>)}</div>
    <More to="/app/analytics">See my progress</More>
  </Panel>;
}
