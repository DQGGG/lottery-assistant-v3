import test from "node:test";
import assert from "node:assert/strict";
import {
  PURCHASE_STORAGE_KEY,
  PURCHASE_RECYCLE_BIN_KEY,
  movePurchaseLineToRecycleBin,
  readPurchaseRecycleBin,
  restorePurchaseRecycleItem,
  permanentlyDeletePurchaseRecycleItem,
} from "../assets/js/purchase-recycle-bin.js";

function mockStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  return { storage, values };
}

function purchaseRecord(overrides = {}) {
  return {
    id: "purchase-1",
    lottery: "ssq",
    issue: "2026143",
    date: "2026-12-14",
    source: "选号历史转入",
    status: "已核奖",
    checkedAt: "2026-12-14T10:00:00.000Z",
    drawSource: "官方 + 第三方",
    sourceHistory: { batchId: 77, ticketId: "ticket-77", method: "LSTM预测" },
    lines: [
      {
        number: "01 02 03 04 05 06 + 07",
        multiplier: 2,
        amount: 4,
        checkResult: { status: "checked", level: 1, prizeLabel: "一等奖", prizeAmount: 5000000 },
      },
      {
        number: "02 03 04 05 06 07 + 08",
        multiplier: 1,
        amount: 2,
        checkResult: { status: "checked", level: 0, prizeLabel: "未中奖", prizeAmount: 0 },
      },
    ],
    ...overrides,
  };
}

function seedStorage(records = [purchaseRecord()], recycle = []) {
  return mockStorage({
    [PURCHASE_STORAGE_KEY]: JSON.stringify(records),
    [PURCHASE_RECYCLE_BIN_KEY]: JSON.stringify(recycle),
  });
}

test("删除单注移入独立回收站，保留完整号码、核奖和来源信息", () => {
  const { storage } = seedStorage();
  const result = movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0,
    deletedAt: "2026-12-14T12:00:00.000Z", idFactory: () => "recycle-a",
  });
  assert.equal(result.ok, true);
  const active = JSON.parse(storage.getItem(PURCHASE_STORAGE_KEY));
  assert.equal(active.length, 1);
  assert.equal(active[0].lines.length, 1);
  assert.equal(active[0].lines[0].number, "02 03 04 05 06 07 + 08");
  const [item] = readPurchaseRecycleBin(storage);
  assert.equal(item.id, "recycle-a");
  assert.equal(item.lottery, "ssq");
  assert.equal(item.issue, "2026143");
  assert.equal(item.line.number, "01 02 03 04 05 06 + 07");
  assert.equal(item.line.multiplier, 2);
  assert.equal(item.line.amount, 4);
  assert.equal(item.line.checkResult.prizeAmount, 5000000);
  assert.deepEqual(item.recordSnapshot.sourceHistory, { batchId: 77, ticketId: "ticket-77", method: "LSTM预测" });
  assert.equal(item.recordSnapshot.drawSource, "官方 + 第三方");
});

test("删除最后一注后从活动购买记录移除，恢复时重建原记录", () => {
  const record = purchaseRecord({ lines: [purchaseRecord().lines[0]] });
  const { storage } = seedStorage([record]);
  const deleted = movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0, idFactory: () => "recycle-last",
  });
  assert.equal(deleted.ok, true);
  assert.deepEqual(JSON.parse(storage.getItem(PURCHASE_STORAGE_KEY)), []);
  const restored = restorePurchaseRecycleItem(storage, "recycle-last");
  assert.equal(restored.ok, true);
  const [recordAfter] = JSON.parse(storage.getItem(PURCHASE_STORAGE_KEY));
  assert.equal(recordAfter.id, "purchase-1");
  assert.equal(recordAfter.issue, "2026143");
  assert.equal(recordAfter.lines.length, 1);
  assert.equal(recordAfter.lines[0].number, "01 02 03 04 05 06 + 07");
  assert.equal(recordAfter.lines[0].__recycleBinId, undefined);
  assert.equal(recordAfter.sourceHistory.ticketId, "ticket-77");
  assert.deepEqual(readPurchaseRecycleBin(storage), []);
});

test("恢复到仍存在的原记录时按原位置插入，不覆盖其他号码和记录信息", () => {
  const { storage } = seedStorage();
  const deleted = movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0, idFactory: () => "recycle-index",
  });
  assert.equal(deleted.ok, true);
  const restored = restorePurchaseRecycleItem(storage, "recycle-index");
  assert.equal(restored.ok, true);
  const [record] = JSON.parse(storage.getItem(PURCHASE_STORAGE_KEY));
  assert.deepEqual(record.lines.map((line) => line.number), [
    "01 02 03 04 05 06 + 07",
    "02 03 04 05 06 07 + 08",
  ]);
  assert.equal(record.checkedAt, "2026-12-14T10:00:00.000Z");
  assert.equal(record.lines[0].__recycleBinId, undefined);
  assert.equal(record.sourceHistory.ticketId, "ticket-77");
  assert.deepEqual(readPurchaseRecycleBin(storage), []);
});

