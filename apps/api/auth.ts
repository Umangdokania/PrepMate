import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import type { Query, Store } from "../../packages/database/store";
import { Problem } from "../../packages/shared/types";
const derive = promisify(
  (password: string, salt: string, cb: (e: Error | null, v: Buffer) => void) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      cb,
    ),
);
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export async function throttle(
  q: Query,
  bucket: string,
  max: number,
  seconds: number,
) {
  const [row] = await q.rows<{ attempts: number }>(
    "INSERT INTO limits(bucket,attempts,expires) VALUES($1,1,now()+$2::int*interval '1 second') ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN limits.expires<=now() THEN 1 ELSE limits.attempts+1 END, expires=CASE WHEN limits.expires<=now() THEN excluded.expires ELSE limits.expires END RETURNING attempts",
    [hash(bucket), seconds],
  );
  if (row.attempts > max)
    throw new Problem(429, "Request limit reached. Try again later.");
}
export async function authenticate(
  db: Store,
  action: string,
  email: string,
  password: string,
  remember: boolean,
  ip: string,
) {
  await throttle(db, "auth/ip/" + ip, 45, 900);
  await throttle(db, "auth/email/" + email, 12, 900);
  const [existing] = await db.rows<{ id: string; password_hash: string }>(
    "SELECT id,password_hash FROM users WHERE email=$1 AND auth_subject IS NULL",
    [email],
  );
  const registering = action === "register";
  const salt = registering
    ? randomBytes(24).toString("hex")
    : existing?.password_hash.split(":")[0] || "interviewiq-missing-account";
  const digest = await derive(password, salt);
  if (
    !registering &&
    (!existing ||
      !timingSafeEqual(
        digest,
        Buffer.from(existing.password_hash.split(":")[1], "hex"),
      ))
  )
    throw new Problem(401, "Email or password is incorrect.");
  const token = randomBytes(32).toString("base64url"),
    age = remember ? 30 * 86400 : 12 * 3600;
  await db.tx(async (q) => {
    let owner = existing?.id;
    if (registering) {
      owner = randomUUID();
      const inserted = await q.rows(
        "INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id",
        [owner, email, salt + ":" + digest.toString("hex")],
      );
      if (!inserted.length)
        throw new Problem(
          409,
          "Unable to register this address. Try signing in.",
        );
    }
    await q.rows(
      "INSERT INTO sessions(digest,user_id,expires) VALUES($1,$2,now()+$3::int*interval '1 second')",
      [hash(token), owner, age],
    );
  });
  return cookie(token, remember ? age : undefined);
}
export function cookie(token: string, age?: number) {
  return (
    "iiq_session=" +
    token +
    "; Path=/; HttpOnly; SameSite=Lax" +
    (age === undefined ? "" : "; Max-Age=" + age) +
    (process.env.NODE_ENV === "production" ? "; Secure" : "")
  );
}
export function sessionDigest(r: Request) {
  const token = (r.headers.get("cookie") || "").match(
    /(?:^|;\s*)iiq_session=([A-Za-z0-9_-]{43})(?:;|$)/,
  )?.[1];
  return hash(token || "");
}
export async function identity(q: Query, r: Request) {
  const [user] = await q.rows<{ id: string; email: string }>(
    "SELECT u.id,u.email FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.digest=$1 AND s.expires>now()",
    [sessionDigest(r)],
  );
  if (!user) throw new Problem(401, "Sign in to continue.");
  return user;
}
