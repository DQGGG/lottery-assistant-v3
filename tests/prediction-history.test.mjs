import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// fake localStorage
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.has(k) ? store.get(k) : null,
  setItem: (k, v) => { store.set(k, v); },
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const ph = await import("../assets/js/prediction-history.js");

beforeEach(() => store.clear());

test("record + list: 写入后能读出", () => {
  ph.record({ lottery: "ssq", targetIssue: "2026099", modelType: "test", topReds: [1, 2, 3, 4, 5, 6], topBlue: [7], K: { reds: 6, blue: 1 } });
  const r = ph.list("ssq");
  assert.equal(r.length, 1);
  assert.equal(r[0].lottery, "ssq");
  assert.equal(r[0].settled, false);
  assert.equal(r[0].redHit, null);
});

test("settle: 真号开奖后回填命中数", () => {
  ph.record({ lottery: "ssq", targetIssue: "2026099", modelType: "test", topReds: [1, 2, 3, 4, 5, 6], topBlue: [7], K: { reds: 6, blue: 1 } });
  ph.record({ lottery: "ssq", targetIssue: "2026100", modelType: "test", topReds: [10, 11, 12, 13, 14, 15], topBlue: [8], K: { reds: 6, blue: 1 } });

  const draws = [
    { issue: "2026099", reds: [1, 2, 3, 17, 19, 23], blue: 7 },  // 红中 3 + 蓝中
    { issue: "2026100", reds: [4, 5, 6, 7, 8, 9],   blue: 5 },   // 红 0 蓝 0
  ];
  const updated = ph.settle(draws, "ssq");
  assert.equal(updated, 2);
  const arr = ph.list("ssq");
  // list 是倒序：最新的（2026100）在前
  const r1 = arr.find((r) => r.targetIssue === "2026099");
  const r2 = arr.find((r) => r.targetIssue === "2026100");
  assert.equal(r1.redHit, 3);
  assert.equal(r1.blueHit, 1);
  assert.equal(r2.redHit, 0);
  assert.equal(r2.blueHit, 0);
});

test("settle: 跨年或期号跳号时按预测时最后一期匹配真实下一期（双色球/大乐透）", () => {
  ph.record({
    lottery: "ssq",
    sourceIssue: "2026153",
    targetIssue: "2026154", // 旧式简单递增无法处理跨年
    modelType: "test",
    topReds: [1, 2, 3, 4, 5, 6],
    topBlue: [7],
    K: { reds: 6, blue: 1 },
  });
  ph.record({
    lottery: "dlt",
    sourceIssue: "26153",
    targetIssue: "26154",
    modelType: "test",
    topReds: [1, 2, 3, 4, 5],
    topBlue: [7, 8],
    K: { reds: 5, blue: 2 },
  });
  ph.record({
    lottery: "ssq",
    sourceIssue: "2026142",
    targetIssue: "2026144", // 目标期号存在，但实际紧随其后的是 2026143
    modelType: "test",
    topReds: [1, 2, 3, 4, 5, 6],
    topBlue: [7],
    K: { reds: 6, blue: 1 },
  });

  const ssqUpdated = ph.settle([
    { issue: "2026142", reds: [1, 2, 3, 17, 19, 23], blue: 7 },
    { issue: "2026143", reds: [4, 5, 6, 17, 19, 23], blue: 7 },
    { issue: "2026144", reds: [4, 5, 6, 17, 19, 23], blue: 7 },
    { issue: "2026153", reds: [1, 2, 3, 17, 19, 23], blue: 7 },
    { issue: "2027001", reds: [4, 5, 6, 17, 19, 23], blue: 7 },
  ], "ssq");
  const dltUpdated = ph.settle([
    { issue: "26153", front: [1, 2, 3, 17, 19], back: [7, 8] },
    { issue: "27001", front: [4, 5, 6, 17, 19], back: [7, 8] },
  ], "dlt");

  assert.equal(ssqUpdated, 2);
  assert.equal(dltUpdated, 1);
  const ssqRecords = ph.list("ssq");
  const ssq = ssqRecords.find((record) => record.sourceIssue === "2026153");
  const skippedIssueSsq = ssqRecords.find((record) => record.sourceIssue === "2026142");
  const dlt = ph.list("dlt")[0];
  assert.equal(ssq.targetIssue, "2027001");
  assert.equal(ssq.settled, true);
  assert.equal(ssq.redHit, 3);
  assert.equal(ssq.blueHit, 1);
  assert.equal(skippedIssueSsq.targetIssue, "2026143");
  assert.equal(skippedIssueSsq.settled, true);
  assert.equal(dlt.targetIssue, "27001");
  assert.equal(dlt.settled, true);
  assert.equal(dlt.redHit, 2);
  assert.equal(dlt.blueHit, 2);
});

