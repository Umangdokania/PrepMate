import { useEffect, useRef, useState } from "react";
import { Expand, Minimize } from "lucide-react";
type EditorInstance = {
  dispose(): void;
  getValue(): string;
  setValue(s: string): void;
  updateOptions(v: object): void;
  onDidChangeModelContent(cb: () => void): { dispose(): void };
  getModel(): unknown;
};
type Monaco = {
  editor: {
    create(el: HTMLElement, options: object): EditorInstance;
    setTheme(theme: string): void;
    setModelLanguage(model: unknown, language: string): void;
  };
};
type MonacoWindow = Window & {
  monaco?: Monaco;
  require?: {
    (modules: string[], ok: () => void, bad: () => void): void;
    config(opts: object): void;
  };
};
let loader: Promise<Monaco> | null = null;
function load() {
  if (loader) return loader;
  loader = new Promise<Monaco>((ok, bad) => {
    const w = window as Window as MonacoWindow;
    if (w.monaco) return ok(w.monaco);
    const script = document.createElement("script");
    script.src = "/editor/vs/loader.js";
    script.onerror = () => bad(Error("Editor assets unavailable."));
    script.onload = () => {
      if (!w.require) return bad(Error("Editor loader unavailable."));
      w.require.config({ paths: { vs: "/editor/vs" } });
      w.require(
        ["vs/editor/editor.main"],
        () => (w.monaco ? ok(w.monaco) : bad(Error("Editor unavailable"))),
        () => bad(Error("Editor unavailable")),
      );
    };
    document.head.appendChild(script);
  });
  return loader;
}
export function Editor({
  value,
  change,
  language,
  available,
  max,
}: {
  value: string;
  change: (s: string) => void;
  language: string;
  available: boolean;
  max: number;
}) {
  const host = useRef<HTMLDivElement>(null),
    instance = useRef<EditorInstance | null>(null),
    live = useRef({ value, change, language, max });
  live.current = { value, change, language, max };
  const [ready, setReady] = useState(false),
    [full, setFull] = useState(false),
    [size, setSize] = useState(14);
  useEffect(() => {
    if (!available) return;
    let removed = false;
    let subscription: { dispose(): void } | undefined;
    void load()
      .then((m) => {
        if (removed || !host.current) return;
        const ed = m.editor.create(host.current, {
          value: live.current.value,
          language: live.current.language,
          theme:
            document.documentElement.dataset.theme === "light"
              ? "vs"
              : "vs-dark",
          fontSize: 14,
          automaticLayout: true,
          minimap: { enabled: false },
          ariaLabel: "Practice editor",
        });
        instance.current = ed;
        subscription = ed.onDidChangeModelContent(() =>
          live.current.change(ed.getValue().slice(0, live.current.max)),
        );
        setReady(true);
      })
      .catch(() => setReady(false));
    return () => {
      removed = true;
      subscription?.dispose();
      instance.current?.dispose();
      instance.current = null;
    };
  }, [available]);
  useEffect(() => {
    if (instance.current && instance.current.getValue() !== value)
      instance.current.setValue(value);
  }, [value]);
  useEffect(() => {
    const ed = instance.current;
    if (ed)
      (window as Window as MonacoWindow).monaco?.editor.setModelLanguage(
        ed.getModel(),
        language,
      );
  }, [language, ready]);
  useEffect(() => {
    instance.current?.updateOptions({ fontSize: size });
  }, [size, ready]);
  useEffect(() => {
    if (!ready) return;
    const observer = new MutationObserver(() => {
      (window as Window as MonacoWindow).monaco?.editor.setTheme(
        document.documentElement.dataset.theme === "light" ? "vs" : "vs-dark",
      );
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, [ready]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  return (
    <div className={"editor-shell " + (full ? "expanded" : "")}>
      <div className="room-meta">
        <span>
          {language.toUpperCase()} · {ready ? "Monaco" : "Text editor"}
        </span>
        <div className="actions">
          <select
            aria-label="Editor font size"
            value={size}
            onChange={(e) => setSize(+e.target.value)}
          >
            {[12, 14, 16, 18, 20].map((n) => (
              <option key={n} value={n}>
                {n}px
              </option>
            ))}
          </select>
          <button
            className="icon"
            aria-label={full ? "Exit expanded editor" : "Expand editor"}
            onClick={() => setFull(!full)}
          >
            {full ? <Minimize size={15} /> : <Expand size={15} />}
          </button>
        </div>
      </div>
      <div ref={host} className="monaco-host" hidden={!ready} />
      {!ready && (
        <textarea
          aria-label={language === "sql" ? "SQL query" : "Source code"}
          className="editor"
          spellCheck={false}
          rows={9}
          maxLength={max}
          style={{ fontSize: size }}
          value={value}
          onChange={(e) => change(e.target.value)}
        />
      )}
    </div>
  );
}
