import { clearDrafts } from "./drafts";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AudioLines,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  Code2,
  Database,
  Files,
  History as HistoryIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessagesSquare,
  Settings2,
  UserRound,
  X,
} from "lucide-react";
import type { Workspace } from "../../packages/shared/types";
import {
  Brand,
  Heading,
  Link,
  Loading,
  Notice,
  Theme,
  api,
  navigate,
  usePath,
  useTask,
} from "./ui";
import Landing, { Info } from "./Landing";
import "./style.css";
import "./refresh.css";
const HostedPage = lazy(() =>
  import("./Hosted").then((m) => ({ default: m.HostedPage })),
);
const Activity = lazy(() =>
    import("./Activity").then((m) => ({ default: m.Activity })),
  ),
  Admin = lazy(() => import("./Activity").then((m) => ({ default: m.Admin })));
const Companies = lazy(() =>
  import("./Companies").then((m) => ({ default: m.Companies })),
);
const Auth = lazy(() => import("./Auth")),
  Profile = lazy(() => import("./Profile")),
  Dashboard = lazy(() => import("./Dashboard")),
  Analytics = lazy(() =>
    import("./Dashboard").then((m) => ({ default: m.Analytics })),
  ),
  History = lazy(() =>
    import("./Dashboard").then((m) => ({ default: m.History })),
  ),
  Documents = lazy(() => import("./Documents")),
  Settings = lazy(() => import("./Settings")),
  Practice = lazy(() => import("./Practice")),
  Setup = lazy(() => import("./Interview").then((m) => ({ default: m.Setup }))),
  Room = lazy(() => import("./Interview").then((m) => ({ default: m.Room }))),
  Learning = lazy(() =>
    import("./Learning").then((m) => ({ default: m.Learning })),
  ),
  Mentor = lazy(() =>
    import("./Learning").then((m) => ({ default: m.Mentor })),
  );
