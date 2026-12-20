import type {
  Config,
  Evaluation,
  LessonContent,
  Question,
  Report,
  Turn,
} from "../shared/types";
type Item = [string, string, string, string, string];
type Topic = {
  skill: string;
  match: RegExp;
  lesson: LessonContent;
  items: Item[];
};
function topic(
  skill: string,
  match: RegExp,
  explanation: string,
  example: string,
  items: Item[],
  quiz: Item,
): Topic {
  return {
    skill,
    match,
    items,
    lesson: {
      explanation,
      example,
      exercise: quiz[0],
      choices: quiz.slice(1, 4),
      correct: 0,
      feedback: quiz[4],
    },
  };
}
export const topics = [
  topic(
    "SQL joins",
    /sql|data|database|analyst|backend/i,
    "Choose the table whose rows must survive first. A left join retains every row on that side. A filter on the right side in WHERE can remove the unmatched rows.",
    "To count orders per customer including zero, start with customers, left join orders and count orders.id.",
    [
      [
        "A dashboard must include customers with zero orders. Which query shape fits?",
        "Customers LEFT JOIN orders",
        "Customers INNER JOIN orders",
        "Orders CROSS JOIN customers",
        "A left join preserves unmatched customers.",
      ],
      [
        "You need every department, even those without employees. How should you count employees?",
        "LEFT JOIN and COUNT(employee.id)",
        "INNER JOIN and COUNT(*)",
        "LEFT JOIN and COUNT(*)",
        "COUNT of a nullable employee key skips the unmatched row.",
      ],
      [
        "A right-table status filter removes customers with no matching orders. Where should that filter go?",
        "In the ON clause of the left join",
        "In the final WHERE clause",
        "In an ORDER BY expression",
        "The ON condition restricts matches while preserving the left row.",
      ],
    ],
    [
      "Which count returns zero for a customer without orders after a left join?",
      "COUNT(orders.id)",
      "COUNT(*)",
      "COUNT(customers.id)",
      "Only the order key is null for the unmatched row.",
    ],
  ),
  topic(
    "Problem decomposition",
    /engineer|develop|coding|technical|program|system/i,
    "Start by naming the input, output and constraints. Use a small example to expose an edge case before choosing a data structure.",
    "For a first-duplicate problem, scan once and store seen values in a set. The scan stops as soon as a value reappears.",
    [
      [
        "You need the first repeated ID in a stream. Which approach preserves encounter order?",
        "Scan with a set of seen IDs",
        "Sort all IDs first",
        "Only count the final ID",
        "A seen set detects the first repeat during the original scan.",
      ],
      [
        "Which input best tests a first-duplicate function alongside a normal case?",
        "A sequence with no duplicate",
        "The same normal case twice",
        "Only a very long repeating input",
        "The no-duplicate case checks the contract when no match exists.",
      ],
      [
        "You propose a set-based scan. What trade-off should you explain?",
        "Linear auxiliary space for distinct IDs",
        "Guaranteed constant memory",
        "The need for sorted input",
        "The set grows with the number of distinct items.",
      ],
    ],
    [
      "What should you clarify before optimizing a new algorithm?",
      "Input constraints and output contract",
      "The variable names only",
      "The interviewer’s preferred IDE",
      "Constraints determine which complexity and edge cases matter.",
    ],
  ),
  topic(
    "Experimental reasoning",
    /business|market|product|sales|finance|analyst|operations/i,
    "A metric change can have several causes. Define a comparison group, check the measurement and account for differences in exposure.",
    "A signup increase after a campaign might reflect seasonal traffic. Compare randomly assigned eligible visitors over the same period.",
    [
      [
        "Signups rose after a redesign. What would best support a causal claim?",
        "A randomized concurrent comparison",
        "A single screenshot of the new design",
        "Total signups without traffic counts",
        "Random assignment helps separate the design from other changes.",
      ],
      [
        "Revenue rose while the conversion rate fell. What should you inspect first?",
        "Traffic volume, order value and segment mix",
        "Only the last purchase",
        "Only page colors",
        "The overall revenue can rise when volume or order size increases.",
      ],
      [
        "Two campaigns have different traffic sources. How can you make the comparison fairer?",
        "Compare like segments and normalize exposure",
        "Select the largest total",
        "Discard the denominator",
        "Segment mix and exposure can change the observed conversion rate.",
      ],
    ],
    [
      "Which metric can compare differently sized acquisition cohorts?",
      "Conversions per eligible visitor",
      "Raw conversions only",
      "Number of campaign images",
      "A denominator accounts for the exposure size.",
    ],
  ),
  topic(
    "Behavioral communication",
    /./,
    "Use STAR to describe a real event. State the situation and task briefly, explain your own action, and finish with an observable result.",
    "For a missed deadline, describe the dependency you identified, the plan you negotiated, and what changed in delivery.",
    [
      [
        "An interviewer asks about a team conflict. Which detail gives the clearest evidence of your contribution?",
        "The specific action you took and its outcome",
        "A general definition of conflict",
        "How talented the team was",
        "Concrete actions and results make the example assessable.",
      ],
      [
        "Your project story has context and a result. What links them most clearly?",
        "Your decision, action and rationale",
        "A longer list of team members",
        "Another unrelated achievement",
        "Explaining the action connects your contribution to the outcome.",
      ],
      [
        "You lack a numerical outcome for a teamwork example. What should you do?",
        "Describe a specific observable change",
        "Invent an approximate percentage",
        "Omit the result entirely",
        "An honest observable change provides evidence without a fabricated metric.",
      ],
    ],
    [
      "Which closing line offers the strongest STAR result?",
      "The team used the checklist in its next three releases",
      "I generally work very hard",
      "We used several tools",
      "Repeated adoption is an observable outcome.",
    ],
  ),
];
export function selectQuestion(
  cfg: Config,
  seen: string[],
  weak: string[],
  turnIndex: number,
): Question | null {
  const relevant = topics.filter(
    (t) =>
      t.match.test([cfg.role, cfg.category, cfg.focus].join(" ")) ||
      t.skill === cfg.focus,
  );
  const ranked = relevant.sort(
    (a, b) =>
      Number(b.skill === cfg.focus) - Number(a.skill === cfg.focus) ||
      Number(weak.includes(b.skill)) - Number(weak.includes(a.skill)),
  );
  const pool = ranked
    .flatMap((_, variation) => ranked.map((t) => ({ t, variation })))
    .filter((x) => x.variation < 3);
  for (const t of ranked)
    for (let i = 0; i < t.items.length; i++)
      if (!pool.some((x) => x.t === t && x.variation === i))
        pool.push({ t, variation: i });
  const unseen = pool.filter(
    ({ t, variation }) => !seen.includes(t.skill + "/" + variation),
  );
  const entry =
    (turnIndex === 0
      ? unseen.find(({ t }) => t.skill === cfg.focus)
      : undefined) || unseen[0];
  if (!entry) return null;
  const { t, variation } = entry,
    item = t.items[variation],
    options = item.slice(1, 4);
  const shift = (turnIndex + variation + 1) % 3;
  return {
    id: t.skill + "/" + variation,
    skill: t.skill,
    text: item[0],
    options: [...options.slice(shift), ...options.slice(0, shift)],
  };
}
export function gradeWorkshop(q: Question, answer: string): Evaluation {
  const topic = topics.find((t) => t.skill === q.skill)!;
  const item = topic.items[Number(q.id.split("/").at(-1))];
  const correct = answer === item[1];
  return {
    score: correct ? 100 : 0,
    quote: answer,
    rationale: item[4],
    missing: correct ? "" : topic.lesson.explanation,
    example: item[1],
  };
}
export function reportFrom(turns: Turn[], rubric: string): Report {
  const groups = new Map<string, number[]>();
  for (const t of turns) {
    if (t.evaluation) {
      const list = groups.get(t.question.skill) || [];
      list.push(t.evaluation.score);
      groups.set(t.question.skill, list);
    }
  }
  const scores = turns.flatMap((t) =>
    t.evaluation ? [t.evaluation.score] : [],
  );
  const mean = (v: number[]) =>
    Math.round(v.reduce((a, b) => a + b, 0) / v.length);
  return {
    attempted: scores.length,
    skipped: turns.filter((t) => t.skipped).length,
    score: scores.length ? mean(scores) : null,
    rubric,
    skills: [...groups].map(([skill, v]) => ({
      skill,
      score: mean(v),
      count: v.length,
    })),
  };
}
export function revisionDays(score: number) {
  return score < 40
    ? 1
    : score < 60
      ? 3
      : score < 75
        ? 7
        : score < 90
          ? 14
          : 30;
}
