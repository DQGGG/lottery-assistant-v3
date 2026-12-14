// End-to-end safety checks for deleting purchase-center tickets.
// Test-only: exercises the existing UI without changing application data logic.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 5193;
const server = spawn("node", ["tools/serve.mjs", String(PORT)], {
  cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"],
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log("  ✓ " + message);
}

const fixtures = {
  ssq: {
    path: "/index.html",
    issue: "2026144",
    numbers: ["01 02 03 04 05 06 + 07", "02 03 04 05 06 07 + 08"],
  },
  dlt: {
    path: "/dlt.html",
    issue: "26143",
    numbers: ["01 02 03 04 05 + 06 07", "02 03 04 05 06 + 08 09"],
  },
};

let browser;
let exitCode = 0;
try {
  await sleep(700);
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  for (const [lottery, fixture] of Object.entries(fixtures)) {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${PORT}${fixture.path}`, {
      waitUntil: "networkidle2",
      timeout: 20000,
    });
    await page.evaluate(({ lottery, issue, numbers }) => {
      const key = "lottery-assistant-v3-purchase-center-v1";
      const recordId = `purchase-delete-${lottery}`;
      const record = {
        id: recordId,
        lottery,
        issue,
        date: "2026-12-14",
        source: "E2E 删除安全测试",
        status: "已核奖",
        sourceHistory: { batchId: 881, ticketId: `${lottery}-delete-ticket-1`, method: "E2E" },
        lines: numbers.map((number, index) => ({
          number,
          multiplier: index + 1,
          amount: (index + 1) * 2,
          additional: lottery === "dlt" && index === 1,
          checkResult: {
            status: "checked",
            level: index === 0 ? 1 : 0,
            prizeLabel: index === 0 ? "一等奖" : "未中奖",
            prizeAmount: index === 0 ? 5000000 : 0,
          },
        })),
      };
      const keepRecord = {
        id: `purchase-keep-${lottery}`,
        lottery,
        issue,
        date: "2026-12-13",
        source: "E2E 保留记录",
        status: "已核奖",
        lines: [{ number: numbers[0], multiplier: 1, amount: 2 }],
      };
      localStorage.setItem(key, JSON.stringify([record, keepRecord]));
    }, { lottery, issue: fixture.issue, numbers: fixture.numbers });
    await page.reload({ waitUntil: "networkidle2" });
    await page.waitForSelector(`[data-tab="purchase-center"]`);
    await page.click(`[data-tab="purchase-center"]`);
    await page.waitForSelector("#purchaseRecordList .purchase-record");

    const key = "lottery-assistant-v3-purchase-center-v1";
    const original = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);

    // Cancelling the confirmation must leave every byte of stored data untouched.
    await page.click("#purchaseRecordList .purchase-record:first-child .purchase-delete-ticket");
    await page.waitForSelector("dialog.app-confirm-dialog[open]");
    await page.click(".app-confirm-cancel");
    const afterCancel = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
    assert(afterCancel === original, lottery + " 取消删除后购买记录完全不变");

    // Deleting one line must preserve its sibling and all sibling metadata.
    await page.click("#purchaseRecordList .purchase-record:first-child .purchase-delete-ticket");
    await page.waitForSelector("dialog.app-confirm-dialog[open]");
    await page.click(".app-confirm-accept");
    await page.waitForFunction((storageKey) => {
      const records = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return records[0]?.lines?.length === 1;
    }, {}, key);
    const afterOneDelete = await page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key);
    const remainingLine = afterOneDelete[0].lines[0];
    assert(afterOneDelete.length === 2 && remainingLine.number === fixture.numbers[1],
      lottery + " 删除一注后只移除目标号码并保留其他记录");
    assert(remainingLine.checkResult?.prizeLabel === "未中奖" &&
      remainingLine.multiplier === 2 && remainingLine.amount === 4 &&
      afterOneDelete[0].sourceHistory?.ticketId === `${lottery}-delete-ticket-1`,
      lottery + " 删除单注后保留剩余号码核奖信息及来源追溯");

    // Recycle-bin UI must expose the deleted line and restore it to the original record.
    await page.click("#purchaseRecycleBinToggle");
    await page.waitForSelector("#purchaseRecycleBinPanel:not([hidden])");
    assert((await page.$$("#purchaseRecycleBinList .purchase-recycle-item")).length === 1,
      lottery + " 删除号码显示在独立回收站中");
    await page.click("#purchaseRecycleBinList .purchase-record-actions button:first-child");
    await page.waitForFunction((storageKey, recordId) => {
      const records = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return records.some(record => record.id === recordId && record.lines.length === 2);
    }, {}, key, `purchase-delete-${lottery}`);
    assert((await page.$$("#purchaseRecycleBinList .purchase-recycle-item")).length === 0,
      lottery + " 恢复后回收站条目移除且原购买记录恢复");

    // Delete both lines to verify the final line removes only its empty parent record.
    await page.click("#purchaseRecordList .purchase-record:first-child .purchase-delete-ticket");
    await page.waitForSelector("dialog.app-confirm-dialog[open]");
    await page.click(".app-confirm-accept");
    await page.waitForFunction((storageKey, recordId) => {
      const records = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return records.some(record => record.id === recordId && record.lines.length === 1);
    }, {}, key, `purchase-delete-${lottery}`);
    await page.click("#purchaseRecordList .purchase-record:first-child .purchase-delete-ticket");
    await page.waitForSelector("dialog.app-confirm-dialog[open]");
    await page.click(".app-confirm-accept");
    await page.waitForFunction(({ storageKey, keepId }) => {
      const records = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return records.length === 1 && records[0].id === keepId;
    }, {}, { storageKey: key, keepId: `purchase-keep-${lottery}` });
    const afterLastDelete = await page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key);
    assert(afterLastDelete.length === 1 && afterLastDelete[0].id === `purchase-keep-${lottery}`,
      lottery + " 删除最后一注后仅移除空记录，不影响其他购买记录");

    // Permanent deletion requires confirmation; restoring after the parent record
    // disappeared recreates the original purchase record.
    const recycleCardsAfterLastDelete = await page.$$("#purchaseRecycleBinList .purchase-recycle-item");
    const recycleStorageAfterLastDelete = await page.evaluate(() => localStorage.getItem("lottery-assistant-v3-purchase-recycle-bin-v1"));
    console.log("  recycle count after final delete:", recycleCardsAfterLastDelete.length, recycleStorageAfterLastDelete);
    assert(recycleCardsAfterLastDelete.length === 2,
      lottery + " 最后一注删除后两注均保留在回收站");
    await page.click("#purchaseRecycleBinList .purchase-record-actions button:last-child");
    await page.waitForSelector("dialog.app-confirm-dialog[open]");
    await page.click(".app-confirm-cancel");
    assert((await page.$$("#purchaseRecycleBinList .purchase-recycle-item")).length === 2,
      lottery + " 取消永久删除后回收站记录不变");
    await page.click("#purchaseRecycleBinList .purchase-record-actions button:last-child");
    await page.waitForSelector("dialog.app-confirm-dialog[open]");
    await page.click(".app-confirm-accept");
    await page.waitForFunction(() =>
      document.querySelectorAll("#purchaseRecycleBinList .purchase-recycle-item").length === 1
    );
    await page.click("#purchaseRecycleBinList .purchase-record-actions button:first-child");
    await page.waitForFunction((storageKey, recordId) => {
      const records = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return records.some(record => record.id === recordId && record.lines.length === 1);
    }, {}, key, "purchase-delete-" + lottery);
    assert((await page.$$("#purchaseRecycleBinList .purchase-recycle-item")).length === 0,
      lottery + " 原记录已不存在时仍可从回收站重建");

    // A storage quota/write error must not persist a partial deletion.
    const beforeFailure = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
    await page.evaluate((storageKey) => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === storageKey) throw new Error("simulated quota/write failure");
        return originalSetItem.call(this, name, value);
      };
      window.__restorePurchaseStorage = () => {
        Storage.prototype.setItem = originalSetItem;
      };
    }, key);
    await page.click("#purchaseRecordList .purchase-record:first-child .purchase-delete-ticket");
    await page.waitForSelector("dialog.app-confirm-dialog[open]");
    await page.click(".app-confirm-accept");
    await page.waitForFunction(() =>
      document.querySelector("#purchaseCheckNotice")?.textContent.includes("删除准备保存失败")
    );
    await page.evaluate(() => window.__restorePurchaseStorage?.());
    const afterFailure = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
    assert(afterFailure === beforeFailure, lottery + " 存储写入失败时原购买记录完整保留");

    await page.close();
  }

  await browser.close();
  browser = null;
  console.log("\n[PASS] Purchase-center deletion safety checks (SSQ + DLT)");
} catch (error) {
  console.error("[FAIL] " + (error?.stack || error));
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  process.exit(exitCode);
}