const links = [
  { id: "dashboard", title: "Home", icon: LayoutDashboard },
  { id: "setup", title: "Mock interview", icon: AudioLines },
  { id: "history", title: "Interview history", icon: HistoryIcon },
  { id: "companies", title: "Companies", icon: Building2 },
  { id: "documents", title: "My files", icon: Files },
  { id: "code", title: "Coding practice", icon: Code2 },
  { id: "sql", title: "SQL practice", icon: Database },
  { id: "learning", title: "Lessons", icon: BookOpen },
  { id: "revision", title: "Review plan", icon: CalendarDays },
  { id: "mentor", title: "AI mentor", icon: MessagesSquare },
  { id: "analytics", title: "Progress", icon: ChartNoAxesCombined },
  { id: "profile", title: "My profile", icon: UserRound },
  { id: "activity", title: "Inbox & help", icon: Bell },
  { id: "settings", title: "Settings", icon: Settings2 },
];
function App() {
  const path = usePath(),
    [w, setW] = useState<Workspace | null>(null),
    [failure, setFailure] = useState(""),
    [mobile, setMobile] = useState(false),
    task = useTask();
  const opener = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!mobile) return;
    const trigger = opener.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobile(false);
    };
    const resize = () => {
      if (trigger && getComputedStyle(trigger).display === "none") setMobile(false);
    };
    document.addEventListener("keydown", dismiss);
    window.addEventListener("resize", resize);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", dismiss);
      window.removeEventListener("resize", resize);
      trigger?.focus({ preventScroll: true });
    };
  }, [mobile]);
  const refresh = useCallback(async () => {
    setW(await api<Workspace>("workspace"));
    setFailure("");
  }, []);
  async function signedIn() {
    setW(null);
    setFailure("");
  }
  const protectedPage = path.startsWith("/app");
  useEffect(() => {
    if (protectedPage && !w)
      void refresh().catch((e) => {
        if (e.status === 401) {
          navigate("/login");
        } else setFailure("Could not load the workspace. Retry without signing in again. " + e.message);
      });
  }, [protectedPage, w, refresh]);
  useEffect(() => {
    setMobile(false);
    document.title =
      (links.find((l) => path === "/app/" + l.id)?.title ||
        "Mock interview") + " · PrepMate";
  }, [path]);
  if (path === "/") return <Landing hasWorkspace={!!w} />;
  if (path === "/about" || path === "/privacy")
    return <Info privacy={path === "/privacy"} />;
  if (["/verify-signup", "/otp", "/forgot", "/auth/callback"].includes(path))
    return <HostedPage key={path} page={path} done={signedIn} />;
  if (path === "/login" || path === "/signup")
    return <Auth key={path} signup={path === "/signup"} done={signedIn} />;
  if (!protectedPage)
    return (
      <div className="public-info">
        <Brand />
        <h1>Page not found</h1>
        <Link to="/">Return home</Link>
      </div>
    );
  if (!w)
    return failure ? (
      <div className="public-info">
        <Notice text={failure} />
        <button className="btn" onClick={() => location.reload()}>
          Retry
        </button>
      </div>
    ) : (
      <Loading />
    );
  const [, , page = "dashboard", id] = path.split("/"),
    props = { w, refresh };
  function content() {
    if (!w) return null;
    switch (page) {
      case "dashboard":
        return <Dashboard w={w} />;
      case "profile":
        return <Profile initial={w.profile} refresh={refresh} />;
      case "history":
        return (
          <>
            <Heading
              kicker="INTERVIEW STUDIO / HISTORY"
              title="Your interviews"
            />
            <History items={w.interviews} />
          </>
        );
      case "admin":
        return <Admin />;
      case "activity":
        return <Activity {...props} />;
      case "settings":
        return <Settings {...props} />;
      case "setup":
        return <Setup {...props} />;
      case "room":
        return <Room w={w} id={id} refresh={refresh} key={id} />;
      case "companies":
        return <Companies {...props} />;
      case "documents":
        return <Documents {...props} />;
      case "sql":
      case "code":
        return <Practice key={page} {...props} sql={page === "sql"} />;
      case "learning":
      case "revision":
        return <Learning {...props} revision={page === "revision"} />;
      case "analytics":
        return <Analytics w={w} />;
      case "mentor":
        return <Mentor {...props} />;
      default:
        return (
          <p>
            Page not found. <Link to="/app/dashboard">Return to overview</Link>
          </p>
        );
    }
  }
  return (
    <div className={"workspace "+page+"-view"}>
      {mobile && <div className="nav-shade" aria-hidden="true" onClick={() => setMobile(false)} />}
      <aside id="site-nav" className={mobile ? "open" : ""}
        onClick={event => {
          if ((event.target as Element).closest("a")) setMobile(false);
        }}>
        <Brand to="/app/dashboard" />
        <button
          ref={closeButton} className="mobile-close icon"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        >
          <X />
        </button>
        <nav>
          {links.map(({ id, title, icon: Icon }, i) => (
            <div key={id}>
              {[0, 5, 11].includes(i) && (
                <p className="nav-group">
                  {i === 0
                    ? "Interviews"
                    : i === 5
                      ? "Practice"
                      : "Account"}
                </p>
              )}
              <Link to={"/app/" + id} className={page === id ? "active" : ""}>
                <Icon size={17} />
                {title}
              </Link>
            </div>
          ))}
          {w.admin && <Link to="/app/admin">Administration</Link>}
        </nav>
        <button
          className="logout"
          onClick={() =>
            void task.run(async () => {
              await api("auth/logout", "POST");
              clearDrafts();
              setW(null);
              navigate("/");
            })
          }
        >
          <LogOut size={16} /> Log out
        </button>
      </aside>
      <main className="work-main" inert={mobile}>
        <header className="work-top">
          <button
            ref={opener}
            aria-controls="site-nav"
            aria-expanded={mobile}
            className="mobile-menu icon"
            aria-label="Open navigation"
            onClick={() => setMobile(true)}
          >
            <Menu />
          </button>
          <span>{page==="room" ? "PrepMate  /  Interview" : links.find(l=>l.id===page)?.title || "PrepMate"}</span>
          <div>
            <Theme />
            <Link to="/app/profile" className="avatar">
              {(w.profile?.name || w.email).slice(0, 1).toUpperCase()}
            </Link>
          </div>
        </header>
        <div className="work-content">
          <Notice text={task.error} />
          <Suspense fallback={<Loading />}>{content()}</Suspense>
        </div>
      </main>
    </div>
  );
}
// Supabase may fall back to the site root when a redirect is not allowlisted.
if (location.pathname === "/" && new URLSearchParams(location.search).has("code"))
  history.replaceState({}, "", "/auth/callback" + location.search);
createRoot(document.getElementById("root")!).render(
  <Suspense fallback={<Loading />}>
    <App />
  </Suspense>,
);