test("恢复时遇到同 ID 但彩种或期号冲突会停止，不覆盖任何记录", () => {
  const { storage } = seedStorage();
  movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0, idFactory: () => "recycle-conflict",
  });
  const active = JSON.parse(storage.getItem(PURCHASE_STORAGE_KEY));
  active[0].issue = "2026999";
  storage.setItem(PURCHASE_STORAGE_KEY, JSON.stringify(active));
  const beforeActive = storage.getItem(PURCHASE_STORAGE_KEY);
  const beforeRecycle = storage.getItem(PURCHASE_RECYCLE_BIN_KEY);
  const result = restorePurchaseRecycleItem(storage, "recycle-conflict");
  assert.equal(result.ok, false);
  assert.match(result.message, /无法安全恢复/);
  assert.equal(storage.getItem(PURCHASE_STORAGE_KEY), beforeActive);
  assert.equal(storage.getItem(PURCHASE_RECYCLE_BIN_KEY), beforeRecycle);
});

test("恢复操作在回收站写入失败后可重试且不会重复添加号码", () => {
  const { storage, values } = seedStorage([purchaseRecord({ lines: [purchaseRecord().lines[0]] })]);
  movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0, idFactory: () => "recycle-retry",
  });
  const originalSetItem = storage.setItem;
  let failed = false;
  storage.setItem = (key, value) => {
    if (key === PURCHASE_RECYCLE_BIN_KEY && !failed) {
      failed = true;
      throw new Error("simulated storage failure");
    }
    originalSetItem.call(storage, key, value);
  };
  const first = restorePurchaseRecycleItem(storage, "recycle-retry");
  assert.equal(first.ok, false);
  assert.equal(first.partial, true);
  storage.setItem = originalSetItem;
  const second = restorePurchaseRecycleItem(storage, "recycle-retry");
  assert.equal(second.ok, true);
  const [record] = JSON.parse(values.get(PURCHASE_STORAGE_KEY));
  assert.equal(record.lines.length, 1);
  assert.deepEqual(readPurchaseRecycleBin(storage), []);
});

test("永久删除只移除回收站副本，不改变活动购买记录", () => {
  const { storage } = seedStorage();
  movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0, idFactory: () => "recycle-permanent",
  });
  const beforeActive = storage.getItem(PURCHASE_STORAGE_KEY);
  const result = permanentlyDeletePurchaseRecycleItem(storage, "recycle-permanent");
  assert.equal(result.ok, true);
  assert.equal(storage.getItem(PURCHASE_STORAGE_KEY), beforeActive);
  assert.deepEqual(readPurchaseRecycleBin(storage), []);
});

test("删除时回收站写入失败会回滚临时标记并保留原购买记录", () => {
  const { storage, values } = seedStorage();
  const beforeActive = storage.getItem(PURCHASE_STORAGE_KEY);
  const originalSetItem = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === PURCHASE_RECYCLE_BIN_KEY) throw new Error("simulated quota failure");
    originalSetItem.call(storage, key, value);
  };
  const result = movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0, idFactory: () => "recycle-write-fail",
  });
  assert.equal(result.ok, false);
  assert.equal(storage.getItem(PURCHASE_STORAGE_KEY), beforeActive);
  assert.equal(values.has(PURCHASE_RECYCLE_BIN_KEY), true);
  assert.deepEqual(readPurchaseRecycleBin(storage), []);
});

test("删除最终提交失败时保留活动号码和回收站副本，恢复不会重复", () => {
  const { storage } = seedStorage();
  const originalSetItem = storage.setItem;
  let purchaseWrites = 0;
  storage.setItem = (key, value) => {
    if (key === PURCHASE_STORAGE_KEY) {
      purchaseWrites += 1;
      if (purchaseWrites === 2) throw new Error("simulated final write failure");
    }
    originalSetItem.call(storage, key, value);
  };
  const result = movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0, idFactory: () => "recycle-partial",
  });
  assert.equal(result.ok, false);
  assert.equal(result.partial, true);
  storage.setItem = originalSetItem;
  const restored = restorePurchaseRecycleItem(storage, "recycle-partial");
  assert.equal(restored.ok, true);
  const [record] = JSON.parse(storage.getItem(PURCHASE_STORAGE_KEY));
  assert.equal(record.lines.length, 2);
  assert.equal(record.lines.filter((line) => line.number === "01 02 03 04 05 06 + 07").length, 1);
});


test("恢复未核奖号码时将原已核奖记录调整为待核奖", () => {
  const original = purchaseRecord();
  original.lines[0] = { number: "01 02 03 04 05 06 + 07", multiplier: 1, amount: 2 };
  const { storage } = seedStorage([original]);
  movePurchaseLineToRecycleBin(storage, {
    lottery: "ssq", recordId: "purchase-1", lineIndex: 0, idFactory: () => "recycle-pending",
  });
  const active = JSON.parse(storage.getItem(PURCHASE_STORAGE_KEY));
  active[0].status = "已核奖";
  storage.setItem(PURCHASE_STORAGE_KEY, JSON.stringify(active));
  const result = restorePurchaseRecycleItem(storage, "recycle-pending");
  assert.equal(result.ok, true);
  const [record] = JSON.parse(storage.getItem(PURCHASE_STORAGE_KEY));
  assert.equal(record.status, "待核奖");
  assert.equal(record.lines.length, 2);
});
