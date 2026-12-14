import test from "node:test";
import assert from "node:assert/strict";
import { parseTicketCandidates } from "../assets/js/purchase-center-domain.js";
import { transferPurchasedHistoryTickets } from "../assets/js/purchase-center.js";
import { evaluateTicketAgainstDraw } from "../assets/js/purchase-center-domain.js";
import { classifyHit as classifySsqHit } from "../assets/js/ssq-prize.js";
import { classifyHit as classifyDltHit } from "../assets/js/dlt-prize.js";

test("双色球：识别带分区符的号码并补齐前导零", () => {
  const result = parseTicketCandidates("ssq", "1 2 8 12 18 31 + 8");
  assert.equal(result.status, "ok");
  assert.equal(result.candidates[0].value, "01 02 08 12 18 31 + 08");
});

test("大乐透：识别空格和逗号混合输入", () => {
  const result = parseTicketCandidates("dlt", "3, 11 18，22 31 + 4 9");
  assert.equal(result.status, "ok");
  assert.equal(result.candidates[0].value, "03 11 18 22 31 + 04 09");
});

test("连续数字串只有唯一有效拆分时才自动识别", () => {
  const result = parseTicketCandidates("ssq", "01020304050607");
  assert.equal(result.status, "ok");
  assert.equal(result.candidates[0].value, "01 02 03 04 05 06 + 07");
});

test("连续数字串存在多个有效拆分时返回候选，不擅自选择", () => {
  const result = parseTicketCandidates("ssq", "05429319136");
  assert.equal(result.status, "ambiguous");
  assert.equal(result.candidates.length, 2);
});

test("拒绝超范围、重复或数量错误的号码", () => {
  assert.equal(parseTicketCandidates("ssq", "01 02 03 04 05 06 + 17").status, "invalid");
  assert.equal(parseTicketCandidates("dlt", "01 02 03 04 04 + 01 02").status, "invalid");
  assert.equal(parseTicketCandidates("ssq", "01 02 03 04 05 + 06").status, "invalid");
});

function mockStorage(seed) {
  const values = new Map(Object.entries(seed));
  globalThis.localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
  };
  return values;
}

test("转入购买中心：成功后只移除已购买号码并保留来源关联", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const values = mockStorage({
    [historyKey]: JSON.stringify([{
      id: 123, lottery: "ssq", savedAt: "2026-12-11T08:00:00.000Z",
      tickets: ["01 02 03 04 05 06 + 07", "02 03 04 05 06 07 + 08"],
      ticketIds: ["ticket-a", "ticket-b"], purchasedTicketIds: ["ticket-a"],
      ticketIssues: { "ticket-a": "2026123" },
      ticketPurchasedAt: { "ticket-a": "2026-12-10T15:00:00.000Z" },
    }]),
    [purchaseKey]: "[]",
  });
  const result = transferPurchasedHistoryTickets("ssq", () => 2);
  assert.equal(result.ok, true);
  assert.equal(result.count, 1);
  const purchases = JSON.parse(values.get(purchaseKey));
  assert.equal(purchases.length, 1);
  assert.equal(purchases[0].sourceHistory.ticketId, "ticket-a");
  assert.equal(purchases[0].issue, "2026123");
  assert.equal(purchases[0].date, "2026-12-10");
  const remaining = JSON.parse(values.get(historyKey));
  assert.deepEqual(remaining[0].ticketIds, ["ticket-b"]);
  assert.deepEqual(remaining[0].tickets, ["02 03 04 05 06 07 + 08"]);
});

test("选号历史转入成功后通知购买中心立即刷新全部记录", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  mockStorage({
    [historyKey]: JSON.stringify([{
      id: 654, lottery: "ssq", tickets: ["01 02 03 04 05 06 + 07"],
      ticketIds: ["ticket-refresh"], purchasedTicketIds: ["ticket-refresh"],
      ticketIssues: { "ticket-refresh": "2026123" },
    }]),
    [purchaseKey]: "[]",
  });
  const previousWindow = globalThis.window;
  const events = [];
  class TestCustomEvent {
    constructor(type, init) { this.type = type; this.detail = init?.detail; }
  }
  globalThis.window = {
    CustomEvent: TestCustomEvent,
    dispatchEvent(event) { events.push(event); return true; },
  };
  try {
    const result = transferPurchasedHistoryTickets("ssq", () => 2);
    assert.equal(result.ok, true);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "lottery-assistant:purchase-records-updated");
    assert.deepEqual(events[0].detail, { lottery: "ssq", source: "history-transfer" });
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test("转入取消时购买记录和选号历史均保持不变", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const originalHistory = JSON.stringify([{
    id: 456, lottery: "dlt", tickets: ["01 02 03 04 05 + 06 07"],
    ticketIds: ["ticket-c"], purchasedTicketIds: ["ticket-c"],
    ticketIssues: { "ticket-c": "26123" },
  }]);
  const values = mockStorage({ [historyKey]: originalHistory, [purchaseKey]: "[]" });
  const result = transferPurchasedHistoryTickets("dlt", () => null);
  assert.equal(result.ok, false);
  assert.equal(result.cancelled, true);
  assert.equal(values.get(historyKey), originalHistory);
  assert.equal(values.get(purchaseKey), "[]");
});

