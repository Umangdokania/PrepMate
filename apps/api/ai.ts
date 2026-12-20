import { randomUUID, createHash } from "node:crypto";
import type { Query, Store } from "../../packages/database/store";
import { estimateCost } from "../../packages/ai/usage";
import {
  byokProviders,
  generate,
  keyFor,
  managedProviders,
  models,
  encrypt,
  type Link,
  type Provider,
} from "../../packages/ai/gateway";
import { Problem } from "../../packages/shared/types";
import { prompts } from "../../packages/ai/prompts";
import { z } from "zod";
import { openRouterEnabled, pendingKey } from "./provider-flow";
import { throttle } from "./auth";
export const connectSchema = z.object({
  provider: z.enum([
    "OpenAI",
    "Gemini",
    "Anthropic",
    "Groq",
    "OpenRouter",
    "DeepSeek",
    "Ollama",
  ]),
  mode: z.enum(["managed", "byok", "local"]),
  model: z.string().max(180).default(""),
  key: z.string().max(4096).default(""),
  authorized: z.boolean().default(false),
  tokenLimit: z.number().int().min(2000).max(50000).default(50000),
  preferences: z
    .object({
      backup: z.string().max(180).optional(),
      evaluation: z.string().max(180).optional(),
      lesson: z.string().max(180).optional(),
      mentor: z.string().max(180).optional(),
    })
    .default({}),
  consent: z.boolean().default(false),
});
export async function configure(
  db: Store,
  user: string,
  input: z.infer<typeof connectSchema>,
  save: boolean,
) {
  const { mode, provider, model } = input;
  if (
    (mode === "local" && (provider !== "Ollama" || !process.env.OLLAMA_URL)) ||
    (mode === "managed" && !managedProviders().includes(provider)) ||
    (mode === "byok" &&
      !byokProviders().includes(provider) &&
      !(provider === "OpenRouter" && input.authorized && openRouterEnabled()))
  )
    throw new Problem(400, "This connection mode is unavailable.");
  if (input.key && mode !== "byok")
    throw new Problem(
      400,
      "A personal credential is only accepted in BYOK mode.",
    );
  await throttle(db, "connection/" + user, 15, 600);
  const key =
    mode === "byok" && input.authorized && provider === "OpenRouter"
      ? await pendingKey(db, user)
      : mode === "byok"
        ? input.key
        : mode === "managed"
          ? process.env[provider.toUpperCase() + "_API_KEY"] || ""
          : "";
  if (mode === "byok" && !key.trim())
    throw new Problem(400, "Enter a dedicated API key.");
  if (!save) return { models: await models(provider, key) };
  if (!model || !input.consent)
    throw new Problem(400, "Select a model and confirm processing consent.");

  for (const name of new Set([
    model,
    ...Object.values(input.preferences).filter((v): v is string => Boolean(v)),
  ])) {
    const probeId = randomUUID();
    await db.tx(async q => {
      await q.rows("SELECT id FROM users WHERE id=$1 FOR UPDATE",[user]);
      const budget = await rollingBudget(q,user,input.tokenLimit);
      if (budget.remaining < 1700) throw new Problem(429,"Insufficient PrepMate budget for a connection test. Check Usage.");
      await q.rows("INSERT INTO ai_dispatch(id,user_id,reserved) VALUES($1,$2,1700)",[probeId,user]);
    });
    const check = await generate(
      provider,
      name,
      key,
      'Return exactly the JSON object {"ok":true}.',
      { connection: "test" },
      true,
    ).catch(async error => {
      await db.rows("DELETE FROM ai_dispatch WHERE id=$1 AND user_id=$2",[probeId,user]);
      if (error instanceof Problem)
        throw new Problem(error.status, name + " — " + error.message + " No connection changes saved.");
      throw error;
    });
    await db.tx(async q => {
      await q.rows("INSERT INTO usage_records(id,user_id,provider,model,task,tokens,estimated_usd) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [randomUUID(),user,provider,name,"connection",check.tokens,estimateCost(provider,name,check.tokens)]);
      await q.rows("UPDATE ai_dispatch SET settled=true,reserved=$1 WHERE id=$2 AND user_id=$3",
        [check.tokens === null ? 1700 : 0,probeId,user]);
    });
    if (!z.object({ ok: z.literal(true) }).safeParse(check.data).success)
      throw new Problem(422, "Model failed the structured generation test.");

  }
  const secret = mode === "byok" ? encrypt(key, user + provider) : null;
  await db.tx(async (q) => {
    await q.rows(
      "INSERT INTO ai_connections(user_id,provider,mode,model,secret,token_limit,preferences) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id) DO UPDATE SET provider=excluded.provider,mode=excluded.mode,model=excluded.model,secret=excluded.secret,token_limit=excluded.token_limit,preferences=excluded.preferences,connected_at=now()",
      [
        user,
        provider,
        mode,
        model,
        secret,
        input.tokenLimit,
        JSON.stringify(input.preferences),
      ],
    );
    await q.rows(
      "INSERT INTO consents(user_id,provider,allowed) VALUES($1,$2,true) ON CONFLICT(user_id,provider) DO UPDATE SET allowed=true,changed_at=now()",
      [user, provider],
    );
    await q.rows("DELETE FROM provider_flows WHERE user_id=$1", [user]);
  });
  return { connected: true };
}
export async function connection(db: Store, user: string) {
  const [link] = await db.rows<Link>(
    "SELECT a.provider,a.mode,a.model,a.secret,a.token_limit,a.preferences FROM ai_connections a JOIN consents c ON c.user_id=a.user_id AND c.provider=a.provider AND c.allowed WHERE a.user_id=$1",
    [user],
  );
  if (!link)
    throw new Problem(
      409,
      "Connect a model and allow AI processing in Settings.",
    );
  return link;
}
// Pending holds outlive the longest provider timeout but cannot block a day after a crash.
export async function rollingBudget(q: Query, user: string, limit: number) {
  const [row] = await q.rows<{reported:string; estimated:string; pending:string}>(
    `SELECT (SELECT coalesce(sum(tokens),0) FROM usage_records
        WHERE user_id=$1 AND created_at>now()-interval '24 hours') AS reported,
      coalesce(sum(reserved) FILTER (WHERE settled),0) AS estimated,
      coalesce(sum(reserved) FILTER (WHERE NOT settled AND created_at>now()-interval '5 minutes'),0) AS pending
    FROM ai_dispatch WHERE user_id=$1 AND created_at>now()-interval '24 hours'`,
    [user],
  );
  const reported = Number(row.reported), estimated = Number(row.estimated), pending = Number(row.pending);
  return {reported,estimated,pending,limit,remaining:Math.max(0,limit-reported-estimated-pending)};
}
export async function infer<T>(
  db: Store,
  user: string,
  task: keyof typeof prompts,
  input: unknown,
  schema: z.ZodType<T>,
  expected?: { provider?: string; model?: string },
  requestKey?: string,
) {
  const link = await connection(db, user);
  if (
    expected &&
    (expected.provider !== link.provider || expected.model !== link.model)
  )
    throw new Problem(
      409,
      "Reconnect the original interview model to resume this session.",
    );
  const selectedModel = link.preferences?.[task] || link.model;
  // A durable dispatch record prevents reissuing a possibly billed call after a lost response.
  const id = requestKey
    ? createHash("sha256")
        .update(
          [user, task, link.provider, selectedModel, requestKey].join("|"),
        )
        .digest("hex")
    : randomUUID();
  const [old] = await db.rows<{ result: unknown }>(
    "SELECT result FROM ai_dispatch WHERE id=$1 AND user_id=$2",
    [id, user],
  );
  if (old) {
    if (old.result) return schema.parse(old.result);
    throw new Problem(
      409,
      "A previous AI request is pending or interrupted. Review the session before retrying with a new request.",
    );
  }
  await db.tx(async (q) => {
    // Serialize budget reservations across replicas without holding the lock during inference.
    await q.rows("SELECT id FROM users WHERE id=$1 FOR UPDATE", [user]);
    const [cap] = await q.rows<{ value: number }>(
      "SELECT value FROM app_settings WHERE name='daily_ai_calls'",
    );
    const dailyCalls = cap?.value ?? Number(process.env.AI_DAILY_CALLS || 40);
    try {
      await throttle(q, "ai/day/" + user, dailyCalls, 86400);
    } catch (error) {
      if (error instanceof Problem && error.status === 429)
        throw new Problem(429, "PrepMate reached its 24-hour limit of " + dailyCalls + " AI requests for this account. This limit counts requests separately from tokens.");
      throw error;
    }
    const reserved =
      Buffer.byteLength(JSON.stringify(input)) +
      Buffer.byteLength(prompts[task]) +
      1700;
    const budget = await rollingBudget(q,user,link.token_limit || 50000);
    if (reserved > budget.remaining)
      throw new Problem(429,
        `PrepMate needs room for ${reserved} tokens. ${budget.remaining} of ${budget.limit} remain in the rolling 24-hour budget. ${budget.pending} are temporarily reserved. Check Usage in Settings.`);

    if (
      !(
        await q.rows(
          "INSERT INTO ai_dispatch(id,user_id,reserved,scope) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",
          [id, user, reserved, requestKey?.slice(0, 36) || null],
        )
      ).length
    )
      throw new Problem(409, "AI request already in progress.");
  });
  // Release failed requests without erasing metered usage or retry protection.
  async function releaseFailedTurn() {
    const retryable = requestKey && (task === "evaluation" || task === "interview");
    await db.rows(`UPDATE ai_dispatch SET id=$1, reserved=CASE WHEN settled THEN reserved ELSE 0 END
      WHERE id=$2 AND user_id=$3 AND result IS NULL`, [retryable ? randomUUID() : id,id,user]);
  }
  const completion = await generate(
    link.provider,
    selectedModel,
    keyFor(link, user),
    prompts[task],
    input, false, task === "interview" || task === "evaluation",link.preferences?.backup,
  ).catch(async error => {
    await releaseFailedTurn();
    throw error;
  });
  const result = schema.safeParse(completion.data);
  await db.tx(async (q) => {
    await q.rows(
      "INSERT INTO usage_records(id,user_id,provider,model,task,tokens,estimated_usd) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        randomUUID(),
        user,
        link.provider,
        completion.model,
        task,
        completion.tokens,
        estimateCost(link.provider, completion.model, completion.tokens),
      ],
    );
    await q.rows(
      "UPDATE ai_dispatch SET settled=true,reserved=CASE WHEN $3::boolean THEN reserved ELSE 0 END WHERE id=$1 AND user_id=$2",
      [id,user,completion.tokens === null],
    );
    if (result.success)
      await q.rows(
        "UPDATE ai_dispatch SET result=$1 WHERE id=$2 AND user_id=$3",
        [JSON.stringify(result.data), id, user],
      );
  });
  if (!result.success) {
    await releaseFailedTurn();
    throw new Problem(502, "Model output did not match the assessment format.");
  }
  return result.data;
}
export function managedDefault() {
  const provider = process.env.DEFAULT_AI_PROVIDER as Provider | undefined,
    model = process.env.DEFAULT_AI_MODEL;
  return provider && model && managedProviders().includes(provider)
    ? { provider, model }
    : null;
}
export const publicProviders = () => ({
  managedDefault: managedDefault(),
  openRouterAuth: openRouterEnabled(),
  managed: managedProviders() as Provider[],
  local: Boolean(process.env.OLLAMA_URL),
  byok: byokProviders(),
});
