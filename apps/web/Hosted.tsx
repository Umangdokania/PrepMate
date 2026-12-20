import { useEffect, useRef, useState } from "react";
import { Brand, Field, Link, Notice, api, navigate, useTask } from "./ui";
export type AuthOptions = {
  hosted: boolean;
  providers: string[];
  phone: boolean;
};
export function AuthExtra({ options, email }: { options: AuthOptions; email: string }) {
  const task = useTask();
  return (
    <div>
      <div className="actions">
        {options.providers.map((p) => (
          <button
            className="btn"
            key={p}
            disabled={task.busy}
            onClick={() =>
              void task.run(async () => {
                const r = await api<{ url: string }>("auth/oauth", "POST", {
                  provider: p,
                });
                location.assign(r.url);
              })
            }
          >
            Continue with {p === "azure" ? "Microsoft" : p === "github" ? "GitHub" : "Google"}
          </button>
        ))}
      </div>
      <p>
        <a href="/otp" onClick={e=>{e.preventDefault();navigate("/otp",{email})}}>{options.phone ? "Email link or SMS code" : "Email me a sign-in link"}</a> ·{" "}
        <a href="/forgot" onClick={e=>{e.preventDefault();navigate("/forgot",{email})}}>Forgot password?</a>
      </p>
      <Notice text={task.error} />
    </div>
  );
}
export function HostedPage({
  page,
  done,
}: {
  page: string;
  done: () => Promise<void>;
}) {
  const [email, setEmail] = useState<string>(history.state?.email || ""),
    [phone, setPhone] = useState(""),
    [token, setToken] = useState(""),
    [pass, setPass] = useState(""),
    [sent, setSent] = useState(false),
    [usePhone, choosePhone] = useState(false),
    [options, setOptions] = useState<AuthOptions | null>(null);
  const [resetCode,setResetCode] = useState("");
  const [codeMode,setCodeMode] = useState(false);
  const [wait,setWait] = useState(0);
  const [updated,setUpdated] = useState(false);
  useEffect(()=>{
    if (!wait) return;
    const timer = window.setTimeout(()=>setWait(wait-1),1000);
    return ()=>window.clearTimeout(timer);
  },[wait]);
  const recovery = page === "/forgot",
    callback = page === "/auth/callback",
    signup = page === "/verify-signup",
    task = useTask(),
    once = useRef(false);
  useEffect(() => {
    void api<AuthOptions>("auth/options")
      .then(setOptions)
      .catch(() => setOptions({ hosted: false, providers: [], phone: false }));
    if (callback && !once.current) {
      once.current = true;
      const code = new URLSearchParams(location.search).get("code");
      history.replaceState({}, "", "/auth/callback");
      void task.run(async () => {
        if (!code) throw Error("This link is invalid or expired. Request a new email.");
        const reply = await api<{reset?:boolean}>("auth/callback", "POST", { code });
        if (reply.reset) { setResetCode(code); return; }
        await done();
        navigate("/app/dashboard");
      });
    }
  }, []);
  async function sendCode() {
    if (usePhone && !/^\+[1-9]\d{6,14}$/.test(phone))
      throw Error("Include your country code, for example +91 followed by your 10-digit number.");
    const contact = usePhone ? {phone} : {email:email.trim()};
    await api("auth/" + (recovery ? "forgot" : "otp"), "POST", contact);
    setToken("");
    setCodeMode(usePhone);
    setWait(60);
    setSent(true);
  }
  function completeReset() {
    setUpdated(true);
    setResetCode("");
    setToken("");
    setPass("");
  }
  return (
    <div className="auth-wrap">
      <header>
        <Brand />
      </header>
      <main className="auth-card">
        <h1>
          {updated ? "Password updated" : resetCode ? "Set a new password" : callback
            ? "Completing sign-in"
            : recovery
              ? "Recover account"
              : signup
                ? "Verify your email"
                : usePhone ? "Sign in by SMS" : "Sign in by email"}
        </h1>
        <Notice text={task.error} />
        {updated && <p role="status">Sign in with your new password.</p>}
        {resetCode && <form onSubmit={e=>{
          e.preventDefault();
          void task.run(async()=>{
            await api("auth/reset-link","POST",{code:resetCode,password:pass});
            completeReset();
          });
        }}>
          <Field label="New password (at least 12 characters)">
            <input type="password" autoComplete="new-password" minLength={12} maxLength={200}
              value={pass} onChange={e=>setPass(e.target.value)} required />
          </Field>
          <button disabled={task.busy} className="btn primary">Reset password</button>
        </form>}
        {!updated && !callback && options?.hosted && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void task.run(async () => {
                const contact = usePhone ? { phone } : { email };
                if (!sent && !signup) {
                  await sendCode();
                  return;
                }
                if (!codeMode) return;
                await api("auth/" + (recovery ? "reset" : "verify"), "POST", {
                  ...contact,
                  token,
                  password: pass,
                  type: signup ? "signup" : usePhone ? "sms" : "email",
                });
                if (recovery) completeReset();
                else {
                  await done();
                  navigate("/app/dashboard");
                }
              });
            }}
          >
            {!recovery && !signup && options.phone && !sent && (
              <div className="segmented" role="group" aria-label="Sign-in method">
                {[false, true].map(sms => (
                  <button key={String(sms)} type="button" className="btn"
                    disabled={task.busy} aria-pressed={usePhone === sms}
                    onClick={() => {
                      choosePhone(sms);
                      setToken("");
                      task.clearError();
                    }}>
                    {sms ? "SMS code" : "Email link"}
                  </button>
                ))}
              </div>
            )}
            <Field
              label={
                usePhone
                  ? "Phone number including country code"
                  : "Email address"
              }
            >
              <input
                type={usePhone ? "tel" : "email"}
                autoComplete={usePhone ? "tel" : "email"}
                placeholder={usePhone ? "+91 98765 43210" : undefined}
                required
                readOnly={sent || (signup && !codeMode) || task.busy}
                value={usePhone ? phone : email}
                onChange={(e) =>
                  usePhone ? setPhone(e.target.value.replace(/[\s()-]/g, "")) : setEmail(e.target.value)
                }
              />
            </Field>
            {(sent || signup) && !codeMode && (
              <div>
                <p role="status">{signup ? "Check your inbox." : "If this address belongs to an existing PrepMate account, check your inbox and spam folder. Check the spelling if nothing arrives."} Open the latest {recovery ? "password reset" : signup ? "confirmation" : "sign-in"} link in this browser. No code is required.</p>
                <button className="btn" type="button" onClick={()=>setCodeMode(true)}>My email has a numeric code</button>
              </div>
            )}
            {(sent || signup) && codeMode && (
              <>
              <p role="status">Use the latest {recovery ? "password reset" : "sign-in"} code.</p>
              <Field label="One-time code">
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6,10}"
                  title="Enter the 6 to 10 digits from your latest message"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value.replace(/[\s–-]/g,""))}
                />
              </Field></>
            )}
            {recovery && sent && codeMode && (
              <Field label="New password (at least 12 characters)">
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={200}
                  minLength={12}
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                />
              </Field>
            )}
            {((!sent && !signup) || codeMode) && <button className="btn primary" disabled={task.busy}>
              {sent || signup
                ? recovery
                  ? "Reset password"
                  : "Verify code"
                : usePhone ? "Send code" : recovery ? "Send reset link" : "Send sign-in link"}
            </button>}
            {sent && <div className="actions">
              <button className="btn" type="button" disabled={task.busy || wait>0}
                onClick={()=>void task.run(sendCode)}>{wait ? "Resend in "+wait+"s" : usePhone ? "Resend code" : "Resend link"}</button>
              <button className="btn" type="button" disabled={task.busy}
                onClick={()=>{setCodeMode(false);setSent(false);setToken("");setPass("");task.clearError()}}>{usePhone ? "Change number" : "Change address"}</button>
            </div>}
          </form>
        )}
        {options && !options.hosted && (
          <p>Hosted identity methods are unavailable on this installation.</p>
        )}
        {callback && task.error && <p><Link to="/forgot">Request a new password reset</Link></p>}
        <Link to="/login">Return to login</Link>
      </main>
    </div>
  );
}