test("双色球：按命中规则计算奖级和官方单注奖金", () => {
  const result = evaluateTicketAgainstDraw("ssq", "01 02 03 04 05 06 + 07", {
    front: [1, 2, 3, 4, 5, 6],
    back: [7],
    prizes: [{ level: 1, amount: 5000000 }],
  }, classifySsqHit);
  assert.equal(result.status, "checked");
  assert.equal(result.level, 1);
  assert.equal(result.prizeLabel, "一等奖");
  assert.equal(result.unitPrizeAmount, 5000000);
});

test("大乐透：按命中规则计算奖级和官方单注奖金", () => {
  const draw = {
    front: [1, 2, 3, 4, 5],
    back: [6, 7],
    prizes: [{ label: "一等奖", amount: 12000000 }],
  };
  const result = evaluateTicketAgainstDraw("dlt", "01 02 03 04 05 + 06 07", draw, classifyDltHit);
  assert.equal(result.status, "checked");
  assert.equal(result.level, 1);
  assert.equal(result.prizeLabel, "一等奖");
  assert.equal(result.unitPrizeAmount, 12000000);
  const additional = evaluateTicketAgainstDraw("dlt", "01 02 03 04 05 + 06 07", draw, classifyDltHit, { additional: true });
  assert.equal(additional.unitPrizeAmount, 21600000);
});

test("未中奖号码返回零奖金", () => {
  const result = evaluateTicketAgainstDraw("ssq", "01 02 03 04 05 06 + 07", {
    front: [8, 9, 10, 11, 12, 13],
    back: [8],
    prizes: [],
  }, classifySsqHit);
  assert.equal(result.status, "checked");
  assert.equal(result.level, 0);
  assert.equal(result.prizeLabel, "未中奖");
  assert.equal(result.unitPrizeAmount, 0);
});

test("大乐透选号历史转入时保留追加投注标记", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const values = mockStorage({
    [historyKey]: JSON.stringify([{
      id: 789, lottery: "dlt", savedAt: "2026-12-11T08:00:00.000Z",
      tickets: ["01 02 03 04 05 + 06 07"],
      ticketIds: ["ticket-dlt-add"], purchasedTicketIds: ["ticket-dlt-add"],
      ticketIssues: { "ticket-dlt-add": "26123" },
    }]),
    [purchaseKey]: "[]",
  });
  const result = transferPurchasedHistoryTickets("dlt", () => 3, () => true);
  assert.equal(result.ok, true);
  const purchases = JSON.parse(values.get(purchaseKey));
  assert.equal(purchases[0].lines[0].additional, true);
});


test("purchase-center uses issue-specific seven-tier DLT rules from issue 26014", async () => {
  const { evaluateTicketAgainstDraw } = await import("../assets/js/purchase-center-domain.js");
  const { classifyHit } = await import("../assets/js/dlt-prize.js");
  const draw = { issue: "26141", front: [1, 2, 6, 18, 34], back: [8, 11], prizes: [
    { label: "一等奖", amount: 10000000 }, { label: "二等奖", amount: 143437 },
    { label: "三等奖", amount: 5000 }, { label: "四等奖", amount: 300 },
    { label: "五等奖", amount: 150 }, { label: "六等奖", amount: 15 },
    { label: "七等奖", amount: 5 },
  ]};
  const result = evaluateTicketAgainstDraw("dlt", "01 02 06 18 34 + 08 11", draw, classifyHit);
  assert.equal(result.level, 1);
  assert.equal(result.unitPrizeAmount, 10000000);
  assert.equal(classifyHit(5, 0, "26141"), 3);
  assert.equal(classifyHit(4, 2, "26141"), 3);
  assert.equal(classifyHit(3, 1, "26141"), 6);
  assert.equal(classifyHit(3, 0, "26141"), 7);
  assert.equal(classifyHit(5, 0, "26013"), 3);
});


