const BACKUP_FORMAT = "lottery-assistant-backup";
const BACKUP_VERSION = 1;
const MODEL_DB_NAME = "lottery-lab-models";
const MODEL_STORE_NAME = "models";
const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
const PURCHASE_RECYCLE_BIN_KEY = "lottery-assistant-v3-purchase-recycle-bin-v1";

const STORAGE_KEYS = [
  "lottery-assistant-ticket-history-v1",
  "lottery-assistant-v3-purchase-center-v1",
  PURCHASE_RECYCLE_BIN_KEY,
  "lottery-prediction-history-v1",
  "ssq-theme",
  "ssq-lstm-default",
  "dlt-lstm-default",
  "ssq-lstm-model-v2",
  "dlt-lstm-model-v1",
  "lottery-assistant-v3-ssq-auto-refresh-at",
  "lottery-assistant-v3-ssq-refresh-cache",
  "lottery-assistant-v3-dlt-auto-refresh-at",
  "lottery-assistant-v3-dlt-refresh-cache",
];

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeBackupValue(value) {
  if (value instanceof ArrayBuffer) {
    return { __lotteryBackupType: "ArrayBuffer", data: bytesToBase64(new Uint8Array(value)) };
  }
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return {
      __lotteryBackupType: value instanceof DataView ? "DataView" : value.constructor.name,
      data: bytesToBase64(bytes),
    };
  }
  if (value instanceof Date) {
    return { __lotteryBackupType: "Date", data: value.toISOString() };
  }
  if (Array.isArray(value)) return value.map(encodeBackupValue);
  if (value && typeof value === "object") {
    const output = {};
    for (const [key, item] of Object.entries(value)) output[key] = encodeBackupValue(item);
    return output;
  }
  return value;
}


export function mergePurchaseRecycleBinBackup(existingRaw, incomingRaw) {
  let existing;
  let incoming;
  try {
    existing = JSON.parse(existingRaw);
    incoming = JSON.parse(incomingRaw);
  } catch {
    throw new Error("回收站备份数据格式损坏，未导入任何数据。");
  }
  if (!Array.isArray(existing) || !Array.isArray(incoming)) {
    throw new Error("回收站数据结构无效，未导入任何数据。");
  }
  const merged = [...existing];
  const ids = new Set();
  for (const item of existing) {
    if (!item || typeof item.id !== "string" || !item.id ||
        (item.lottery !== "ssq" && item.lottery !== "dlt")) {
      throw new Error("本机回收站存在无效记录，已停止合并以保护数据。");
    }
    ids.add(item.id);
  }
  for (const item of incoming) {
    if (!item || typeof item.id !== "string" || !item.id ||
        (item.lottery !== "ssq" && item.lottery !== "dlt")) {
      throw new Error("备份回收站存在无效记录，未导入任何数据。");
    }
    if (!ids.has(item.id)) {
      ids.add(item.id);
      merged.push(item);
    }
  }
  return JSON.stringify(merged);
}

export function decodeBackupValue(value) {
  if (Array.isArray(value)) return value.map(decodeBackupValue);
  if (!value || typeof value !== "object") return value;

  if (typeof value.__lotteryBackupType === "string" && typeof value.data === "string") {
    if (value.__lotteryBackupType === "Date") return new Date(value.data);
    const bytes = base64ToBytes(value.data);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    if (value.__lotteryBackupType === "ArrayBuffer") return buffer;
    if (value.__lotteryBackupType === "DataView") return new DataView(buffer);

    const constructors = {
      Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
      Int32Array, Uint32Array, Float32Array, Float64Array,
      ...(typeof BigInt64Array !== "undefined" ? { BigInt64Array } : {}),
      ...(typeof BigUint64Array !== "undefined" ? { BigUint64Array } : {}),
    };
    const Constructor = constructors[value.__lotteryBackupType];
    if (!Constructor || buffer.byteLength % Constructor.BYTES_PER_ELEMENT !== 0) {
      throw new Error("备份文件包含不支持的二进制数据类型。");
    }
    return new Constructor(buffer);
  }

  const output = {};
  for (const [key, item] of Object.entries(value)) output[key] = decodeBackupValue(item);
  return output;
}

function readLocalStorageSnapshot() {
  const values = {};
  for (const key of STORAGE_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null) values[key] = value;
  }
  return values;
}

function openExistingModelDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in globalThis)) return resolve(null);
    let request;
    try {
      request = indexedDB.open(MODEL_DB_NAME);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      // Do not create an empty database just to make a backup.
      request.transaction?.abort();
    };
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MODEL_STORE_NAME)) {
        db.close();
        resolve(null);
        return;
      }
      resolve(db);
    };
    request.onerror = () => {
      // An aborted upgrade means the database did not previously exist.
      if (request.error?.name === "AbortError") resolve(null);
      else reject(request.error || new Error("无法读取 LSTM 模型数据库。"));
    };
  });
}

async function readModelRecords() {
  const db = await openExistingModelDb();
  if (!db) return [];
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MODEL_STORE_NAME, "readonly");
      const request = tx.objectStore(MODEL_STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

function writeModelRecords(records) {
  if (!records.length) return Promise.resolve(0);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MODEL_DB_NAME);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MODEL_STORE_NAME)) {
        const store = db.createObjectStore(MODEL_STORE_NAME, { keyPath: "key" });
        store.createIndex("savedAt", "savedAt", { unique: false });
        store.createIndex("type", "type", { unique: false });
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MODEL_STORE_NAME)) {
        db.close();
        reject(new Error("LSTM 模型存储结构不兼容。"));
        return;
      }
      const tx = db.transaction(MODEL_STORE_NAME, "readwrite");
      const store = tx.objectStore(MODEL_STORE_NAME);
      let count = 0;
      for (const record of records) {
        if (!record || typeof record.key !== "string" || !record.key) {
          tx.abort();
          db.close();
          reject(new Error("备份中存在无效的模型记录。"));
          return;
        }
        store.put(record);
        count += 1;
      }
      tx.oncomplete = () => { db.close(); resolve(count); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("写入 LSTM 模型失败。")); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error("写入 LSTM 模型已取消。")); };
    };
  });
}

export async function createAppDataBackup() {
  const storage = readLocalStorageSnapshot();
  const models = await readModelRecords();
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    localStorage: storage,
    models: encodeBackupValue(models),
  };
}

export async function downloadAppDataBackup() {
  const backup = await createAppDataBackup();
  const content = JSON.stringify(backup);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `lottery-assistant-backup-${stamp}.json`;
  const nativePlugin = globalThis.Capacitor?.Plugins?.AppUpdater;

  if (globalThis.Capacitor?.isNativePlatform?.()) {
    if (!nativePlugin?.saveBackup) {
      throw new Error("原生备份保存组件不可用，请更新到包含备份修复的正式版后重试。");
    }
    const saved = await nativePlugin.saveBackup({ filename, content });
    return {
      storageCount: Object.keys(backup.localStorage).length,
      modelCount: Array.isArray(backup.models) ? backup.models.length : 0,
      filename: saved.filename || filename,
      location: saved.location || "Download/彩票助手",
    };
  }

  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return {
    storageCount: Object.keys(backup.localStorage).length,
    modelCount: Array.isArray(backup.models) ? backup.models.length : 0,
    filename,
    location: "浏览器默认下载目录（具体位置由浏览器决定）",
  };
}