test("summary: 统计平均命中数", () => {
  ph.record({ lottery: "ssq", targetIssue: "001", modelType: "t", topReds: [1, 2, 3, 4, 5, 6], topBlue: [7], K: { reds: 6, blue: 1 } });
  ph.record({ lottery: "ssq", targetIssue: "002", modelType: "t", topReds: [1, 2, 3, 4, 5, 6], topBlue: [7], K: { reds: 6, blue: 1 } });
  const draws = [
    { issue: "001", reds: [1, 2, 7, 8, 9, 10], blue: 7 },     // 红 2 蓝 1
    { issue: "002", reds: [4, 5, 6, 11, 12, 13], blue: 8 },   // 红 3 蓝 0
  ];
  ph.settle(draws, "ssq");
  const s = ph.summary("ssq", { redExp: 1.09, redVar: 0.5, blueExp: 0.0625, blueVar: 0.06 });
  assert.equal(s.totalSettled, 2);
  assert.equal(s.avgRedHit, 2.5);
  assert.equal(s.avgBlueHit, 0.5);
  assert.ok(s.redDist.length > 0);
});

test("clear: 按彩种清", () => {
  ph.record({ lottery: "ssq", targetIssue: "001", modelType: "t", topReds: [1], topBlue: [1], K: { reds: 1, blue: 1 } });
  ph.record({ lottery: "dlt", targetIssue: "002", modelType: "t", topReds: [1], topBlue: [1], K: { reds: 1, blue: 1 } });
  ph.clear("ssq");
  assert.equal(ph.list("ssq").length, 0);
  assert.equal(ph.list("dlt").length, 1);
});


test("settle: source anchor 已超出数据窗口时仅按精确目标期号兼容结算", () => {
  ph.record({
    lottery: "dlt",
    sourceIssue: "26001",
    targetIssue: "26142",
    modelType: "legacy-window",
    topReds: [1, 2, 3, 4, 5],
    topBlue: [6, 7],
    K: { reds: 5, blue: 2 },
  });
  const updated = ph.settle([
    { issue: "26141", front: [1, 2, 3, 4, 5], back: [6, 7] },
    { issue: "26142", front: [1, 2, 3, 4, 5], back: [6, 7] },
  ], "dlt");
  assert.equal(updated, 1);
  const record = ph.list("dlt")[0];
  assert.equal(record.targetIssue, "26142");
  assert.equal(record.settled, true);
  assert.equal(record.redHit, 5);
  assert.equal(record.blueHit, 2);
});

test("settle: malformed draw rows are ignored without corrupting prediction records", () => {
  ph.record({
    lottery: "ssq",
    targetIssue: "2026143",
    modelType: "test",
    topReds: [1, 2, 3, 4, 5, 6],
    topBlue: [7],
    K: { reds: 6, blue: 1 },
  });
  const updated = ph.settle([
    { issue: "2026143", reds: [1, 2, 3, 4, 5, 5], blue: 7 },
  ], "ssq");
  assert.equal(updated, 0);
  assert.equal(ph.list("ssq")[0].settled, false);
});

test("settle: repeated reconciliation is idempotent for SSQ and DLT", () => {
  ph.record({
    lottery: "ssq", sourceIssue: "2026142", targetIssue: "2026143",
    modelType: "test", topReds: [1, 2, 3, 4, 5, 6], topBlue: [7],
    K: { reds: 6, blue: 1 },
  });
  ph.record({
    lottery: "dlt", sourceIssue: "26142", targetIssue: "26143",
    modelType: "test", topReds: [1, 2, 3, 4, 5], topBlue: [6, 7],
    K: { reds: 5, blue: 2 },
  });
  const ssqDraws = [
    { issue: "2026142", reds: [1, 2, 3, 17, 19, 23], blue: 7 },
    { issue: "2026143", reds: [1, 2, 3, 17, 19, 23], blue: 7 },
  ];
  const dltDraws = [
    { issue: "26142", front: [1, 2, 3, 17, 19], back: [6, 7] },
    { issue: "26143", front: [1, 2, 3, 17, 19], back: [6, 7] },
  ];
  assert.equal(ph.settle(ssqDraws, "ssq"), 1);
  assert.equal(ph.settle(dltDraws, "dlt"), 1);
  assert.equal(ph.settle(ssqDraws, "ssq"), 0);
  assert.equal(ph.settle(dltDraws, "dlt"), 0);
  assert.equal(ph.list("ssq")[0].settled, true);
  assert.equal(ph.list("dlt")[0].settled, true);
});


test("settle: local persistence failure is not reported as a successful settlement", () => {
  ph.record({
    lottery: "ssq", targetIssue: "2026143", modelType: "test",
    topReds: [1, 2, 3, 4, 5, 6], topBlue: [7],
    K: { reds: 6, blue: 1 },
  });
  const originalSetItem = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => { throw new Error("simulated storage failure"); };
  try {
    assert.equal(ph.settle([
      { issue: "2026143", reds: [1, 2, 3, 4, 5, 6], blue: 7 },
    ], "ssq"), 0);
  } finally {
    globalThis.localStorage.setItem = originalSetItem;
  }
  assert.equal(ph.list("ssq")[0].settled, false);
});
