export type Mastery = {
  skill: string;
  score: number;
  count: number;
  last: string;
};
export type Plan = {
  kind: "baseline" | "weakness" | "strength" | "untested" | "retention";
  target: string | null;
  difficulty: string;
};
const cycle = [
  "weakness",
  "untested",
  "weakness",
  "strength",
  "retention",
  "weakness",
  "untested",
  "strength",
  "weakness",
  "retention",
] as const;
export function planTurn(
  history: Mastery[],
  requirements: string[],
  focus: string | undefined,
  index: number,
  lastScore: number | undefined,
  now = Date.now(),
): Plan {
  const difficulty =
    lastScore === undefined
      ? "baseline"
      : lastScore < 45
        ? "simplify and clarify"
        : lastScore >= 80
          ? "ask for transfer or a trade-off"
          : "ask for a concrete example";
  if (focus && index === 0)
    return { kind: "weakness", target: focus, difficulty };
  const norm = (s: string) => s.trim().toLowerCase(),
    seen = new Set(history.map((h) => norm(h.skill)));
  const untested = requirements.filter((r) => r.trim() && !seen.has(norm(r)));
  if (!history.length)
    return {
      kind: "baseline",
      target: untested[index % Math.max(1, untested.length)] || null,
      difficulty,
    };
  const weak = history
    .filter((h) => h.score < 65)
    .sort((a, b) => a.score - b.score);
  const strong = history
    .filter((h) => h.score >= 75)
    .sort((a, b) => b.score - a.score);
  const due = history
    .filter(
      (h) =>
        now - new Date(h.last).getTime() >= (h.score < 60 ? 3 : 14) * 86400000,
    )
    .sort((a, b) => new Date(a.last).getTime() - new Date(b.last).getTime());
  const bucket = {
    weakness: weak.map((h) => h.skill),
    strength: strong.map((h) => h.skill),
    untested,
    retention: due.map((h) => h.skill),
  };
  const preferred = cycle[index % cycle.length];
  for (const kind of [
    preferred,
    "weakness",
    "untested",
    "retention",
    "strength",
  ] as const) {
    const options = bucket[kind];
    if (options.length)
      return { kind, target: options[index % options.length], difficulty };
  }
  return { kind: "baseline", target: null, difficulty };
}
