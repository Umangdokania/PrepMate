import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { credentialKey, vaultReady } from "./vault";
import { z } from "zod";
import { Problem } from "../shared/types";
const services = {
  OpenAI: "https://api.openai.com/v1",
  Groq: "https://api.groq.com/openai/v1",
  OpenRouter: "https://openrouter.ai/api/v1",
  DeepSeek: "https://api.deepseek.com",
  Gemini: "https://generativelanguage.googleapis.com/v1beta",
  Anthropic: "https://api.anthropic.com/v1",
  Ollama: "",
};
export type Provider = keyof typeof services;
export const providerNames = Object.keys(services) as Provider[];
export function byokProviders() {
  return (process.env.BYOK_APPROVED_PROVIDERS || "")
    .split(",")
    .filter(
      (p) =>
        providerNames.includes(p as Provider) && p !== "Ollama" && vaultReady(),
    );
}
export function managedProviders() {
  return providerNames.filter(
    (p) => p !== "Ollama" && process.env[p.toUpperCase() + "_API_KEY"],
  );
}
export type Link = {
  provider: Provider;
  model: string;
  mode: "managed" | "byok" | "local";
  token_limit?: number;
  preferences?: Record<string, string>;
  secret?: string | null;
};
function encryptionKey() {
  const key = credentialKey();
  if (key.length !== 32)
    throw new Problem(503, "Credential encryption has not been configured.");
  return key;
}
export function encrypt(value: string, owner: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  c.setAAD(Buffer.from(owner));
  const data = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}
