import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const dir = await mkdtemp(join(tmpdir(), "iiq-browser-")),
  port = Number(process.env.TEST_PORT || 4381);
const origin = "http://localhost:" + port;
const server = spawn(process.execPath, ["dist/server.mjs"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    APP_ORIGIN: origin,
    DATA_DIR: dir,
  },
  stdio: "inherit",
});
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      ready = (await fetch(origin + "/api/v1/health")).ok;
    } catch {}
    if (ready) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(ready, "HTTP listener did not start");
  browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL });
  const page = await browser.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(origin);
  await page.getByRole("link", { name: "Get started", exact: true }).click();
  await page.getByLabel("Email address").fill(randomUUID() + "@example.test");
  await page
    .getByLabel("Password", { exact: false })
    .fill("browser-test-passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Full name").fill("Alex");
  await page.getByLabel("Target role").fill("Data analyst");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Save profile" }).click();
  await page.getByRole("link", { name: "Start practicing" }).click();
  await page.getByRole("button", { name: "Review setup" }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.locator(".answers button").first().click();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await page.getByText("Your response", { exact: true }).waitFor();
  await page.getByRole("button", { name: "End interview" }).click();
  await page.getByRole("heading", { name: "Your interview report" }).waitFor();
  await page.getByRole("link", { name: "See lessons" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).first().click();
  await page.locator(".answers button").first().click();
  await page.getByRole("button", { name: "Check answer" }).click();
  await page.getByRole("status").filter({ hasText: "Correct." }).waitFor();
  await page.getByRole("link", { name: "Try again" }).click();
  await page.getByRole("heading", { name: "Plan your interview" }).waitFor();
  await page.getByRole("link", { name: "SQL practice", exact: true }).click();
  await page.getByRole("button", { name: "Run query" }).click();
  await page.getByRole("cell", { name: "Engineering" }).waitFor();
  console.log("Chromium candidate journey passed.");
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const closed = new Promise(resolve => server.once("close", resolve));
    server.kill("SIGTERM");
    await closed;
  }
  await rm(dir, { recursive: true, force: true });
}
