import {execFileSync} from "node:child_process";
import {build} from "esbuild";
import {strict as assert} from "node:assert";
execFileSync("docker",["build","-t","interviewiq-local:1","-"],{stdio:["pipe","inherit","inherit"],input:
  "FROM python:3.12-slim-bookworm\nRUN apt-get update && apt-get install -y --no-install-recommends g++ nodejs && rm -rf /var/lib/apt/lists/*\n"});
process.env.LOCAL_COMPILER="1";
const extended = process.argv.includes("--extended");
process.env.LOCAL_COMPILER_EXTENDED = extended ? "1" : "0";
if (extended) {
  execFileSync("docker", ["build", "-t", "interviewiq-local:extended", "-"], {
    stdio: ["pipe", "inherit", "inherit"],
    input: `FROM interviewiq-local:1
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-17-jdk-headless node-typescript php-cli && rm -rf /var/lib/apt/lists/*
`,
  });
}
const result=await build({entryPoints:["apps/api/local-runner.ts"],platform:"node",format:"esm",bundle:true,write:false});
const {localRun}=await import("data:text/javascript;base64,"+Buffer.from(result.outputFiles[0].contents).toString("base64"));
const checks = [[71,"print(int(input())+1)"],[54,"#include <iostream>\nint main(){std::cout<<42;}"],[50,'#include <stdio.h>\nint main(){puts("42");}'],[63,"console.log(42)"]];
if (extended) checks.push(
  [62, "public class Main { public static void main(String[] args) { System.out.println(42); } }"],
  [74, "const result: number = 42; console.log(result);"],
  [68, "<?php echo 42;"],
);
for (const [id,src] of checks) {
 const run=await localRun(src,id,"41\n");
 assert.equal(run.stdout.trim(),"42",run.status.description+" "+run.stderr);
}
console.log("All selected language checks passed. Starting PrepMate…");
await import("../dist/server.mjs");
