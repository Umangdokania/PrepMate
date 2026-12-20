import type { Query } from "../../packages/database/store";
import { readiness, type Signal } from "../../packages/evaluation/readiness";

export async function roleReadiness(db: Query, user: string, role: string) {
  const signals = await db.rows<Signal>(
    "SELECT i.config->>'category' AS category,e.score,e.interview_id AS session,e.created_at AS date FROM evidence e JOIN interviews i ON e.interview_id=i.id WHERE e.user_id=$1 AND e.role=$2 AND e.rubric='applied-answer-v1' ORDER BY e.created_at DESC LIMIT 100",
    [user, role],
  );
  const executions = await db.rows<Signal>(
    "SELECT DISTINCT ON (s.interview_id) 'Coding execution' AS category,(s.result->>'score')::int AS score,s.interview_id AS session,s.created_at AS date FROM submissions s JOIN interviews i ON i.id=s.interview_id WHERE s.user_id=$1 AND s.kind='code' AND s.result ? 'score' AND i.config->>'role'=$2 AND i.state='reported' ORDER BY s.interview_id,s.created_at DESC",
    [user, role],
  );
  signals.push(...executions);
  return readiness(role, signals);
}
