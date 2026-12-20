import { randomBytes, createHash } from "node:crypto";
import type { Store } from "../../packages/database/store";
import { encrypt, decrypt, models } from "../../packages/ai/gateway";
import { vaultReady } from "../../packages/ai/vault";
import { Problem } from "../../packages/shared/types";
import { throttle } from "./auth";
export function openRouterEnabled() {
  return vaultReady() && process.env.OPENROUTER_AUTHORIZATION === "true";
}
export async function authorize(db: Store, user: string, origin: string) {
  if (!openRouterEnabled())
    throw new Problem(503, "OpenRouter authorization is unavailable.");
  await throttle(db, "authorize/" + user, 10, 600);
  const verifier = randomBytes(32).toString("base64url");
  await db.rows(
    "INSERT INTO provider_flows(user_id,verifier,expires) VALUES($1,$2,now()+interval '10 minutes') ON CONFLICT(user_id) DO UPDATE SET verifier=excluded.verifier,secret=NULL,expires=excluded.expires",
    [user, verifier],
  );
  const url = new URL("https://openrouter.ai/auth");
  url.searchParams.set("callback_url", origin + "/app/settings");
  url.searchParams.set(
    "code_challenge",
    createHash("sha256").update(verifier).digest("base64url"),
  );
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("key_label", "PrepMate");
  return { url: url.href };
}
export async function exchange(db: Store, user: string, code: string) {
  if (!openRouterEnabled())
    throw new Problem(503, "OpenRouter authorization is unavailable.");
  const [flow] = await db.rows<{ verifier: string }>(
    "DELETE FROM provider_flows WHERE user_id=$1 AND expires>now() AND verifier IS NOT NULL RETURNING verifier",
    [user],
  );
  if (!flow)
    throw new Problem(409, "Authorization expired. Reconnect OpenRouter.");
  const response = await fetch("https://openrouter.ai/api/v1/auth/keys", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code,
      code_verifier: flow.verifier,
      code_challenge_method: "S256",
    }),
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  }).catch(() => {
    throw new Problem(503, "OpenRouter authorization could not be reached.");
  });
  if (!response.ok)
    throw new Problem(422, "OpenRouter rejected the authorization code.");
  const data = (await response.json()) as { key?: string };
  if (!data.key) throw new Problem(502, "Provider did not issue a credential.");
  const secret = encrypt(data.key, user + "OpenRouter");
  await db.rows(
    "INSERT INTO provider_flows(user_id,secret,expires) VALUES($1,$2,now()+interval '10 minutes') ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,verifier=NULL,expires=excluded.expires",
    [user, secret],
  );
  return { models: await models("OpenRouter", data.key) };
}
export async function pendingKey(db: Store, user: string) {
  if (!openRouterEnabled())
    throw new Problem(503, "Authorized credential unavailable.");
  const [row] = await db.rows<{ secret: string }>(
    "SELECT secret FROM provider_flows WHERE user_id=$1 AND secret IS NOT NULL AND expires>now()",
    [user],
  );
  if (!row) throw new Problem(409, "Reconnect OpenRouter to continue.");
  return decrypt(row.secret, user + "OpenRouter");
}
