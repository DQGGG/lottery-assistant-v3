import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => { store.set(key, value); },
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

const predictionHistory = await import("../assets/js/prediction-history.js");
const { renderTrackerPanel } = await import("../assets/js/prediction-tracker-ui.js");

beforeEach(() => store.clear());

test("预测追踪面板刷新时使用新传入的开奖数据完成结算", () => {
  predictionHistory.record({
    lottery: "ssq",
    targetIssue: "2026143",
    modelType: "test",
    topReds: [1, 2, 3, 4, 5, 6],
    topBlue: [7],
    K: { reds: 6, blue: 1 },
  });

  const container = {
    innerHTML: "",
    querySelectorAll: () => [],
  };
  const tracker = renderTrackerPanel(container, "ssq", []);

  assert.equal(predictionHistory.list("ssq")[0].settled, false);

  tracker.refresh([{
    issue: "2026143",
    reds: [1, 2, 3, 8, 9, 10],
    blue: 7,
  }]);

  const settled = predictionHistory.list("ssq")[0];
  assert.equal(settled.settled, true);
  assert.equal(settled.redHit, 3);
  assert.equal(settled.blueHit, 1);
  assert.match(container.innerHTML, /3\/6/);
});
