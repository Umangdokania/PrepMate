import type { Store } from "../../packages/database/store";
import { openLesson } from "./interviews";

export async function processLessonJob(db: Store) {
  const job = await db.tx(async (q) => {
    await q.rows(
      "UPDATE lessons SET generation_state='attention',lease_until=NULL WHERE generation_state='running' AND lease_until<now()",
    );
    const [row] = await q.rows<{ id: string; user_id: string }>(
      `SELECT id,user_id FROM lessons WHERE generation_state='queued' ORDER BY due_on,id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    if (row)
      await q.rows(
        "UPDATE lessons SET generation_state='running',lease_until=now()+interval '90 seconds' WHERE id=$1",
        [row.id],
      );
    return row;
  });
  if (!job) return false;
  try {
    await openLesson(db, job.user_id, job.id, { background: true });
  } catch {
    // An ambiguous provider response may have incurred usage. Require a candidate decision before issuing another call.
    await db.rows(
      "UPDATE lessons SET generation_state='attention',lease_until=NULL WHERE id=$1 AND user_id=$2 AND generation_state='running'",
      [job.id, job.user_id],
    );
  }
  return true;
}

export function startLessonWorker(db: Store) {
  let running: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (!running)
      running = processLessonJob(db)
        .catch(() => console.error("Lesson queue check failed"))
        .finally(() => {
          running = undefined;
        });
  }, 5000);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
