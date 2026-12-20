import type { Store } from "../../packages/database/store";
import { identity } from "./auth";
import { Problem } from "../../packages/shared/types";

// Send invalidations only. The normal authenticated read applies assessment redaction.
export async function liveRoom(db: Store, request: Request, user: string, id: string) {
  async function version() {
    const [row] = await db.rows<{stamp:string}>(
      `SELECT updated_at::text || ':' || state || ':' ||
       (SELECT count(*) FROM submissions WHERE interview_id=$1 AND user_id=$2)::text AS stamp
       FROM interviews WHERE id=$1 AND user_id=$2`, [id,user]);
    return row?.stamp;
  }
  let previous = await version();
  if (!previous) throw new Problem(404,"Interview not found.");
  let timer: ReturnType<typeof setTimeout>;
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (data:string) => controller.enqueue(new TextEncoder().encode(data+"\n\n"));
      send("retry: 2500\ndata: sync");
      let ticks = 0;
      async function watch() {
        try {
          if (++ticks % 8 === 0 && (await identity(db,request)).id !== user) throw Error();
          const stamp = await version();
          if (closed) return;
          if (!stamp) {
            send("data: removed");
            controller.close();
            return;
          }
          if (stamp !== previous) send("data: sync");
          else if (ticks % 8 === 0) send(": heartbeat");
          previous = stamp;
          timer = setTimeout(watch,1500);
        } catch {
          if (!closed) controller.close();
        }
      }
      timer = setTimeout(watch,1500);
    },
    cancel() { closed = true; clearTimeout(timer); }
  });
  return new Response(stream,{headers:{
    "Content-Type":"text/event-stream",
    "Cache-Control":"no-store, no-transform",
    "X-Accel-Buffering":"no"
  }});
}
