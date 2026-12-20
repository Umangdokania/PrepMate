import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
const env = process.env;
const present = (...keys) => keys.every(k=>Boolean(env[k]?.trim()));
const command = (name,args) => spawnSync(name,args,{stdio:"ignore",timeout:5000}).status===0;
const endpoint = (key,protocols=["http:","https:"])=>{
  try { return protocols.includes(new URL(env[key]).protocol); } catch { return false; }
};
const strict = process.argv.includes("--release");
let gaps=0;
function check(label,ok,required=false) {
  console.log((ok?"OK   ":required||strict?"GAP  ":"OPTIONAL ")+label);
  if (!ok && (required || strict)) gaps++;
}
console.log("Local prerequisites and configuration only. No credentials are printed or sent.");
check("Node 22.17+",Number(process.versions.node.split(".")[0])>22 || /^22\.(1[7-9]|[2-9]\d)\./.test(process.versions.node),true);
check("Python 3.11+ with SQLite",command("python3",["-I","-c","import sqlite3,sys;assert sys.version_info>=(3,11)"]),true);
check("Installed dependencies",existsSync("node_modules/@electric-sql/pglite") && existsSync("node_modules/react"),true);
check("PDF text extraction",command(env.PDFTOTEXT || "pdftotext",["-v"]));
check("Monaco editor assets",existsSync("vendor/monaco/vs/loader.js") || existsSync("dist/public/editor/vs/loader.js"));
check("Hosted authentication", endpoint("SUPABASE_URL", ["https:"]) && present("SUPABASE_PUBLISHABLE_KEY"));
const mailProvider=env.PREPMATE_MAIL_PROVIDER?.trim().toLowerCase() || "resend";
check("Candidate email sender configured for general delivery",
  ["brevo","resend"].includes(mailProvider) && present(mailProvider.toUpperCase()+"_API_KEY","PREPMATE_FROM") && !present("PREPMATE_TEST_EMAIL") &&
  !/@resend\.dev/i.test(env.PREPMATE_FROM) && /@[^@\s>]+\.[^@\s>]+>?$/.test(env.PREPMATE_FROM.trim()));
check("Hosted account deletion", present("SUPABASE_SERVICE_ROLE_KEY"));
check("Google sign-in selected",env.AUTH_OAUTH_PROVIDERS?.split(",").map(v=>v.trim().toLowerCase()).includes("google"));
check("Phone OTP selected",env.AUTH_PHONE_OTP==="true");
check("Judge0 endpoint",endpoint("JUDGE0_URL"));
check("Managed AI credentials or Ollama endpoint",["OPENAI","GEMINI","ANTHROPIC","GROQ","OPENROUTER","DEEPSEEK"].some(p=>present(p+"_API_KEY")) || endpoint("OLLAMA_URL"));
if (env.NODE_ENV !== "production" && !env.CREDENTIAL_KEY_CIPHERTEXT)
  check("Local BYOK encryption", present("BYOK_APPROVED_PROVIDERS") && Buffer.from(env.CREDENTIAL_KEY || "", "base64").length === 32);
check("Production BYOK allowlist and KMS configuration",present("BYOK_APPROVED_PROVIDERS","CREDENTIAL_KEY_CIPHERTEXT","AWS_KMS_KEY_ID") && command("aws",["--version"]));
check("Production mode and HTTPS origin",env.NODE_ENV==="production" && endpoint("APP_ORIGIN",["https:"]));
check("Network PostgreSQL",endpoint("DATABASE_URL",["postgresql:","postgres:"]));
check("Private SQL worker endpoint",endpoint("SQL_SERVICE_URL"));
console.log("Run acceptance tests separately to check connectivity and service behaviour.");
process.exitCode=gaps?1:0;