export function decrypt(value: string, owner: string) {
  const [iv, tag, data] = value.split(".").map((s) => Buffer.from(s, "base64"));
  const c = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  c.setAAD(Buffer.from(owner));
  c.setAuthTag(tag);
  return Buffer.concat([c.update(data), c.final()]).toString("utf8");
}
export function keyFor(link: Link, owner: string) {
  return link.mode === "local"
    ? ""
    : link.mode === "byok"
      ? decrypt(link.secret || "", owner + link.provider)
      : process.env[link.provider.toUpperCase() + "_API_KEY"] || "";
}
type Json = Record<string, unknown>;
function obj(v: unknown): Json {
  return v && typeof v === "object" ? (v as Json) : {};
}
function items(v: unknown) {
  return Array.isArray(v) ? v.map(obj) : [];
}
async function call(
  provider: Provider,
  path: string,
  key: string,
  body?: unknown,
  probe = false,
  generationTimeout = 65000,
  turn?: {backup?:string; used:string},
) {
  let base = services[provider];
  if (provider === "Ollama") {
    if (!process.env.OLLAMA_URL)
      throw new Problem(503, "Self-hosted AI is unavailable.");
    const url = new URL(process.env.OLLAMA_URL);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Problem(503, "Invalid operator endpoint.");
    base = url.origin;
  }
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (provider === "Anthropic") {
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
  } else if (provider === "Gemini") headers["x-goog-api-key"] = key;
  else if (key) headers.Authorization = "Bearer " + key;
  // Connection checks use the same generation endpoint as interview turns.
  const timeoutMs = !body ? 12000 : provider === "Gemini" ? generationTimeout : 35000;
  const expires=Date.now()+timeoutMs;
  const deadline = AbortSignal.timeout(timeoutMs);
  const timeoutError = () => new Problem(503,
    provider + " did not respond within " + timeoutMs / 1000 + " seconds. Check connectivity or try again later.");
  async function request(): Promise<Response> {
  try {
    return await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: deadline,
    });
  } catch {
    if (deadline.aborted) throw timeoutError();
    throw new Problem(503, provider + " could not be reached. Check your network.");
  }
  }
  let res = await request();
  // Retry explicit service rejections only. A dropped connection could already be billed.
  const attempts = turn ? 2 : !body || probe ? 1 : 0;
  let retried=0, removedThinking=false;
  while (true) {
    if (provider==="Gemini" && res.status===400 && obj(obj(body).generationConfig).thinkingConfig) {
      const detail=obj(obj(await res.clone().json().catch(()=>null)).error);
      if (/thinking/i.test(String(detail.message))) {
        delete obj(obj(body).generationConfig).thinkingConfig;
        removedThinking=true;
        res=await request();
        continue;
      }
    }
    if (retried>=attempts || ![502,503,504].includes(res.status)) break;
    const hint=res.headers.get("retry-after");
    const wait=hint===null ? 400*4**retried+Math.floor(Math.random()*250)
      : /^\d+$/.test(hint) ? Number(hint)*1000 : Math.max(0,Date.parse(hint)-Date.now());
    if(!Number.isFinite(wait) || wait>8000 || Date.now()+wait+1000>=expires) break;
    await res.body?.cancel().catch(()=>{});
    await new Promise(resolve=>setTimeout(resolve,Math.max(150,wait)));
    retried++;
    if(turn?.backup && retried===2 && turn.backup!==turn.used){
      turn.used=turn.backup;
      path="/models/"+encodeURIComponent(turn.used)+":generateContent";
      const config=obj(obj(body).generationConfig);
      if(!removedThinking && lowThinking(turn.used)) config.thinkingConfig={thinkingLevel:"low"};
      else delete config.thinkingConfig;
    }
    res=await request();
  }
  if (res.status === 429 && provider === "Gemini") {
    const error = obj(obj(await res.json().catch(() => null)).error);
    const details = items(error.details);
    const quotas = details.flatMap(d => items(d.violations)).map(v => String(v.quotaId)).join(" ");
    const delay = String(res.headers.get("retry-after") || details.find(d => d.retryDelay)?.retryDelay || "");
    const seconds = /^\d{1,6}(?:\.\d+)?s?$/.test(delay) ? Math.ceil(parseFloat(delay)) : 0;
    const period = /perday/i.test(quotas) ? "daily quota" : /perminute/i.test(quotas) ? "per-minute limit" : "usage limit";
    throw new Problem(429, "Gemini reached a " + period + " (HTTP 429). " +
      (seconds ? "Retry in " + seconds + " seconds. " : "") +
      "Check the model quota in Google AI Studio. Managed accounts share the same Gemini project.");
  }
  if (turn && res.status >= 500) {
    const hint=res.headers.get("retry-after");
    const delay=hint && /^\d{1,6}$/.test(hint) ? " Wait "+hint+" seconds before retrying." : " Try again shortly.";
    throw new Problem(503,"Gemini is busy (HTTP "+res.status+")."+delay+" You can choose a backup in Settings.");
  }
  if (res.status >= 500)
    throw new Problem(503, provider + " is temporarily unavailable (HTTP " + res.status + "). Retry later or select another model.");

  if (!res.ok && provider === "Gemini" && res.status === 400) {
    const error = obj(obj(await res.json().catch(()=>null)).error);
    if (items(error.details).some(d=>d.reason==="API_KEY_INVALID"))
      throw new Problem(422,"Gemini rejected the API key. Check the configured key and restart the server.");
    throw new Problem(422,"Gemini rejected the request (400). Retrieve models and select a text Flash model for all tasks.");
  }
  if (!res.ok)
    throw new Problem(
      res.status === 429 ? 429 : 422,
      (
        {
          401: "Invalid credentials.",
          403: "Provider denied access.",
          402: "Insufficient credits.",
          404: "Model unavailable.",
          429: "Provider rate limited or quota exhausted.",
        } as Record<number, string>
      )[res.status] || provider + " rejected the request (HTTP " + res.status + ").",
    );
  try {
    return obj(await res.json());
  } catch {
    if (deadline.aborted) throw timeoutError();
    throw new Problem(502, "Invalid provider response.");
  }
}
function lowThinking(model:string){return /^gemini-3(\.\d+)?-flash(?:-|$)/.test(model);}
function textGemini(name: string) {
  return !/(?:^|[-/])(?:tts|audio|image|images|live|embedding|robotics|computer-use|deep-research|music|video|vision-only|imagen|veo|lyria|gemma|nano-banana)(?:[-./]|$)/i.test(name);
}
function priority(name: string) {
  return (/preview|experimental|-exp/.test(name) ? 10 : 0) +
    (name.includes("flash-lite") ? 1 : name.includes("flash") ? 0 : 2);
}
export async function models(p: Provider, key: string) {
  const data = await call(p, p === "Ollama" ? "/api/tags" : "/models", key);
  if (p === "Gemini") {
    const all = [...items(data.models)];
    const seen = new Set<string>();
    let token = data.nextPageToken;
    while (typeof token === "string" && token && !seen.has(token) && seen.size < 10 && all.length < 2000) {
      seen.add(token);
      const page = await call(p, "/models?pageSize=200&pageToken=" + encodeURIComponent(token), key);
      all.push(...items(page.models));
      token = page.nextPageToken;
    }
    data.models = all;
  }
  const list =
    p === "Gemini"
      ? items(data.models)
          .filter(
            (v) =>
              Array.isArray(v.supportedGenerationMethods) &&
              v.supportedGenerationMethods.includes("generateContent"),
          )
          .filter(v => typeof v.name === "string" && textGemini(v.name))
          .map((v) => String(v.name).replace(/^models\//, ""))
          .sort((a,b) => priority(a)-priority(b) || b.localeCompare(a,"en",{numeric:true}))
      : p === "Ollama"
        ? items(data.models).map((v) => v.name)
        : items(data.data).map((v) => v.id);
  return [...new Set(list)]
    .filter(
      (v): v is string =>
        typeof v === "string" && v.length > 0 && v.length <= 180,
    )
    .slice(0, 2000);
}
export async function generate(
  p: Provider,
  model: string,
  key: string,
  system: string,
  input: unknown,
  probe = false,
  interviewTurn = false,
  backup?:string,
) {
  const turn=p==="Gemini" && interviewTurn ? {used:model,backup:backup && textGemini(backup)?backup:undefined} : undefined;
  const user = JSON.stringify(input),
    messages = [
      { role: "system", content: system },
      { role: "user", content: user },
    ];
  if (user.length > 45000)
    throw new Problem(413, "AI context exceeds the request budget.");
  let response: Json, content: unknown, tokens: unknown;
  if (p === "Gemini") {
    if (!textGemini(model))
      throw new Problem(422,"Choose a Gemini text model such as Flash. Speech and image models cannot return interview JSON.");
    response = await call(
      p,
      "/models/" + encodeURIComponent(model) + ":generateContent",
      key,
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: {
          maxOutputTokens: 1500,
          ...(lowThinking(model)
            ? {thinkingConfig:{thinkingLevel:"low"}} : {}),
          responseMimeType: "application/json",
        },
      },
      probe, interviewTurn ? 120000 : 65000, turn,
    );
    if (items(response.candidates)[0]?.finishReason === "MAX_TOKENS")
      throw new Problem(502,"Gemini reached the output limit. Retry with a shorter response.");
    content = items(obj(items(response.candidates)[0]?.content).parts)
      .filter(v => !v.thought)
      .map((v) => v.text)
      .join("");
    tokens = obj(response.usageMetadata).totalTokenCount;
  } else if (p === "Anthropic") {
    response = await call(p, "/messages", key, {
      model,
      system,
      messages: messages.slice(1),
      max_tokens: 1500,
    });
    content = items(response.content)
      .map((v) => v.text)
      .join("");
    const usage = obj(response.usage);
    tokens = Number(usage.input_tokens) + Number(usage.output_tokens);
  } else if (p === "Ollama") {
    response = await call(p, "/api/chat", key, {
      model,
      messages,
      stream: false,
      format: "json",
      options: { num_predict: 1500 },
    });
    content = obj(response.message).content;
    tokens = Number(response.prompt_eval_count) + Number(response.eval_count);
  } else {
    response = await call(p, "/chat/completions", key, {
      model,
      messages,
      ...(p === "OpenAI"
        ? { max_completion_tokens: 1500 }
        : { max_tokens: 1500 }),
    });
    content = obj(items(response.choices)[0]?.message).content;
    tokens = obj(response.usage).total_tokens;
  }
  if (typeof content !== "string")
    throw new Problem(502, "The selected model did not return text.");
  try {
    return {
      model:turn?.used ?? model,
      data: JSON.parse(
        content
          .trim()
          .replace(/^\x60{3}(?:json)?\s*/i, "")
          .replace(/\s*\x60{3}$/, ""),
      ) as unknown,
      tokens:
        typeof tokens === "number" &&
        Number.isSafeInteger(tokens) &&
        tokens >= 0
          ? tokens
          : null,
    };
  } catch {
    throw new Problem(502, "The model returned invalid structured output.");
  }
}
export const lessonSchema = z.object({
  explanation: z.string().min(1).max(3000),
  example: z.string().min(1).max(1800),
  exercise: z.string().min(1).max(1000),
  choices: z.array(z.string().min(1).max(500)).length(3),
  correct: z.number().int().min(0).max(2),
  feedback: z.string().min(1).max(1000),
});
