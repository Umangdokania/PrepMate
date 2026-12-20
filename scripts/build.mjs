import { build } from "esbuild";
import { mkdir, copyFile, rm, cp, access } from "node:fs/promises";
await rm("dist", { recursive: true, force: true });
await mkdir("dist/public", { recursive: true });
await build({
  entryPoints: ["apps/web/main.tsx"],
  bundle: true,
  outdir: "dist/public",
  entryNames: "app",
  chunkNames: "chunk-[hash]",
  minify: true,
  splitting: true,
  format: "esm",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
});
await copyFile("apps/web/index.html", "dist/public/index.html");
await copyFile("apps/web/icon.svg", "dist/public/icon.svg");
await build({
  entryPoints: [
    "apps/api/server.ts",
    "apps/api/api.ts",
    "apps/api/jobs.ts",
    "apps/api/mail.ts",
    "packages/database/store.ts",
  ],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outdir: "dist",
  entryNames: "[name]",
  outExtension: { ".js": ".mjs" },
  packages: "external",
});

if (
  await access("vendor/monaco/vs/loader.js").then(
    () => true,
    () => false,
  )
)
  await cp("vendor/monaco", "dist/public/editor", { recursive: true });
