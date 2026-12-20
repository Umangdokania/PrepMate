import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  LoaderCircle,
  Sun,
  Moon,
} from "lucide-react";
export function navigate(path: string, state: object = {}) {
  history.pushState(state, "", path);
  window.dispatchEvent(new Event("popstate"));
  window.scrollTo(0, 0);
}
export function usePath() {
  const [path, set] = useState(location.pathname);
  useEffect(() => {
    const update = () => set(location.pathname);
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return path;
}
export function Link({
  "aria-label": label,
  to,
  children,
  className,
  title,
}: {
  "aria-label"?: string;
  to: string;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <a
      href={to}
      aria-label={label}
      className={className}
      title={title}
      onClick={(e) => {
        if (
          !e.metaKey &&
          !e.ctrlKey &&
          !e.shiftKey &&
          e.button === 0 &&
          !to.includes("#")
        ) {
          e.preventDefault();
          navigate(to);
        }
      }}
    >
      {children}
    </a>
  );
}
export function Brand({ to = "/" }: { to?: string }) {
  return (
    <Link to={to} className="brand">
      <img className="brand-icon" src="/icon.svg?v=prep1" width="34" height="34" alt="" />
      PrepMate
    </Link>
  );
}
export function Theme() {
  const [light, set] = useState(
    () => localStorage.getItem("theme") === "light",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.setItem("theme", light ? "light" : "dark");
  }, [light]);
  return (
    <button
      className="icon"
      aria-label={light ? "Use dark mode" : "Use light mode"}
      onClick={() => set(!light)}
    >
      {light ? <Moon size={17} /> : <Sun size={17} />}
    </button>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Heading({
  kicker,
  title,
  description,
  action,
}: {
  kicker: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <p className="eyebrow">{kicker}</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
  );
}
export function Panel({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
export function More({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="more">
      {children} <ArrowUpRight size={15} />
    </Link>
  );
}
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const res = await fetch("/api/v1/" + path, {
    method,
    headers: method === "GET" ? {} : { "content-type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body || {}),
  });
  const json = await res
    .json()
    .catch(() => ({ error: "Unable to read the server response." }));
  if (!res.ok) {
    const error = new Error(json.error || "Request failed.");
    Object.assign(error, { status: res.status });
    throw error;
  }
  return json as T;
}
export function useTask() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run(fn: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, clearError: () => setError("") };
}
export function Notice({ text }: { text: string }) {
  return text ? (
    <div role="alert" className="notice">
      {text}
    </div>
  ) : null;
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" /> Loading your workspace…
    </div>
  );
}
export const day = (s: string) =>
  new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString(
    undefined,
    { day: "numeric", month: "short" },
  );
