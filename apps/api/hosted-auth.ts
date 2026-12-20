import { queueMail } from "./mail";
import { createClient, type User, type Provider } from "@supabase/supabase-js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Store } from "../../packages/database/store";
import { Problem } from "../../packages/shared/types";
import { cookie, throttle } from "./auth";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export function hosted() {
  return Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY,
  );
}
export function authOptions() {
  return {
    hosted: hosted(),
    providers: hosted()
      ? (process.env.AUTH_OAUTH_PROVIDERS || "")
          .split(",")
          .filter((p) => ["google", "github", "azure"].includes(p))
      : [],
    phone: hosted() && process.env.AUTH_PHONE_OTP === "true",
  };
}
function client(storage?: Map<string, string>) {
  const map = storage || new Map<string, string>();
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storage: {
          getItem: (k) => map.get(k) || null,
          setItem: (k, v) => {
            map.set(k, v);
          },
          removeItem: (k) => {
            map.delete(k);
          },
        },
      },
      global: {
        fetch: (url, opts) =>
          fetch(url, {
            ...opts,
            redirect: "error",
            signal: AbortSignal.timeout(15000),
          }),
      },
    },
  );
}
function migrationId() {
  return process.env.NODE_ENV === "production" ? "" : process.env.LOCAL_AUTH_MIGRATION_ID || "";
}
async function issue(db: Store, u: User, remember = false) {
  if (!(u.email_confirmed_at || u.phone_confirmed_at))
    throw new Problem(
      403,
      "Verify your contact information before signing in.",
    );
  const address = u.email_confirmed_at && u.email ? u.email.trim().toLowerCase() : u.phone_confirmed_at ? u.phone : undefined;
  if (!address) throw new Problem(422, "Account has no verified contact.");
  const token = randomBytes(32).toString("base64url"),
    age = remember ? 30 * 86400 : 12 * 3600;
  await db.tx(async (q) => {
    const matches = await q.rows<{id:string;auth_subject:string|null}>(
      "SELECT id,auth_subject FROM users WHERE lower(email)=$1 OR auth_subject=$2 FOR UPDATE", [address,u.id],
    );
    const existing = matches[0];
    const conflict = new Problem(409,"This email is linked to a different account. Use the original sign-in method.");
    if (matches.length > 1) throw conflict;
    let owner = existing?.id;
    if (existing && existing.auth_subject !== u.id) {
      if (existing.auth_subject !== null || existing.id !== migrationId() ||
          !u.email_confirmed_at || !u.email) throw conflict;
      const linked = await q.rows(
        "UPDATE users SET auth_subject=$1,password_hash='hosted',email=$2 WHERE id=$3 AND auth_subject IS NULL AND lower(email)=$2 RETURNING id",
        [u.id,address,owner],
      );
      if (!linked.length) throw conflict;
      await q.rows("DELETE FROM sessions WHERE user_id=$1",[owner]);
    } else {
      const newId=randomUUID();
      const [row] = await q.rows<{id:string}>(
        "INSERT INTO users(id,email,password_hash,auth_subject) VALUES($1,$2,'hosted',$3) ON CONFLICT(auth_subject) DO UPDATE SET email=excluded.email RETURNING id",
        [newId,address,u.id],
      );
      owner = row.id;
      if (owner===newId && u.email_confirmed_at) await queueMail(q,owner,"welcome",owner);
    }
    await q.rows(
      "INSERT INTO sessions(digest,user_id,expires) VALUES($1,$2,now()+$3::int*interval '1 second')",
      [digest(token), owner, age],
    );
  });
  return cookie(token, remember ? age : undefined);
}
const email = z.string().trim().toLowerCase().pipe(z.email().max(254)),
  phone = z.string().regex(/^\+[1-9]\d{6,14}$/),
  otp = z.string().transform(t => t.replace(/[\s–-]/g,"")).pipe(
    z.string().regex(/^\d{6,10}$/,"Enter the complete numeric code from the latest message.")); 
