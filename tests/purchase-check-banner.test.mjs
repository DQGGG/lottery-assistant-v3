import test from "node:test";
import assert from "node:assert/strict";
import {
  CHECK_BANNER_KEY,
  buildPurchaseCheckNotice,
  readPurchaseCheckNotice,
  savePurchaseCheckNotice,
  acknowledgePurchaseCheckNotice,
} from "../assets/js/purchase-check-banner.js";

function createStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test("双色球中奖提示汇总同一期多条本机购买记录的中奖注数", () => {
  const records = [
    { lottery: "ssq", issue: "2026143", lines: [
      { checkResult: { status: "checked", level: 2 } },
      { checkResult: { status: "checked", level: 0 } },
    ] },
    { lottery: "ssq", issue: 2026143, lines: [
      { checkResult: { status: "checked", level: 5 } },
    ] },
    { lottery: "dlt", issue: "2026143", lines: [
      { checkResult: { status: "checked", level: 1 } },
    ] },
  ];
  assert.deepEqual(buildPurchaseCheckNotice(records, "ssq", "2026143"), {
    lottery: "ssq", issue: "2026143", winningCount: 2,
  });
});

test("大乐透无中奖时保存可持续读取的核对完成提示", () => {
  const storage = createStorage();
  const records = [{ lottery: "dlt", issue: "26143", lines: [
    { checkResult: { status: "checked", level: 0 } },
  ] }];
  assert.equal(savePurchaseCheckNotice(storage, records, "dlt", "26143"), true);
  assert.deepEqual(readPurchaseCheckNotice(storage), {
    lottery: "dlt", issue: "26143", winningCount: 0,
  });
  assert.equal(JSON.parse(storage.getItem(CHECK_BANNER_KEY)).winningCount, 0);
});

test("确认我知道了只清除提示，不改动购买记录", () => {
  const storage = createStorage();
  const purchases = JSON.stringify([{ id: "purchase-1", lottery: "ssq", issue: "2026143" }]);
  storage.setItem("lottery-assistant-v3-purchase-center-v1", purchases);
  savePurchaseCheckNotice(storage, [{ lottery: "ssq", issue: "2026143", lines: [] }], "ssq", "2026143");
  assert.equal(acknowledgePurchaseCheckNotice(storage), true);
  assert.equal(readPurchaseCheckNotice(storage), null);
  assert.equal(storage.getItem("lottery-assistant-v3-purchase-center-v1"), purchases);
});

test("新一期核对结果会替换旧提示；损坏提示数据安全回退为空", () => {
  const storage = createStorage();
  savePurchaseCheckNotice(storage, [], "ssq", "2026142");
  savePurchaseCheckNotice(storage, [], "ssq", "2026143");
  assert.equal(readPurchaseCheckNotice(storage).issue, "2026143");
  storage.setItem(CHECK_BANNER_KEY, "{broken");
  assert.equal(readPurchaseCheckNotice(storage), null);
});

test("无法读取购买记录时不生成提示", () => {
  const storage = createStorage();
  assert.equal(savePurchaseCheckNotice(storage, null, "ssq", "2026143"), false);
  assert.equal(readPurchaseCheckNotice(storage), null);
});