test("转入前数据格式异常时停止操作且不覆盖原始记录", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const values = mockStorage({ [historyKey]: "{broken", [purchaseKey]: "[]" });
  const result = transferPurchasedHistoryTickets("ssq", () => 2);
  assert.equal(result.ok, false);
  assert.equal(values.get(historyKey), "{broken");
  assert.equal(values.get(purchaseKey), "[]");
});

test("已购买号码缺少期号时整批停止转入且不做部分写入", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const originalHistory = JSON.stringify([{
    id: 901, lottery: "ssq",
    tickets: ["01 02 03 04 05 06 + 07", "02 03 04 05 06 07 + 08"],
    ticketIds: ["ticket-has-issue", "ticket-no-issue"],
    purchasedTicketIds: ["ticket-has-issue", "ticket-no-issue"],
    ticketIssues: { "ticket-has-issue": "2026123" },
  }]);
  const values = mockStorage({ [historyKey]: originalHistory, [purchaseKey]: "[]" });
  const result = transferPurchasedHistoryTickets("ssq", () => 2);
  assert.equal(result.ok, false);
  assert.match(result.message, /购买期号/);
  assert.equal(values.get(historyKey), originalHistory);
  assert.equal(values.get(purchaseKey), "[]");
});

test("实际金额无效时不写入购买中心且保留选号历史", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const originalHistory = JSON.stringify([{
    id: 902, lottery: "dlt", tickets: ["01 02 03 04 05 + 06 07"],
    ticketIds: ["ticket-invalid-amount"], purchasedTicketIds: ["ticket-invalid-amount"],
    ticketIssues: { "ticket-invalid-amount": "26123" },
  }]);
  const values = mockStorage({ [historyKey]: originalHistory, [purchaseKey]: "[]" });
  const result = transferPurchasedHistoryTickets("dlt", () => 0);
  assert.equal(result.ok, false);
  assert.match(result.message, /金额必须大于 0/);
  assert.equal(values.get(historyKey), originalHistory);
  assert.equal(values.get(purchaseKey), "[]");
});

test("重复转入同一 ticketId 不新增购买记录且清理历史中的重复项", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const existingPurchase = {
    id: "purchase-existing", lottery: "ssq", issue: "2026123",
    sourceHistory: { batchId: 903, ticketId: "ticket-duplicate" },
    lines: [{ number: "01 02 03 04 05 06 + 07", multiplier: 1, amount: 2 }],
  };
  const values = mockStorage({
    [historyKey]: JSON.stringify([{
      id: 903, lottery: "ssq", tickets: ["01 02 03 04 05 06 + 07"],
      ticketIds: ["ticket-duplicate"], purchasedTicketIds: ["ticket-duplicate"],
      ticketIssues: { "ticket-duplicate": "2026123" },
    }]),
    [purchaseKey]: JSON.stringify([existingPurchase]),
  });
  const result = transferPurchasedHistoryTickets("ssq", () => 2);
  assert.equal(result.ok, true);
  assert.equal(result.count, 1);
  assert.deepEqual(JSON.parse(values.get(purchaseKey)), [existingPurchase]);
  assert.deepEqual(JSON.parse(values.get(historyKey)), []);
});

test("任一存储写入失败时回滚购买记录并保留原选号历史", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  for (const failAt of [1, 2]) {
    const originalHistory = JSON.stringify([{
      id: 904 + failAt, lottery: "ssq", tickets: ["01 02 03 04 05 06 + 07"],
      ticketIds: ["ticket-write-failure-" + failAt],
      purchasedTicketIds: ["ticket-write-failure-" + failAt],
      ticketIssues: { ["ticket-write-failure-" + failAt]: "2026123" },
    }]);
    const values = mockStorage({ [historyKey]: originalHistory, [purchaseKey]: "[]" });
    const storage = globalThis.localStorage;
    let writes = 0;
    storage.setItem = (key, value) => {
      writes += 1;
      if (writes === failAt) throw new Error("simulated quota/write failure");
      values.set(key, value);
    };
    const result = transferPurchasedHistoryTickets("ssq", () => 2);
    assert.equal(result.ok, false);
    assert.match(result.message, /保存失败/);
    assert.equal(values.get(historyKey), originalHistory);
    assert.equal(values.get(purchaseKey), "[]");
  }
});

