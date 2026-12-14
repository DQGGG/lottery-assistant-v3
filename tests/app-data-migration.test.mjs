import test from "node:test";
import assert from "node:assert/strict";
import { encodeBackupValue, decodeBackupValue, createAppDataBackup, importAppDataBackup } from "../assets/js/app-data-migration.js";

test("backup codec preserves typed arrays and binary buffers", () => {
  const input = {
    bytes: new Uint8Array([0, 1, 127, 255]),
    floats: new Float32Array([0.25, -1.5, 42]),
    integers: new Int16Array([-10, 0, 10]),
    buffer: new Uint8Array([8, 9, 10]).buffer,
    view: new DataView(new Uint8Array([4, 5, 6]).buffer),
    createdAt: new Date("2026-12-13T00:00:00.000Z"),
    nested: [{ values: new Uint16Array([100, 200]) }],
  };

  const restored = decodeBackupValue(encodeBackupValue(input));
  assert.deepEqual(Array.from(restored.bytes), Array.from(input.bytes));
  assert.deepEqual(Array.from(restored.floats), Array.from(input.floats));
  assert.deepEqual(Array.from(restored.integers), Array.from(input.integers));
  assert.deepEqual(Array.from(new Uint8Array(restored.buffer)), [8, 9, 10]);
  assert.deepEqual(Array.from(new Uint8Array(restored.view.buffer)), [4, 5, 6]);
  assert.equal(restored.createdAt.toISOString(), input.createdAt.toISOString());
  assert.deepEqual(Array.from(restored.nested[0].values), [100, 200]);
});

test("backup codec leaves ordinary JSON values unchanged", () => {
  const input = { issue: "2026123", count: 3, flags: [true, false], empty: null };
  assert.deepEqual(decodeBackupValue(encodeBackupValue(input)), input);
});


test("app backup includes SSQ and DLT refresh cache and scheduling state", async () => {
  const values = new Map([
    ["lottery-assistant-v3-ssq-auto-refresh-at", "1765000000000"],
    ["lottery-assistant-v3-ssq-refresh-cache", JSON.stringify({ issue: "2026123", savedAt: 1765000000000 })],
    ["lottery-assistant-v3-dlt-auto-refresh-at", "1765000001000"],
    ["lottery-assistant-v3-dlt-refresh-cache", JSON.stringify({ issue: "26123", savedAt: 1765000001000 })],
  ]);
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
  };
  try {
    const { createAppDataBackup } = await import("../assets/js/app-data-migration.js");
    const backup = await createAppDataBackup();
    for (const [key, value] of values) assert.equal(backup.localStorage[key], value);
  } finally {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  }
});


test("app backup includes the purchase recycle-bin storage item", async () => {
  const recycleKey = "lottery-assistant-v3-purchase-recycle-bin-v1";
  const recycleRaw = JSON.stringify([{ id: "recycle-backup-1", lottery: "ssq" }]);
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem(key) { return key === recycleKey ? recycleRaw : null; },
  };
  try {
    const backup = await createAppDataBackup();
    assert.equal(backup.localStorage[recycleKey], recycleRaw);
  } finally {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  }
});

test("backup import merges recycle-bin entries by ID but never overwrites active purchase records", async () => {
  const recycleKey = "lottery-assistant-v3-purchase-recycle-bin-v1";
  const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
  const currentItem = { id: "recycle-current", lottery: "ssq", line: { number: "01 02" } };
  const backupItem = { id: "recycle-from-backup", lottery: "dlt", line: { number: "03 04" } };
  const originalPurchases = JSON.stringify([{ id: "current-purchase", lines: [{ number: "05 06" }] }]);
  const values = new Map([
    [recycleKey, JSON.stringify([currentItem])],
    [purchaseKey, originalPurchases],
  ]);
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  const backup = {
    format: "lottery-assistant-backup",
    version: 1,
    localStorage: {
      [recycleKey]: JSON.stringify([
        { id: "recycle-current", lottery: "ssq", line: { number: "overwritten attempt" } },
        backupItem,
      ]),
      [purchaseKey]: JSON.stringify([{ id: "old-purchase", lines: [] }]),
    },
    models: [],
  };
  const raw = JSON.stringify(backup);
  try {
    const result = await importAppDataBackup({ size: raw.length, text: async () => raw });
    assert.equal(result.importedStorage, 1);
    assert.equal(result.skippedStorage, 1);
    assert.deepEqual(JSON.parse(values.get(recycleKey)), [currentItem, backupItem]);
    assert.equal(values.get(purchaseKey), originalPurchases);
  } finally {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  }
});

test("backup import rolls back a merged recycle bin if a later model import fails", async () => {
  const recycleKey = "lottery-assistant-v3-purchase-recycle-bin-v1";
  const originalRecycle = JSON.stringify([{ id: "recycle-existing", lottery: "ssq" }]);
  const values = new Map([[recycleKey, originalRecycle]]);
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  const backup = {
    format: "lottery-assistant-backup",
    version: 1,
    localStorage: {
      [recycleKey]: JSON.stringify([
        { id: "recycle-existing" },
        { id: "recycle-added", lottery: "dlt" },
      ]),
    },
    models: [{ key: "model-that-will-fail", type: "test", data: [] }],
  };
  const raw = JSON.stringify(backup);
  try {
    await assert.rejects(
      importAppDataBackup({ size: raw.length, text: async () => raw }),
    );
    assert.equal(values.get(recycleKey), originalRecycle);
  } finally {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  }
});
