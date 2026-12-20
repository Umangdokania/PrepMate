import { z } from "zod";
import { Problem } from "../../packages/shared/types";
import type { Store } from "../../packages/database/store";
import { infer } from "./ai";
const text = z.string().trim().max(400),
  items = z.array(text.min(1)).max(24);
export const documentAnalysis = z.object({
  title: text,
  company: text,
  education: items,
  experience: items,
  projects: items,
  skills: items,
  preferredSkills: items,
  responsibilities: items,
  certifications: items,
  achievements: items,
  communication: items,
  competencies: items,
});
export type DocumentAnalysis = z.infer<typeof documentAnalysis>;
export async function analyze(db: Store, user: string, id: string) {
  const [document] = await db.rows<{ kind: string; body: string }>(
    "SELECT kind,body FROM documents WHERE user_id=$1 AND id=$2 AND approved",
    [user, id],
  );
  if (!document) throw new Problem(404, "Approved document not found.");
  return infer(
    db,
    user,
    "document",
    { kind: document.kind, text: document.body.slice(0, 18000) },
    documentAnalysis,
  );
}