export async function importAppDataBackup(file) {
  if (!file || typeof file.text !== "function") throw new Error("请选择有效的备份文件。");
  if (file.size > MAX_BACKUP_BYTES) throw new Error("备份文件超过 100MB，已停止导入。");

  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw new Error("备份文件不是有效的 JSON。");
  }
  if (backup?.format !== BACKUP_FORMAT || backup?.version !== BACKUP_VERSION) {
    throw new Error("备份格式或版本不受支持。");
  }
  if (!backup.localStorage || typeof backup.localStorage !== "object" || Array.isArray(backup.localStorage)) {
    throw new Error("备份中的本地记录结构无效。");
  }
  if (!Array.isArray(backup.models)) throw new Error("备份中的 LSTM 模型列表无效。");

  const incomingStorage = {};
  for (const [key, raw] of Object.entries(backup.localStorage)) {
    if (!STORAGE_KEYS.includes(key) || typeof raw !== "string") continue;
    if (key !== "ssq-theme") {
      try { JSON.parse(raw); } catch { throw new Error(`备份记录「${key}」格式损坏，未导入任何数据。`); }
    }
    incomingStorage[key] = raw;
  }
  const incomingModels = decodeBackupValue(backup.models);
  if (!Array.isArray(incomingModels)) throw new Error("备份中的模型数据无法读取。");

  // Existing device records are never replaced. The recycle bin is the
  // only additive exception: backup entries are merged by unique recycle ID.
  let importedStorage = 0;
  let skippedStorage = 0;
  const insertedKeys = [];
  const updatedKeys = [];
  const rollbackLocalStorage = () => {
    for (const key of insertedKeys) {
      try { localStorage.removeItem(key); } catch (_) {}
    }
    for (const { key, raw } of updatedKeys) {
      try { localStorage.setItem(key, raw); } catch (_) {}
    }
  };
  try {
    for (const [key, raw] of Object.entries(incomingStorage)) {
      const existingRaw = localStorage.getItem(key);
      if (key === PURCHASE_RECYCLE_BIN_KEY) {
        const mergedRaw = mergePurchaseRecycleBinBackup(existingRaw === null ? "[]" : existingRaw, raw);
        if (existingRaw === null) {
          localStorage.setItem(key, mergedRaw);
          insertedKeys.push(key);
          importedStorage += 1;
        } else if (mergedRaw !== existingRaw) {
          localStorage.setItem(key, mergedRaw);
          updatedKeys.push({ key, raw: existingRaw });
          importedStorage += 1;
        } else {
          skippedStorage += 1;
        }
        continue;
      }
      if (existingRaw !== null) {
        skippedStorage += 1;
        continue;
      }
      localStorage.setItem(key, raw);
      insertedKeys.push(key);
      importedStorage += 1;
    }
  } catch (error) {
    rollbackLocalStorage();
    throw new Error("本机存储空间不足或回收站数据异常，已撤销本次导入：" + error.message);
  }

  let importedModels = 0;
  let skippedModels = 0;
  try {
    if (incomingModels.length) {
      const db = await openExistingModelDb();
      const existingKeys = new Set();
      if (db) {
        try {
          const existing = await new Promise((resolve, reject) => {
            const tx = db.transaction(MODEL_STORE_NAME, "readonly");
            const request = tx.objectStore(MODEL_STORE_NAME).getAllKeys();
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error);
          });
          existing.forEach(key => existingKeys.add(key));
        } finally {
          db.close();
        }
      }
      const freshModels = incomingModels.filter(record => {
        if (!record || typeof record.key !== "string" || !record.key) {
          throw new Error("备份中存在无效的模型记录，未导入模型。");
        }
        if (existingKeys.has(record.key)) {
          skippedModels += 1;
          return false;
        }
        return true;
      });
      importedModels = await writeModelRecords(freshModels);
    }
  } catch (error) {
    // Roll back newly inserted localStorage keys if the model transaction fails.
    rollbackLocalStorage();
    throw error;
  }

  return { importedStorage, skippedStorage, importedModels, skippedModels };
}

export function setupAppDataMigration() {
  const exportButton = document.getElementById("btnExportAppData");
  const importButton = document.getElementById("btnImportAppData");
  const fileInput = document.getElementById("inputImportAppData");
  const status = document.getElementById("appDataMigrationStatus");
  if (!exportButton || !importButton || !fileInput || !status) return;

  exportButton.addEventListener("click", async () => {
    exportButton.disabled = true;
    status.textContent = "正在整理本机记录与 LSTM 模型…";
    try {
      const result = await downloadAppDataBackup();
      status.textContent = `备份完成：${result.storageCount} 项记录、${result.modelCount} 个模型。文件：${result.filename}；位置：${result.location}。请妥善保存。`;
    } catch (error) {
      status.textContent = `备份失败：${error.message}`;
    } finally {
      exportButton.disabled = false;
    }
  });

  importButton.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    importButton.disabled = true;
    status.textContent = "正在检查备份文件…";
    try {
      const result = await importAppDataBackup(file);
      status.textContent = `导入完成：新增 ${result.importedStorage} 项记录、${result.importedModels} 个模型；跳过已有数据 ${result.skippedStorage + result.skippedModels} 项。刷新页面后查看。`;
    } catch (error) {
      status.textContent = `导入失败：${error.message}`;
    } finally {
      importButton.disabled = false;
      fileInput.value = "";
    }
  });
}
