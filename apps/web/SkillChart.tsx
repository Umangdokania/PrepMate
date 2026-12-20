import { useState } from "react";
import type { Skill } from "../../packages/shared/types";
import { Panel } from "./ui";
export function SkillChart({ skills }: { skills: Skill[] }) {
  const [selected, set] = useState(0),
    points = skills.slice(0, 8);
  if (points.length < 3) return null;
  const center = 120,
    radius = 85;
  const position = (i: number, value: number) => {
    const angle = (i * 2 * Math.PI) / points.length - Math.PI / 2;
    return [
      center + ((radius * value) / 100) * Math.cos(angle),
      center + ((radius * value) / 100) * Math.sin(angle),
    ];
  };
  const polygon = (values: number[]) =>
    values.map((v, i) => position(i, v).join(",")).join(" ");
  const active = points[Math.min(selected, points.length - 1)];
  return (
    <Panel title="Skill radar">
      <div className="radar">
        <svg
          viewBox="0 0 240 240"
          role="img"
          aria-label="Current scores across assessed skills"
        >
          {[25, 50, 75, 100].map((level) => (
            <polygon
              key={level}
              points={polygon(points.map(() => level))}
              fill="none"
              stroke="var(--edge)"
            />
          ))}
          {points.map((s, i) => {
            const [x, y] = position(i, 100);
            return (
              <line
                key={s.skill}
                x1={center}
                y1={center}
                x2={x}
                y2={y}
                stroke="var(--line)"
              />
            );
          })}
          <polygon
            points={polygon(points.map((s) => s.score))}
            fill="var(--mint)"
            fillOpacity=".18"
            stroke="var(--mint)"
            strokeWidth="2"
          />
          {points.map((s, i) => {
            const [x, y] = position(i, s.score);
            return (
              <circle
                key={s.skill}
                cx={x}
                cy={y}
                r={i === selected ? 6 : 3}
                fill="var(--mint)"
              />
            );
          })}
        </svg>
        <div className="answers">
          {points.map((s, i) => (
            <button
              key={s.skill}
              className={i === selected ? "selected" : ""}
              onClick={() => set(i)}
            >
              {s.skill} <b>{s.score}</b>
            </button>
          ))}
        </div>
      </div>
      <p>
        {active.skill} · {active.count} assessed answers.{" "}
        {active.previous === null
          ? "First assessment."
          : "Previous score " + active.previous + "/100."}
      </p>
    </Panel>
  );
}
