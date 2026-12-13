import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { exportToFile } from "../assets/js/model-storage.js";

test("native LSTM model export saves JSON into the shared Android backup folder", async () => {
  const previous = globalThis.Capacitor;
  let received = null;
  globalThis.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      AppUpdater: {
        async saveBackup(args) {
          received = args;
          return {
            saved: true,
            filename: args.filename,
            location: `Download/彩票助手/${args.filename}`,
          };
        },
      },
    },
  };

  try {
    const payload = { lottery: "ssq", type: "single", model: { weights: [1, 2, 3] } };
    const result = await exportToFile(payload, "ssq-lstm-single-2026-12-13.lottery.json");
    assert.equal(received.filename, "ssq-lstm-single-2026-12-13.lottery.json");
    assert.deepEqual(JSON.parse(received.content), payload);
    assert.equal(result.location, "Download/彩票助手/ssq-lstm-single-2026-12-13.lottery.json");
  } finally {
    if (previous === undefined) delete globalThis.Capacitor;
    else globalThis.Capacitor = previous;
  }
});

test("SSQ and DLT expose matching IndexedDB and local-file model workflows", async () => {
  const [ssqHtml, dltHtml, ssqController, dltController, manager] = await Promise.all([
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    readFile(new URL("../dlt.html", import.meta.url), "utf8"),
    readFile(new URL("../assets/js/lstm-controller.js", import.meta.url), "utf8"),
    readFile(new URL("../assets/js/dlt-lstm-controller.js", import.meta.url), "utf8"),
    readFile(new URL("../assets/js/model-manager-ui.js", import.meta.url), "utf8"),
  ]);

  assert.match(ssqHtml, /btnLstmLoad[^>]*>从 IndexedDB 加载/);
  assert.match(dltHtml, /btnDltLstmLoad[^>]*>从 IndexedDB 加载/);
  assert.match(ssqHtml, /从本地文件夹加载[\s\S]*?id="lstmUploadFile"/);
  assert.match(dltHtml, /从本地文件夹加载[\s\S]*?id="dltLstmUploadFile"/);
  for (const source of [ssqController, dltController]) {
    assert.match(source, /await modelStorage\.exportToFile\(payload, filename\)/);
    assert.match(source, /await modelStorage\.save\(STORAGE_KEY, payload\)/);
    assert.match(source, /modelStorage\.importFromFile\(file\)/);
  }
  assert.match(manager, /await modelStorage\.exportToFile\(payload, `\$\{key\}\.lottery\.json`\)/);
});

test("Android native JSON writer accepts model backups and targets Download/彩票助手", async () => {
  const source = await readFile(new URL("../tools/configure_android_updater.mjs", import.meta.url), "utf8");
  assert.match(source, /filename\.matches\("\[A-Za-z0-9\._-\]\+\[\.\]json"\)/);
  assert.match(source, /MediaStore\.Downloads\.RELATIVE_PATH/);
  assert.match(source, /Environment\.DIRECTORY_DOWNLOADS \+ "\/彩票助手"/);
});
