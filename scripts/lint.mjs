import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
const problems = [];
function walk(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) {
      walk(file);
      continue;
    }
    if (!/\.tsx?$/.test(file) || file.endsWith(".d.ts")) continue;
    const source = ts.createSourceFile(
      file,
      fs.readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    function check(node) {
      if (
        node.kind === ts.SyntaxKind.AnyKeyword ||
        node.kind === ts.SyntaxKind.DebuggerStatement ||
        (ts.isCallExpression(node) &&
          node.expression.getText(source) === "eval")
      )
        problems.push(
          file + " " + source.getLineAndCharacterOfPosition(node.pos).line,
        );
      ts.forEachChild(node, check);
    }
    check(source);
  }
}
walk("apps");
walk("packages");
if (problems.length) {
  console.error(problems);
  process.exit(1);
}
console.log("Source lint passed (explicit any, debugger, eval).");
