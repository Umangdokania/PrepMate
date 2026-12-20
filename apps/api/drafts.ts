import {z} from "zod";
import type {Store} from "../../packages/database/store";
import {Problem} from "../../packages/shared/types";
import {challenges} from "../../packages/shared/challenges";

export async function draft(db:Store,user:string,slot:string,method:string,body:unknown) {
  const [scope,kind,key,language,...extra] = slot.split(".");
  if (extra.length || (kind!=="sql" && kind!=="code") ||
      !challenges[kind].some(([k])=>k===key) ||
      !/^\d{1,5}$/.test(language) || (kind==="sql" && language!=="0"))
    throw new Problem(400,"Invalid editor slot.");
  const room = scope==="practice" ? null : z.uuid().parse(scope);
  return db.tx(async q=>{
    if (room && !(await q.rows("SELECT id FROM interviews WHERE user_id=$1 AND id=$2 FOR UPDATE",[user,room])).length)
      throw new Problem(404,"Interview not found.");
    const params = [user,slot];
    if (method==="GET") {
      const [saved] = await q.rows("SELECT source,revision,updated_at FROM editor_drafts WHERE user_id=$1 AND slot=$2",params);
      return saved || null;
    }
    const revision = z.object({revision:z.uuid().nullable()}).parse(body).revision;
    if (method==="DELETE") {
      const deleted = await q.rows("DELETE FROM editor_drafts WHERE user_id=$1 AND slot=$2 AND revision=$3 RETURNING slot",[...params,revision]);
      if (!deleted.length) throw new Problem(409,"Draft changed. Refresh before deleting.");
      return null;
    }
    if (method!=="PUT") throw new Problem(405,"Unsupported operation.");
    const {source} = z.object({source:z.string().max(kind==="sql"?12000:32000)}).parse(body);
    const [saved] = revision ?
      await q.rows("UPDATE editor_drafts SET source=$3,updated_at=now(),revision=gen_random_uuid() WHERE user_id=$1 AND slot=$2 AND revision=$4 RETURNING revision,updated_at",[...params,source,revision]) :
      await q.rows("INSERT INTO editor_drafts(user_id,slot,source,interview_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING revision,updated_at",[...params,source,room]);
    if (!saved) throw new Problem(409,"Draft changed on another device. Refresh to review it.");
    return saved;
  });
}