function deliveryError(error: {status?: number; code?: string}) {
  if (error.status === 429 || error.code?.includes("rate_limit"))
    throw new Problem(429,"Email or SMS limit reached. Wait before requesting another message. Check the latest message first.");
  if (error.code === "email_address_not_authorized")
    throw new Problem(422,"This email address cannot receive mail until the administrator configures SMTP in Supabase.");
  throw new Problem(422,"Could not send the message. Check the address and the provider delivery settings.");
}
async function saveFlow(db:Store, map:Map<string,string>, recovery:boolean) {
  const nonce = randomBytes(32).toString("base64url");
  await db.rows(
    "INSERT INTO auth_flows(digest,verifier,expires) VALUES($1,$2,now()+interval '1 hour')",
    [digest(nonce), JSON.stringify({recovery,entries:[...map]})],
  );
  return "iiq_flow="+nonce+"; HttpOnly; Path=/; SameSite=Lax; Max-Age=3600"+
    (process.env.NODE_ENV==="production"?"; Secure":"");
}
type AuthReply = { data: object; cookie?: string };
export async function hostedAction(
  db: Store,
  r: Request,
  action: string,
  body: unknown,
  ip: string,
): Promise<AuthReply> {
  if (!hosted())
    throw new Problem(503, "Hosted authentication is unavailable.");
  await throttle(db, "hosted/" + ip, 40, 900);
  // Only hosted accounts and the explicitly selected local account can request email links.
  if (action === "forgot" || action === "otp") {
    const contact = z.object({email:email.optional(),phone:phone.optional()}).parse(body);
    if (contact.email && !contact.phone) {
      const [account] = await db.rows(
        "SELECT id FROM users WHERE lower(email)=$1 AND (auth_subject IS NOT NULL OR id::text=$2)",
        [contact.email,migrationId()],
      );
      if (!account) return {data:{accepted:true},cookie:await saveFlow(db,new Map(),action==="forgot")};
    } else if (action === "forgot") {
      throw new Problem(400,"Enter your account email address.");
    }
  }
  const emailMap = new Map<string,string>();
  const auth = client(emailMap).auth;
  const redirectTo = (process.env.APP_ORIGIN || new URL(r.url).origin) + "/auth/callback";
  if (action === "register" || action === "login") {
    const v = z
      .object({
        email,
        password: z
          .string()
          .min(action === "register" ? 12 : 1)
          .max(200),
        remember: z.boolean().default(false),
      })
      .parse(body);
    const res = await (action === "register"
        ? auth.signUp({ email: v.email, password: v.password, options:{emailRedirectTo:redirectTo} })
        : auth.signInWithPassword({
            email: v.email,
            password: v.password,
          })).catch(() => {
            throw new Problem(503,"Could not reach the sign-in service. Check your connection and try again.");
          });
    if (res.error?.code === "email_not_confirmed")
      throw new Problem(403,"Open your confirmation email first or request a sign-in link.");
    if (res.error && (!res.error.status || res.error.status >= 500))
      throw new Problem(503,"The sign-in service is unavailable. Try again shortly.");
    if (res.error?.status === 429 || res.error?.code === "email_address_not_authorized") deliveryError(res.error);
    if (res.error || !res.data.user)
      throw new Problem(
        401,
        action === "login" ? "Email or password incorrect. If you signed up with Google, continue with Google or use Forgot password to set a password." : "Could not create this account. Check your details or sign in.",
      );
    if (!res.data.session) return { data: { verify: true }, cookie:await saveFlow(db,emailMap,false) };
    return {
      data: { ok: true },
      cookie: await issue(db, res.data.user, v.remember),
    };
  }
  if (action === "otp" || action === "verify") {
    const v = z
      .object({
        email: email.optional(),
        phone: phone.optional(),
        token: otp.optional(),
        type: z.enum(["email", "signup", "sms"]).default("email"),
      })
      .parse(body);
    if (
      Boolean(v.email) === Boolean(v.phone) ||
      (v.phone && !authOptions().phone)
    )
      throw new Problem(400, "Choose an enabled email or phone method.");
    if (action === "otp") {
      const result = await auth.signInWithOtp(
        v.phone ? { phone: v.phone } : { email: v.email!, options:{emailRedirectTo:redirectTo,shouldCreateUser:false} },
      );
      if (result.error) deliveryError(result.error);
      return { data: { accepted: true }, cookie:v.phone ? undefined : await saveFlow(db,emailMap,false) };
    }
    if (!v.token) throw new Problem(400, "Enter your one-time code.");
    const result = await auth.verifyOtp(
      v.phone
        ? { phone: v.phone, token: v.token, type: "sms" }
        : {
            email: v.email!,
            token: v.token,
            type: "email",
          },
    );
    if (result.error?.status === 429) deliveryError(result.error);
    if (result.error || !result.data.user || !result.data.session)
      throw new Problem(401, "Code invalid or expired.");
    return { data: { ok: true }, cookie: await issue(db, result.data.user) };
  }
  if (action === "forgot") {
    const v = z.object({ email }).parse(body);
    const result = await auth.resetPasswordForEmail(v.email,{redirectTo});
    if (result.error) deliveryError(result.error);
    return { data: { accepted: true }, cookie:await saveFlow(db,emailMap,true) };
  }
  if (action === "reset") {
    const v = z
      .object({ email, token: otp, password: z.string().min(12).max(200) })
      .parse(body);
    const verified = await auth.verifyOtp({
      email: v.email,
      token: v.token,
      type: "recovery",
    });
    if (verified.error?.status === 429) deliveryError(verified.error);
    if (verified.error || !verified.data.session || !verified.data.user)
      throw new Problem(401, "Recovery code invalid or expired.");
    return finishReset(auth,verified.data.user.id,v.password);
  }
  async function finishReset(sessionAuth:typeof auth, subject:string, password:string) {
    const changed = await sessionAuth.updateUser({ password });
    if (changed.error) throw new Problem(422, "Password update failed. Request a fresh recovery message and choose a different strong password.");
    await db.rows(
      "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE auth_subject=$1)",
      [subject],
    );
    return { data: { ok: true } };
  }
  if (action === "oauth") {
    const v = z
      .object({ provider: z.enum(["google", "github", "azure"]) })
      .parse(body);
    if (!authOptions().providers.includes(v.provider))
      throw new Problem(400, "OAuth provider is unavailable.");
    const map = new Map<string, string>(),
      origin = process.env.APP_ORIGIN || new URL(r.url).origin;
    const result = await client(map).auth.signInWithOAuth({
      provider: v.provider as Provider,
      options: {
        redirectTo: origin + "/auth/callback",
        skipBrowserRedirect: true,
        ...(v.provider === "azure" ? { scopes: "email" } : {}),
      },
    });
    if (result.error || !result.data.url)
      throw new Problem(502, "Could not start provider authorization.");
    const nonce = randomBytes(32).toString("base64url");
    await db.rows(
      "INSERT INTO auth_flows(digest,verifier,expires) VALUES($1,$2,now()+interval '10 minutes')",
      [digest(nonce), JSON.stringify([...map.entries()])],
    );
    return {
      data: { url: result.data.url },
      cookie:
        "iiq_flow=" +
        nonce +
        "; HttpOnly; Path=/; SameSite=Lax; Max-Age=600" +
        (process.env.NODE_ENV === "production" ? "; Secure" : ""),
    };
  }
  if (action === "callback" || action === "reset-link") {
    const v = z.object({ code: z.string().min(1).max(2048) }).parse(body),
      nonce =
        r.headers
          .get("cookie")
          ?.match(/(?:^|;\s*)iiq_flow=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1] || "";
    const [flow] = await db.rows<{ verifier: string }>(
      "SELECT verifier FROM auth_flows WHERE digest=$1 AND expires>now()",
      [digest(nonce)],
    );
    const invalid = new Problem(401,"Open the latest link in the browser where you requested it, or request a new message.");
    if (!flow) throw invalid;
    const stored = JSON.parse(flow.verifier);
    if (!Array.isArray(stored) && !stored.entries?.length) throw invalid;
    const recovery = stored.recovery === true;
    if (recovery && action === "callback") return {data:{reset:true}};
    if (!recovery && action === "reset-link") throw invalid;
    const password = recovery ? z.object({password:z.string().min(12).max(200)}).parse(body).password : "";
    const claimed = await db.rows("DELETE FROM auth_flows WHERE digest=$1 AND expires>now() RETURNING digest",[digest(nonce)]);
    if (!claimed.length) throw invalid;
    const exchange = client(new Map(Array.isArray(stored) ? stored : stored.entries)).auth;
    const result = await exchange.exchangeCodeForSession(v.code);
    if (result.error || !result.data.user || !result.data.session)
      throw invalid;
    if (recovery) return finishReset(exchange,result.data.user.id,password);
    return { data: { ok: true }, cookie: await issue(db, result.data.user) };
  }
  throw new Problem(404, "Authentication action not found.");
}
export async function deleteHostedIdentity(db: Store, user: string) {
  const [row] = await db.rows<{ auth_subject: string | null }>(
    "SELECT auth_subject FROM users WHERE id=$1",
    [user],
  );
  if (!row?.auth_subject) return;
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    throw new Problem(
      503,
      "Hosted account deletion requires the server-side auth administration key.",
    );
  const admin = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { error } = await admin.auth.admin.deleteUser(row.auth_subject);
  if (error && error.status !== 404)
    throw new Problem(503, "Hosted account deletion could not be confirmed.");
}
