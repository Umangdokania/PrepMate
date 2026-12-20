export type Signal = {
  category: string;
  score: number;
  session: string;
  date: string;
};
const technical = {
  technical: 30,
  coding: 25,
  communication: 15,
  application: 15,
  retention: 10,
  behavioral: 5,
};
const business = {
  technical: 20,
  communication: 25,
  application: 30,
  retention: 10,
  behavioral: 15,
};
const categoryMap: Record<string, string> = {
  Technical: "technical",
  SQL: "technical",
  Aptitude: "technical",
  Coding: "technical",
  "Coding execution": "coding",
  Communication: "communication",
  HR: "behavioral",
  Behavioral: "behavioral",
  Managerial: "behavioral",
  Project: "application",
  "System design": "application",
  Resume: "application",
};
export function readiness(role: string, signals: Signal[]) {
  const weights: Record<string, number> =
    /engineer|software|develop|programmer/i.test(role) ? technical : business;
  const groups = new Map<string, number[]>(),
    sessions = new Set<string>();
  for (const s of signals) {
    const group = categoryMap[s.category];
    if (weights[group] && Number.isFinite(s.score)) {
      const list = groups.get(group) || [];
      list.push(s.score);
      groups.set(group, list);
      sessions.add(s.session);
    }
  }
  let weight = 0,
    total = 0,
    count = 0;
  for (const [name, scores] of groups) {
    weight += weights[name];
    total +=
      (weights[name] * scores.reduce((v, n) => v + n, 0)) / scores.length;
    count += scores.length;
  }
  const enough = sessions.size >= 2 && count >= 3 && groups.size >= 2;
  return {
    score: enough ? Math.round(total / weight) : null,
    coverage: weight,
    count,
    sessions: sessions.size,
    assessed: [...groups.keys()],
    missing: Object.keys(weights).filter((k) => !groups.has(k)),
    confidence:
      enough && sessions.size >= 5 && weight >= 75 ? "Moderate" : "Limited",
    weights,
  };
}
