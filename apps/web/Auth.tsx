import { AuthExtra, type AuthOptions } from "./Hosted";
import { useEffect, useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import {
  Brand,
  Field,
  Link,
  Notice,
  Theme,
  api,
  navigate,
  useTask,
} from "./ui";
export default function Auth({
  signup,
  done,
}: {
  signup: boolean;
  done: () => Promise<void>;
}) {
  const [email, setEmail] = useState(""),
    [password, setPass] = useState(""),
    [remember, setRemember] = useState(false),
    task = useTask();
  const [options, setOptions] = useState<AuthOptions | null>(null);
  useEffect(() => {
    void api<AuthOptions>("auth/options")
      .then(setOptions)
      .catch(() => {});
  }, []);
  return (
    <div className="auth-wrap">
      <header>
        <Brand />
        <Theme />
      </header>
      <main className="auth-card">
        <span className="tile-icon">
          <LockKeyhole />
        </span>
        <p className="eyebrow">CANDIDATE WORKSPACE</p>
        <h1>{signup ? "Create your account" : "Welcome back"}</h1>
        <p>
          {signup
            ? "Set up your profile and start your first practice session."
            : "Sign in to continue your preparation."}
        </p>
        {options?.hosted && <AuthExtra email={email} options={options} />}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              const res = await api<{ verify?: boolean }>(
                "auth/" + (signup ? "register" : "login"),
                "POST",
                { email, password, remember },
              );
              setPass("");
              if (res.verify) {
                navigate("/verify-signup", {email});
                return;
              }
              await done();
              navigate(signup ? "/app/profile" : "/app/dashboard");
            });
          }}
        >
          <Field label="Email address">
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field
            label="Password"
            hint={signup ? "Use at least 12 characters." : undefined}
          >
            <input
              required
              autoComplete={signup ? "new-password" : "current-password"}
              type="password"
              minLength={signup ? 12 : 1}
              maxLength={200}
              value={password}
              onChange={(e) => setPass(e.target.value)}
            />
          </Field>
          <label className="check">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />{" "}
            Remember me for 30 days
          </label>
          <Notice text={task.error} />
          <button className="btn primary wide" disabled={task.busy}>
            {task.busy ? "Please wait…" : signup ? "Create account" : "Log in"}{" "}
            <ArrowRight size={16} />
          </button>
        </form>
        <p>
          {signup ? "Already registered?" : "New to PrepMate?"}{" "}
          <Link to={signup ? "/login" : "/signup"}>
            {signup ? "Log in" : "Create an account"}
          </Link>
        </p>
      </main>
    </div>
  );
}
