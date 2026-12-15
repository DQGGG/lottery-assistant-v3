import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as predictionHistory from "../assets/js/prediction-history.js";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => store.set(key, value),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

async function loadDraws(path) {
  const source = await readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");
  return JSON.parse(source).draws;
}

function assertUniqueIncreasingIssues(draws, label) {
  const issues = draws.map((draw) => String(draw.issue));
  assert.ok(issues.length > 1000, label + " historical dataset should be substantial");
  assert.equal(new Set(issues).size, issues.length, label + " issue numbers must be unique");
  for (let index = 1; index < issues.length; index += 1) {
    assert.ok(issues[index - 1].localeCompare(issues[index]) < 0,
      label + " issue sequence must be strictly increasing at " + issues[index]);
  }
}

test("full historical SSQ dataset: validate sequence and next-draw settlement", async () => {
  store.clear();
  const draws = await loadDraws("../data/draws.json");
  assertUniqueIncreasingIssues(draws, "SSQ");
  for (const index of [0, Math.floor(draws.length / 2), draws.length - 2]) {
    const source = draws[index];
    const next = draws[index + 1];
    predictionHistory.record({
      lottery: "ssq",
      sourceIssue: String(source.issue),
      targetIssue: String(source.issue),
      modelType: "dataset-integrity-test",
      topReds: [...next.reds],
      topBlue: [next.blue],
      K: { reds: 6, blue: 1 },
    });
  }
  assert.equal(predictionHistory.settle(draws, "ssq"), 3);
  const records = predictionHistory.list("ssq");
  assert.equal(records.length, 3);
  for (const record of records) {
    assert.equal(record.settled, true);
    const sourceIndex = draws.findIndex((draw) => String(draw.issue) === record.sourceIssue);
    assert.equal(record.targetIssue, String(draws[sourceIndex + 1].issue));
    assert.equal(record.redHit, 6);
    assert.equal(record.blueHit, 1);
  }
});

test("full historical DLT dataset: validate sequence and next-draw settlement", async () => {
  store.clear();
  const draws = await loadDraws("../data/dlt-draws.json");
  assertUniqueIncreasingIssues(draws, "DLT");
  for (const index of [0, Math.floor(draws.length / 2), draws.length - 2]) {
    const source = draws[index];
    const next = draws[index + 1];
    predictionHistory.record({
      lottery: "dlt",
      sourceIssue: String(source.issue),
      targetIssue: String(source.issue),
      modelType: "dataset-integrity-test",
      topReds: [...next.front],
      topBlue: [...next.back],
      K: { reds: 5, blue: 2 },
    });
  }
  assert.equal(predictionHistory.settle(draws, "dlt"), 3);
  const records = predictionHistory.list("dlt");
  assert.equal(records.length, 3);
  for (const record of records) {
    assert.equal(record.settled, true);
    assert.ok(draws.some((draw) => String(draw.issue) === record.targetIssue));
    assert.equal(record.redHit, 5);
    assert.equal(record.blueHit, 2);
  }
});