test("回滚写入也失败时保留两边记录，重试可完成转入且不重复新增", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const originalHistory = JSON.stringify([{
    id: 905, lottery: "ssq", tickets: ["01 02 03 04 05 06 + 07"],
    ticketIds: ["ticket-rollback-recovery"],
    purchasedTicketIds: ["ticket-rollback-recovery"],
    ticketIssues: { "ticket-rollback-recovery": "2026123" },
  }]);
  const values = mockStorage({ [historyKey]: originalHistory, [purchaseKey]: "[]" });
  const storage = globalThis.localStorage;
  let writes = 0;
  storage.setItem = (key, value) => {
    writes += 1;
    if (writes === 2 || writes === 3) throw new Error("simulated repeated quota/write failure");
    values.set(key, value);
  };

  const firstAttempt = transferPurchasedHistoryTickets("ssq", () => 2);
  assert.equal(firstAttempt.ok, false);
  assert.equal(values.get(historyKey), originalHistory);
  const partiallySavedPurchases = JSON.parse(values.get(purchaseKey));
  assert.equal(partiallySavedPurchases.length, 1);
  assert.equal(partiallySavedPurchases[0].sourceHistory.ticketId, "ticket-rollback-recovery");

  storage.setItem = (key, value) => values.set(key, value);
  const retry = transferPurchasedHistoryTickets("ssq", () => 2);
  assert.equal(retry.ok, true);
  assert.equal(retry.count, 1);
  const finalPurchases = JSON.parse(values.get(purchaseKey));
  assert.equal(finalPurchases.length, 1);
  assert.equal(finalPurchases[0].sourceHistory.ticketId, "ticket-rollback-recovery");
  assert.deepEqual(JSON.parse(values.get(historyKey)), []);
});

test("号码数组与 ticketIds 数量不一致时停止转入并完整保留两边记录", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const originalHistory = JSON.stringify([{
    id: 906, lottery: "ssq",
    tickets: ["01 02 03 04 05 06 + 07", "02 03 04 05 06 07 + 08"],
    ticketIds: ["ticket-only-one"],
    purchasedTicketIds: ["ticket-only-one"],
    ticketIssues: { "ticket-only-one": "2026123" },
  }]);
  const values = mockStorage({ [historyKey]: originalHistory, [purchaseKey]: "[]" });
  let amountRequested = false;
  const result = transferPurchasedHistoryTickets("ssq", () => {
    amountRequested = true;
    return 2;
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /数量不一致/);
  assert.equal(amountRequested, false);
  assert.equal(values.get(historyKey), originalHistory);
  assert.equal(values.get(purchaseKey), "[]");
});

test("已购买编号无法对应到号码时停止转入并保留原始数据", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const originalHistory = JSON.stringify([{
    id: 907, lottery: "dlt",
    tickets: ["01 02 03 04 05 + 06 07"],
    ticketIds: ["ticket-real"],
    purchasedTicketIds: ["ticket-missing"],
    ticketIssues: { "ticket-missing": "26123" },
  }]);
  const values = mockStorage({ [historyKey]: originalHistory, [purchaseKey]: "[]" });
  const result = transferPurchasedHistoryTickets("dlt", () => 2);
  assert.equal(result.ok, false);
  assert.match(result.message, /找不到对应号码/);
  assert.equal(values.get(historyKey), originalHistory);
  assert.equal(values.get(purchaseKey), "[]");
});

test("未购买的旧版历史批次缺少 ticketIds 时不阻止其他有效号码转入", () => {
  const historyKey = "lottery-assistant-ticket-history-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const legacyBatch = {
    id: 908, lottery: "ssq",
    tickets: ["03 04 05 06 07 08 + 09"],
  };
  const purchasedBatch = {
    id: 909, lottery: "ssq",
    tickets: ["01 02 03 04 05 06 + 07"],
    ticketIds: ["ticket-valid"],
    purchasedTicketIds: ["ticket-valid"],
    ticketIssues: { "ticket-valid": "2026123" },
  };
  const values = mockStorage({
    [historyKey]: JSON.stringify([legacyBatch, purchasedBatch]),
    [purchaseKey]: "[]",
  });
  const result = transferPurchasedHistoryTickets("ssq", () => 2);
  assert.equal(result.ok, true);
  assert.equal(result.count, 1);
  const remaining = JSON.parse(values.get(historyKey));
  assert.deepEqual(remaining, [legacyBatch]);
  const purchases = JSON.parse(values.get(purchaseKey));
  assert.equal(purchases.length, 1);
  assert.equal(purchases[0].sourceHistory.ticketId, "ticket-valid");
});
