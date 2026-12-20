import { spawn, execFile } from "node:child_process";
import { randomUUID } from "node:crypto";

export const localEnabled = () => process.env.LOCAL_COMPILER === "1" && process.env.NODE_ENV !== "production";
const extended = process.env.LOCAL_COMPILER_EXTENDED === "1";
export const localLanguages = [
  {id:71,name:"Python (3.12)"},
  {id:54,name:"C++ (GCC, C++17)"},
  {id:50,name:"C (GCC, C17)"},
  {id:63,name:"JavaScript (Node.js)"},
  ...(extended ? [
    {id:62,name:"Java (17, Main class)"},
    {id:74,name:"TypeScript (Node.js)"},
    {id:68,name:"PHP (8.2)"},
  ] : []),
];
const commands = new Map([
  [71,"exec python3 -I source"],
  [63,"exec node source"],
  [62,"mv source Main.java; javac -J-Xmx128m -J-XX:ActiveProcessorCount=1 Main.java || exit 42; exec java -Xmx128m -XX:ActiveProcessorCount=1 -XX:-UsePerfData Main"],
  [74,"mv source main.ts; tsc --target es2020 --module commonjs --skipLibCheck main.ts || exit 42; exec node main.js"],
  [68,"exec php source"],
  [54,"g++ -std=c++17 -x c++ source -o program || exit 42; exec ./program"],
  [50,"gcc -std=c17 -x c source -o program || exit 42; exec ./program"],
]);
export async function localRun(source:string,language:number,stdin:string) {
  const cmd=commands.get(language);
  if(!localEnabled() || !cmd || !localLanguages.some(item => item.id === language)) throw Error("Local compiler disabled");
  const name="iq-"+randomUUID();
  // Only constant instructions enter the shell. Both user fields travel over stdin.
  const script='set -e; cd /work; read -r src; printf %s "$src" | base64 -d > source; base64 -d > input; exec < input; '+cmd;
  const child=spawn("docker",["run","--rm","--pull=never","--name",name,"-i",
    "--network=none","--read-only","--user=65534:65534","--cap-drop=ALL",
    "--security-opt=no-new-privileges","--memory=384m","--memory-swap=384m",
    "--cpus=1","--pids-limit=48","--ulimit","fsize=4194304:4194304",
    "--tmpfs","/work:rw,exec,nosuid,nodev,size=64m,mode=1777","-e","TMPDIR=/work",
    extended ? "interviewiq-local:extended" : "interviewiq-local:1","sh","-c",script]);
  let stdout="",stderr="",stop="";
  const abort=(reason:string)=>{
    if(stop) return;
    stop=reason;
    execFile("docker",["rm","-f",name],{timeout:4000},()=>{});
    child.kill("SIGKILL");
  };
  const timer=setTimeout(()=>abort("Time limit exceeded"),8000);
  child.stdout.on("data",chunk=>{if(!stop) stdout+=chunk; if(stdout.length>64000) abort("Output limit exceeded")});
  child.stderr.on("data",chunk=>{if(!stop) stderr+=chunk; if(stderr.length>64000) abort("Output limit exceeded")});
  child.stdin.on("error",()=>{});
  child.stdin.end(Buffer.from(source).toString("base64")+"\n"+Buffer.from(stdin).toString("base64"));
  const code=await new Promise<number|null>(resolve=>{
    child.once("error",()=>resolve(125));
    child.once("close",resolve);
  });
  clearTimeout(timer);
  const description=stop || (code===0?"Accepted":code===125?"Docker unavailable. Restart Docker Desktop and run npm run compiler.":code===42?"Compilation failed":"Runtime error");
  return {status:{id:!stop && code===0?3:11,description},stdout,stderr,compile_output:"",time:undefined,memory:undefined};
}
