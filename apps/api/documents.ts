import { spawn } from "node:child_process";
import { Problem } from "../../packages/shared/types";
export async function worker(
  command: string,
  args: string[],
  input: Buffer | string,
  max = 256000,
) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["pipe", "pipe", "ignore"],
      env: { PATH: process.env.PATH, LANG: "C.UTF-8" },
    });
    let output = Buffer.alloc(0);
    const timer = setTimeout(() => child.kill("SIGKILL"), 5500);
    child.stdout.on("data", (b: Buffer) => {
      if (output.length + b.length > max) child.kill("SIGKILL");
      else output = Buffer.concat([output, b]);
    });
    child.once("error", () => {
      clearTimeout(timer);
      reject(
        new Problem(503, "The document or practice worker is unavailable."),
      );
    });
    child.stdin.on("error", () => {});
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0)
        reject(
          new Problem(
            422,
            "The worker could not process this input within its limits.",
          ),
        );
      else resolve(output.toString("utf8"));
    });
    child.stdin.end(input);
  });
}
export async function extract(filename: string, base64: string) {
  const data = Buffer.from(base64, "base64");
  if (!data.length || data.length > 2 * 1024 * 1024)
    throw new Problem(413, "Use a document under 2 MiB.");
  let body: string;
  if (/\.txt$/i.test(filename))
    body = new TextDecoder("utf-8", { fatal: true }).decode(data);
  else if (
    /\.pdf$/i.test(filename) &&
    data.subarray(0, 5).toString() === "%PDF-"
  )
    body = await worker(
      process.env.PDFTOTEXT || "pdftotext",
      ["-f", "1", "-l", "30", "-", "-"],
      data,
    );
  else if (/\.docx$/i.test(filename) && data.subarray(0, 2).toString() === "PK")
    body = await worker("python3", ["-I", "workers/docx.py"], data);
  else
    throw new Problem(400, "Upload a matching PDF, DOCX or UTF-8 text file.");
  body = body.replace(/\x00/g, "").trim();
  if (!body || body.length > 60000)
    throw new Problem(
      422,
      "Use a text-based document with up to 60,000 characters.",
    );
  return body;
}
