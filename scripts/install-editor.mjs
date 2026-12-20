// Install pinned optional browser assets locally, without sending candidate source to a CDN.
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = await mkdtemp(join(tmpdir(), "iiq-monaco-"));
try {
  execFileSync(
    "npm",
    [
      "install",
      "--prefix",
      dir,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "monaco-editor@0.52.2",
    ],
    { stdio: "inherit" },
  );
  await mkdir("vendor/monaco", { recursive: true });
  await cp(join(dir, "node_modules/monaco-editor/min/vs"), "vendor/monaco/vs", {
    recursive: true,
  });
  await cp(
    join(dir, "node_modules/monaco-editor/LICENSE"),
    "vendor/monaco/LICENSE",
  );
  console.log(
    "Monaco assets installed. Rebuild the application to serve them.",
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
