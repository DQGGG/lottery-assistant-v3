export const PURCHASE_STORAGE_KEY = "lottery-assistant-v3-purchase-center-v1";
export const PURCHASE_RECYCLE_BIN_KEY = "lottery-assistant-v3-purchase-recycle-bin-v1";

function readArray(storage, key) {
  let raw;
  try {
    raw = storage.getItem(key);
    if (raw === null) return { ok: true, raw: null, value: [] };
    const value = JSON.parse(raw);
    return Array.isArray(value)
      ? { ok: true, raw, value }
      : { ok: false, raw, value: null };
  } catch (_) {
    return { ok: false, raw: null, value: null };
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function makeId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  return "recycle-" + Date.now() + "-" + Math.random().toString(36).slice(2, 12);
}

function restoreRaw(storage, key, raw) {
  if (raw === null) storage.removeItem(key);
  else storage.setItem(key, raw);
}

function synchronizeRestoredRecordStatus(record) {
  const lines = Array.isArray(record.lines) ? record.lines : [];
  if (!lines.length) return;
  const allChecked = lines.every((line) => line.checkResult?.status === "checked");
  if (!allChecked) {
    if (record.status === "已核奖") record.status = "待核奖";
    return;
  }
  const prizePending = lines.some((line) =>
    Number(line.checkResult?.level) > 0 && line.checkResult?.prizeAmount === null);
  record.status = prizePending ? "待核奖" : "已核奖";
}

function validRecycleItems(items) {
  return Array.isArray(items) && items.every((item) =>
    item && typeof item.id === "string" && item.id &&
    (item.lottery === "ssq" || item.lottery === "dlt"));
}

export function readPurchaseRecycleBin(storage = globalThis.localStorage) {
  const result = readArray(storage, PURCHASE_RECYCLE_BIN_KEY);
  return result.ok && validRecycleItems(result.value) ? result.value : null;
}

export function movePurchaseLineToRecycleBin(storage, {
  lottery,
  recordId,
  lineIndex,
  deletedAt = new Date().toISOString(),
  idFactory = makeId,
}) {
  const active = readArray(storage, PURCHASE_STORAGE_KEY);
  const recycle = readArray(storage, PURCHASE_RECYCLE_BIN_KEY);
  if (!active.ok || !recycle.ok || !validRecycleItems(recycle.value)) {
    return { ok: false, message: "购买记录或回收站数据格式异常，已停止删除以保护原数据。" };
  }

  const record = active.value.find((item) => item.id === recordId && item.lottery === lottery);
  if (!record || typeof record.id !== "string" || !Array.isArray(record.lines) ||
      !Number.isInteger(lineIndex) || lineIndex < 0 || lineIndex >= record.lines.length ||
      !record.lines[lineIndex] || typeof record.lines[lineIndex] !== "object") {
    return { ok: false, message: "找不到有效的购买号码，记录未改变。" };
  }

  const id = idFactory();
  if (typeof id !== "string" || !id) {
    return { ok: false, message: "无法生成回收站编号，未执行删除。" };
  }
  if (recycle.value.some((item) => item?.id === id)) {
    return { ok: false, message: "回收站编号冲突，未执行删除，请重试。" };
  }
  const line = clone(record.lines[lineIndex]);
  delete line.__recycleBinId;
  const recordSnapshot = clone(record);
  recordSnapshot.lines = [line];
  const recycleItem = {
    id,
    lottery,
    recordId,
    issue: String(record.issue || ""),
    originalLineIndex: lineIndex,
    deletedAt,
    line,
    recordSnapshot,
  };

  // Mark the still-active line first. If the final removal write fails, restore
  // can recognize this marker and will not append a duplicate line.
  record.lines[lineIndex].__recycleBinId = id;
  try {
    storage.setItem(PURCHASE_STORAGE_KEY, JSON.stringify(active.value));
  } catch (_) {
    return { ok: false, message: "删除准备保存失败，原购买记录已保留。" };
  }

  try {
    storage.setItem(PURCHASE_RECYCLE_BIN_KEY, JSON.stringify([...recycle.value, recycleItem]));
  } catch (_) {
    try { restoreRaw(storage, PURCHASE_STORAGE_KEY, active.raw); } catch (_) {}
    return { ok: false, message: "回收站保存失败，原购买记录已保留，未完成删除。" };
  }

  record.lines.splice(lineIndex, 1);
  const nextActive = record.lines.length
    ? active.value
    : active.value.filter((item) => !(item.id === recordId && item.lottery === lottery));
  try {
    storage.setItem(PURCHASE_STORAGE_KEY, JSON.stringify(nextActive));
  } catch (_) {
    return {
      ok: false,
      partial: true,
      itemId: id,
      message: "删除尚未完成，号码仍保留在购买记录中，回收站也已留存副本；请在回收站执行恢复后再重试。",
    };
  }

  return { ok: true, item: recycleItem };
}

export function restorePurchaseRecycleItem(storage, itemId) {
  const active = readArray(storage, PURCHASE_STORAGE_KEY);
  const recycle = readArray(storage, PURCHASE_RECYCLE_BIN_KEY);
  if (!active.ok || !recycle.ok || !validRecycleItems(recycle.value)) {
    return { ok: false, message: "购买记录或回收站数据格式异常，未执行恢复。" };
  }
  const recycleItem = recycle.value.find((item) => item.id === itemId);
  if (!recycleItem || !recycleItem.recordSnapshot || !recycleItem.line ||
      typeof recycleItem.line !== "object" ||
      recycleItem.recordSnapshot.id !== recycleItem.recordId ||
      recycleItem.recordSnapshot.lottery !== recycleItem.lottery ||
      String(recycleItem.recordSnapshot.issue || "") !== String(recycleItem.issue || "")) {
    return { ok: false, message: "回收站记录信息不完整或关联不一致，数据未改变。" };
  }

  const sameIdRecords = active.value.filter((record) => record.id === recycleItem.recordId);
  if (sameIdRecords.length > 1) {
    return { ok: false, message: "购买记录编号重复，已停止恢复以避免覆盖数据。" };
  }
  const existing = sameIdRecords[0];
  if (existing && (existing.lottery !== recycleItem.lottery ||
      String(existing.issue || "") !== String(recycleItem.issue || ""))) {
    return { ok: false, message: "原购买记录编号已被其他记录占用，无法安全恢复；回收站内容仍保留。" };
  }

  let alreadyRestored = false;
  if (existing) {
    if (!Array.isArray(existing.lines)) {
      return { ok: false, message: "原购买记录号码结构异常，回收站内容仍保留。" };
    }
    alreadyRestored = existing.lines.some((line) => line?.__recycleBinId === itemId);
  }

  if (!alreadyRestored) {
    const restoredLine = { ...clone(recycleItem.line), __recycleBinId: itemId };
    if (existing) {
      const index = Math.max(0, Math.min(Number(recycleItem.originalLineIndex) || 0, existing.lines.length));
      existing.lines.splice(index, 0, restoredLine);
      synchronizeRestoredRecordStatus(existing);
    } else {
      const restoredRecord = clone(recycleItem.recordSnapshot);
      restoredRecord.lines = [restoredLine];
      synchronizeRestoredRecordStatus(restoredRecord);
      active.value.push(restoredRecord);
    }

    try {
      storage.setItem(PURCHASE_STORAGE_KEY, JSON.stringify(active.value));
    } catch (_) {
      return { ok: false, message: "恢复保存失败，回收站记录仍保留。" };
    }
  }

  const nextRecycle = recycle.value.filter((item) => item?.id !== itemId);
  try {
    storage.setItem(PURCHASE_RECYCLE_BIN_KEY, JSON.stringify(nextRecycle));
  } catch (_) {
    return {
      ok: false,
      partial: true,
      message: "号码已恢复，但回收站状态尚未同步；再次点击恢复不会产生重复号码。",
    };
  }

  // Remove the temporary idempotency marker after both stores are consistent.
  const restoredRecord = active.value.find((record) => record.id === recycleItem.recordId);
  const restoredLine = restoredRecord?.lines?.find((line) => line?.__recycleBinId === itemId);
  if (restoredLine) {
    delete restoredLine.__recycleBinId;
    try { storage.setItem(PURCHASE_STORAGE_KEY, JSON.stringify(active.value)); } catch (_) {}
  }
  return { ok: true, alreadyRestored };
}

export function permanentlyDeletePurchaseRecycleItem(storage, itemId) {
  const recycle = readArray(storage, PURCHASE_RECYCLE_BIN_KEY);
  if (!recycle.ok || !validRecycleItems(recycle.value)) {
    return { ok: false, message: "回收站数据格式异常，未执行永久删除。" };
  }
  if (!recycle.value.some((item) => item?.id === itemId)) {
    return { ok: false, message: "找不到这条回收站记录，未执行删除。" };
  }
  try {
    storage.setItem(PURCHASE_RECYCLE_BIN_KEY,
      JSON.stringify(recycle.value.filter((item) => item?.id !== itemId)));
  } catch (_) {
    return { ok: false, message: "永久删除保存失败，回收站记录仍保留。" };
  }
  return { ok: true };
}
