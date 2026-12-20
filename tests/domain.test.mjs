import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const bundle = await build({
  stdin: {
    contents:
      "export * from './packages/evaluation/readiness';export * from './packages/interview-engine/planner';export * from './packages/interview-engine/workshop';export * from './packages/ai/usage';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
const { readiness, planTurn, revisionDays, reportFrom, estimateCost } =
  await import(
    "data:text/javascript;base64," +
      Buffer.from(bundle.outputFiles[0].contents).toString("base64")
  );
test("readiness withholds scores until the evidence threshold and normalizes assessed categories", () => {
  assert.equal(readiness("Engineer", []).score, null);
  const signals = [
    { category: "Technical", score: 80, session: "a" },
    { category: "Technical", score: 100, session: "b" },
    { category: "Communication", score: 60, session: "b" },
  ];
  const r = readiness("Software engineer", signals);
  assert.equal(r.coverage, 45);
  assert.equal(r.score, 80);
  assert.ok(r.missing.includes("coding"));
  const business = readiness("Product manager", signals);
  assert.equal(business.coverage, 45);
  assert.equal(business.score, 73);
});
test("planner rotates relevance, weakness, strength and retention while adapting difficulty", () => {
  const history = [
    { skill: "joins", score: 40, count: 2, last: "2024-01-01" },
    { skill: "charts", score: 85, count: 3, last: "2024-02-01" },
  ];
  assert.equal(
    planTurn([], ["finance"], undefined, 0, undefined).target,
    "finance",
  );
  assert.equal(
    planTurn(history, ["forecasts"], undefined, 0, 40).kind,
    "weakness",
  );
  assert.equal(
    planTurn(history, ["forecasts"], undefined, 1, 70).target,
    "forecasts",
  );
  assert.equal(planTurn(history, [], undefined, 3, 85).kind, "strength");
  assert.equal(planTurn(history, [], undefined, 4, 85).kind, "retention");
  assert.equal(planTurn(history, [], "custom", 0, 45).target, "custom");
});
test("revision intervals, skipped questions and optional cost rates", () => {
  assert.deepEqual([0, 40, 60, 75, 90].map(revisionDays), [1, 3, 7, 14, 30]);
  assert.equal(
    reportFrom(
      [{ question: { skill: "SQL" }, skipped: true, evaluation: null }],
      "rubric",
    ).score,
    null,
  );
  process.env.MODEL_BLENDED_USD_PER_MILLION = '{"Demo/unit":2}';
  assert.equal(estimateCost("Demo", "unit", 500000), 1);
  assert.equal(estimateCost("Demo", "other", 500000), null);
  delete process.env.MODEL_BLENDED_USD_PER_MILLION;
});
