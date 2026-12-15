import test from "node:test";
import assert from "node:assert/strict";
import { groupPendingPurchaseRecords, checkPendingPurchaseRecords } from "../assets/js/purchase-check-batch.js";

test("pending purchase checks group records by lottery and issue", () => {
  const groups = groupPendingPurchaseRecords([
    { id: "a", lottery: "ssq", issue: "2026143", status: "待开奖" },
    { id: "b", lottery: "ssq", issue: 2026143, status: "待核奖" },
    { id: "c", lottery: "dlt", issue: "26143", status: "待开奖" },
    { id: "d", lottery: "ssq", issue: "2026144", status: "已核奖" },
    { id: "e", lottery: "ssq", issue: "", status: "待开奖" },
  ], "ssq");
  assert.deepEqual(groups, [
    { issue: "2026143", recordIds: ["a", "b"] },
  ]);
});

test("automatic checks fetch each issue once and reuse its draw for all records", async () => {
  const records = [
    { id: "a", lottery: "ssq", issue: "2026143", status: "待开奖" },
    { id: "b", lottery: "ssq", issue: "2026143", status: "待核奖" },
    { id: "c", lottery: "ssq", issue: "2026144", status: "待开奖" },
  ];
  const fetches = [];
  const checked = [];
  const result = await checkPendingPurchaseRecords(
    records,
    "ssq",
    async (_lottery, issue) => {
      fetches.push(issue);
      return { issue, verified: true };
    },
    async (id, draw) => checked.push([id, draw.issue]),
  );
  assert.deepEqual(fetches, ["2026143", "2026144"]);
  assert.deepEqual(checked, [["a", "2026143"], ["b", "2026143"], ["c", "2026144"]]);
  assert.deepEqual(result, { issuesChecked: 2, recordsChecked: 3, failedIssues: 0 });
});

test("one issue failure preserves continuation for other issues", async () => {
  const errors = [];
  const checked = [];
  const result = await checkPendingPurchaseRecords(
    [
      { id: "a", lottery: "dlt", issue: "26142", status: "待开奖" },
      { id: "b", lottery: "dlt", issue: "26143", status: "待核奖" },
    ],
    "dlt",
    async (_lottery, issue) => {
      if (issue === "26142") throw new Error("source unavailable");
      return { issue, verified: true };
    },
    async (id, draw) => checked.push([id, draw.issue]),
    (failure) => errors.push(failure.issue),
  );
  assert.deepEqual(errors, ["26142"]);
  assert.deepEqual(checked, [["b", "26143"]]);
  assert.deepEqual(result, { issuesChecked: 1, recordsChecked: 1, failedIssues: 1 });
});
