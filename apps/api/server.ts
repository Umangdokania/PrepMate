import { startMailWorker } from "./mail";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { initializeVault } from "../../packages/ai/vault";
import { openStore } from "../../packages/database/store";
import { startLessonWorker } from "./jobs";
import { handle, maxBody } from "./api";
if (process.env.NODE_ENV === "production") {
  const origin = process.env.APP_ORIGIN || "";
  if (!origin.startsWith("https://") || !URL.canParse(origin) || new URL(origin).origin !== origin)
    throw Error("APP_ORIGIN must be an exact HTTPS origin without a trailing slash");
  const auth = process.env.SUPABASE_URL || "";
  if (!auth.startsWith("https://") || !URL.canParse(auth) || !process.env.SUPABASE_PUBLISHABLE_KEY?.trim())
    throw Error("Production requires hosted authentication. Check SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
}
await initializeVault();
const db = await openStore();
if (process.argv[2] === "seed") {
  await db.rows(await readFile("packages/database/seed.sql", "utf8"));
  await db.close();
  console.log("Company catalog seeded.");
} else if (process.argv[2] === "migrate") {
  await db.close();
  console.log("Database migrations applied.");
} else {
  const port = Number(process.env.PORT || 3000);
  const types: Record<string, string> = {
    js: "text/javascript",
    css: "text/css",
    html: "text/html",
    svg: "image/svg+xml",
  };
  const server = createServer(async (req, res) => {
    const origin = process.env.APP_ORIGIN || "http://localhost:" + port;
    try {
      const url = new URL(req.url || "/", origin);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "same-origin");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; font-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
      );
      res.setHeader(
        "Permissions-Policy",
        "camera=(self), microphone=(self), geolocation=()",
      );
      if (process.env.NODE_ENV === "production")
        res.setHeader("Strict-Transport-Security", "max-age=31536000");
      if (url.pathname.startsWith("/api/")) {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > maxBody) {
            res.writeHead(413);
            res.end();
            return;
          }
          chunks.push(chunk);
        }
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers))
          if (typeof v === "string") headers.set(k, v);
        const response = await handle(
          db,
          new Request(url, {
            method: req.method,
            headers,
            body: ["GET", "HEAD"].includes(req.method || "GET")
              ? undefined
              : Buffer.concat(chunks).toString(),
          }),
          req.socket.remoteAddress,
        );
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (response.headers.get("content-type") === "text/event-stream" && response.body) {
          const reader = response.body.getReader();
          res.on("close", () => void reader.cancel());
          if (res.destroyed) return void reader.cancel();
          while (!res.destroyed) {
            const chunk = await reader.read();
            if (chunk.done || !res.write(chunk.value)) break;
          }
          res.end();
          return;
        }
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405);
        res.end();
        return;
      }
      const asset = url.pathname.slice(1);
      if (
        /^editor\/vs\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9._-]+\.(js|css|ttf|woff2|svg)$/.test(
          asset,
        )
      ) {
        const file = await readFile("dist/public/" + asset).catch(() => null);
        if (!file) {
          res.writeHead(404);
          res.end();
          return;
        }
        const extension = asset.split(".").at(-1)!;
        res.writeHead(200, {
          "Content-Type": types[extension] || "application/octet-stream",
          "Cache-Control": "public, max-age=86400",
        });
        res.end(file);
        return;
      }
      const file = /^(?:app\.(?:css|js)|chunk-[\w-]+\.js|icon\.svg)$/.test(
        asset,
      )
        ? asset
        : "index.html";
      if (file === "index.html" && asset.includes(".")) {
        res.writeHead(404);
        res.end();
        return;
      }
      const content = await readFile("dist/public/" + file);
      res.writeHead(200, {
        "Content-Type": types[file.split(".").at(-1)!],
        "Cache-Control": file.startsWith("chunk-")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : content);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  server.listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log("PrepMate listening on port " + port),
  );
  const stopWorker = startLessonWorker(db);
  const stopMail = startMailWorker(db);
  const clean = setInterval(() => {
    void db
      .tx(async (q) => {
        await q.rows("DELETE FROM provider_flows WHERE expires<now()");
        await q.rows("DELETE FROM auth_flows WHERE expires<now()");
        await q.rows("DELETE FROM limits WHERE expires<now()");
        await q.rows("DELETE FROM sessions WHERE expires<now()");
        await q.rows(
          "DELETE FROM ai_dispatch WHERE created_at<now()-interval '7 days'",
        );
        await q.rows(
          "DELETE FROM usage_records WHERE created_at<now()-interval '365 days'",
        );
      })
      .catch(() => console.error("Scheduled cleanup failed"));
  }, 3600000);
  clean.unref();
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      clearInterval(clean);
      server.close(() => {
        void Promise.all([stopWorker(),stopMail()]).then(() => db.close());
      });
    });
}
