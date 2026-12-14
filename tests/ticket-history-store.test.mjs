import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const HISTORY_KEY = "lottery-assistant-ticket-history-v1";
const store = new Map();
let failWrites = false;

globalThis.localStorage = {
  getItem: (key) => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => {
    if (failWrites) throw new Error("storage unavailable");
    store.set(key, value);
  },
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

const { saveTicketHistoryBatch } = await import("../assets/js/ticket-history-store.js");

beforeEach(() => {
  store.clear();
  failWrites = false;
});

test("保存生成器批次时保留旧记录和原有字段结构", () => {
  const oldRecord = {
    id: 123,
    lottery: "dlt",
    savedAt: "2026-01-01T00:00:00.000Z",
    source: "LSTM预测",
    targetIssue: "26001",
    tickets: ["01 02 03 04 05 + 06 07"],
    ticketIds: ["123-0-old"],
    purchasedTicketIds: ["123-0-old"],
  };
  store.set(HISTORY_KEY, JSON.stringify([oldRecord]));

  assert.equal(saveTicketHistoryBatch({
    lottery: "ssq",
    source: "生成器推荐",
    tickets: ["01 02 03 04 05 06 + 07"],
  }), true);

  const history = JSON.parse(store.get(HISTORY_KEY));
  assert.equal(history.length, 2);
  assert.deepEqual(history[1], oldRecord);
  assert.equal(history[0].lottery, "ssq");
  assert.equal(history[0].source, "生成器推荐");
  assert.deepEqual(history[0].tickets, ["01 02 03 04 05 06 + 07"]);
  assert.equal("targetIssue" in history[0], false);
  assert.equal("ticketIds" in history[0], false);
});

test("保存 LSTM 批次时保留目标期号字段", () => {
  assert.equal(saveTicketHistoryBatch({
    lottery: "dlt",
    source: "LSTM预测",
    targetIssue: 26144,
    tickets: ["01 02 03 04 05 + 06 07"],
  }), true);

  const [batch] = JSON.parse(store.get(HISTORY_KEY));
  assert.equal(batch.lottery, "dlt");
  assert.equal(batch.source, "LSTM预测");
  assert.equal(batch.targetIssue, "26144");
  assert.deepEqual(batch.tickets, ["01 02 03 04 05 + 06 07"]);
});

test("空号码、无效彩种或无效来源不会写入历史", () => {
  assert.equal(saveTicketHistoryBatch({ lottery: "ssq", source: "生成器推荐", tickets: [] }), false);
  assert.equal(saveTicketHistoryBatch({ lottery: "other", source: "生成器推荐", tickets: ["x"] }), false);
  assert.equal(saveTicketHistoryBatch({ lottery: "ssq", source: "unknown", tickets: ["x"] }), false);
  assert.equal(store.has(HISTORY_KEY), false);
});

test("历史数据格式异常或存储写入失败时返回 false 且不覆盖旧数据", () => {
  store.set(HISTORY_KEY, JSON.stringify({ invalid: true }));
  assert.equal(saveTicketHistoryBatch({
    lottery: "ssq", source: "生成器推荐", tickets: ["01 02 03 04 05 06 + 07"],
  }), false);
  assert.equal(store.get(HISTORY_KEY), JSON.stringify({ invalid: true }));

  store.delete(HISTORY_KEY);
  failWrites = true;
  assert.equal(saveTicketHistoryBatch({
    lottery: "dlt", source: "LSTM预测", targetIssue: "26144",
    tickets: ["01 02 03 04 05 + 06 07"],
  }), false);
  assert.equal(store.has(HISTORY_KEY), false);
});
