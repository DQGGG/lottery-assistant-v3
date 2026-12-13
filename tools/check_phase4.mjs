// Phase 4 end-to-end checks: personalization and per-ticket transfer dialog.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 5191;
const server = spawn("node", ["tools/serve.mjs", String(PORT)], {
  cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"],
});
await sleep(700);

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log("  ✓ " + message);
}

let exitCode = 0;
let browser;
try {
  browser = await puppeteer.launch({
    executablePath: CHROME, headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  for (const path of ["/index.html", "/dlt.html"]) {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${PORT}${path}`, { waitUntil: "networkidle2", timeout: 20000 });
    await page.waitForSelector("#btnGithub");
    const gear = await page.$eval("#btnGithub", (button) => ({
      label: button.getAttribute("aria-label"),
      svg: button.querySelector("svg")?.outerHTML || "",
    }));
    assert(gear.label === "个性化设置" && gear.svg.includes("M12 8.2"), path + " 顶部齿轮入口正确");

    await page.click("#btnGithub");
    await page.waitForSelector("#personalizationDialog[open]");
    assert(await page.$eval("#personalizationDialog", (el) => el.textContent.includes("个性化设置")), path + " 设置弹窗可打开");
    assert(await page.$eval("#personalizationDialog", (el) => el.textContent.includes("GitHub 仓库")), path + " GitHub 链接保留在设置页");

    const hideResult = await page.evaluate(() => {
      const row = [...document.querySelectorAll("[data-list] .personalization-item")]
        .find((item) => item.textContent.includes("分布"));
      if (!row) return false;
      const checkbox = row.querySelector('input[type="checkbox"]');
      checkbox.checked = false;
      checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      const trendRow = [...document.querySelectorAll("[data-list] .personalization-item")]
        .find((item) => item.textContent.includes("走势图"));
      trendRow?.querySelector('button[aria-label="下移走势图"]')?.click();
      document.querySelector("[data-save]").click();
      const tab = document.querySelector('.tabs [data-tab="distribution"]');
      const panel = document.querySelector('[data-panel="distribution"]');
      const navIds = [...document.querySelectorAll(".tabs [data-tab]")].map((item) => item.dataset.tab);
      const saved = JSON.parse(localStorage.getItem("lottery-assistant-personalization-v1") || "{}");
      return !!tab?.hidden && !!panel?.hidden && saved.hiddenTabs.includes("distribution") &&
        navIds.indexOf("trend") > navIds.indexOf("insight");
    });
    assert(hideResult, path + " 隐藏模块并保存到本机");

    await page.reload({ waitUntil: "networkidle2" });
    await page.waitForFunction(() => document.querySelector('.tabs [data-tab="distribution"]')?.hidden === true);
    const persistedOrder = await page.evaluate(() => {
      const ids = [...document.querySelectorAll(".tabs [data-tab]")].map((item) => item.dataset.tab);
      return ids.indexOf("trend") > ids.indexOf("insight");
    });
    assert(persistedOrder, path + " 刷新后仍保留模块顺序");
    assert(true, path + " 刷新后仍保留隐藏设置");

    await page.click("#btnGithub");
    await page.waitForSelector("#personalizationDialog[open]");
    await page.click("[data-reset]");
    await page.click("[data-save]");
    const reset = await page.$eval('.tabs [data-tab="distribution"]', (el) => !el.hidden);
    assert(reset, path + " 恢复默认布局成功");

    await page.click('.tabs [data-tab="distribution"]');
    await page.click("#btnGithub");
    await page.waitForSelector("#personalizationDialog[open]");
    const activeFallback = await page.evaluate(() => {
      const overview = [...document.querySelectorAll("[data-list] .personalization-item")]
        .find((item) => item.textContent.includes("概览"));
      const distribution = [...document.querySelectorAll("[data-list] .personalization-item")]
        .find((item) => item.textContent.includes("分布"));
      const overviewLocked = overview?.querySelector('input[type="checkbox"]')?.disabled === true;
      const checkbox = distribution?.querySelector('input[type="checkbox"]');
      if (!checkbox) return false;
      checkbox.checked = false;
      checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector("[data-save]").click();
      return overviewLocked &&
        document.querySelector('.tabs [data-tab].is-active')?.dataset.tab === "overview" &&
        document.querySelector('.tabs [data-tab="distribution"]')?.hidden === true;
    });
    assert(activeFallback, path + " 不允许隐藏概览，隐藏当前页面后自动返回概览");

    await page.click("#btnGithub");
    await page.waitForSelector("#personalizationDialog[open]");
    await page.click("[data-reset]");
    await page.click("[data-save]");

    await page.setViewport({ width: 320, height: 720 });
    await page.click("#btnGithub");
    await page.waitForSelector("#personalizationDialog[open]");
    const dialogBounds = await page.$eval("#personalizationDialog", (el) => {
      const rect = el.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width, viewport: window.innerWidth };
    });
    assert(dialogBounds.left >= 0 && dialogBounds.right <= dialogBounds.viewport,
      path + " 320px 窄屏设置弹窗不溢出");
    await page.click("[data-close]");

    for (const width of [320, 360, 390, 414, 768, 1024]) {
      await page.setViewport({ width, height: 800 });
      const layout = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        actionsRight: document.querySelector(".top-actions")?.getBoundingClientRect().right || 0,
      }));
      assert(layout.document <= layout.viewport + 1 && layout.actionsRight <= layout.viewport + 1,
        path + " " + width + "px 视口无页面横向溢出");
    }

    await page.close();
  }

  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: "networkidle2", timeout: 20000 });
  const transfer = await page.evaluate(async () => {
    const historyKey = "lottery-assistant-ticket-history-v1";
    const purchaseKey = "lottery-assistant-v3-purchase-center-v1";
    const { transferPurchasedHistoryTickets } = await import("/assets/js/purchase-center.js");
    const { showPurchaseTransferDialog } = await import("/assets/js/purchase-transfer-dialog.js");

    const seed = (lottery, issue, id, ticket) => {
      localStorage.setItem(historyKey, JSON.stringify([{
        id: 7001, lottery, tickets: [ticket], ticketIds: [id],
        purchasedTicketIds: [id], ticketIssues: { [id]: issue },
        ticketPurchasedAt: { [id]: "2026-12-14T12:00:00.000Z" },
        savedAt: "2026-12-14T12:00:00.000Z", method: "E2E",
      }]));
      localStorage.setItem(purchaseKey, "[]");
    };

    seed("ssq", "2026144", "ssq-ticket-1", "01 02 03 04 05 06 + 07");
    let pending = showPurchaseTransferDialog("ssq", transferPurchasedHistoryTickets);
    let dialog = document.querySelector(".purchase-transfer-dialog");
    const styleOk = !!dialog?.classList.contains("app-update-dialog");
    dialog.querySelector('[data-amount]').value = "";
    dialog.querySelector("form").requestSubmit();
    const blankBlocked = !!document.querySelector(".purchase-transfer-dialog");
    dialog.querySelector('[data-cancel]').click();
    const cancelled = await pending;
    const preservedAfterCancel = JSON.parse(localStorage.getItem(historyKey) || "[]").length === 1 &&
      JSON.parse(localStorage.getItem(purchaseKey) || "[]").length === 0;

    pending = showPurchaseTransferDialog("ssq", transferPurchasedHistoryTickets);
    dialog = document.querySelector(".purchase-transfer-dialog");
    dialog.querySelector('[data-amount]').value = "4.50";
    dialog.querySelector("form").requestSubmit();
    const ssqResult = await pending;
    const ssqRecords = JSON.parse(localStorage.getItem(purchaseKey) || "[]");
    const ssqOk = ssqResult?.ok === true && ssqRecords.length === 1 &&
      ssqRecords[0].lines[0].amount === 4.5 &&
      JSON.parse(localStorage.getItem(historyKey) || "[]").length === 0;

    seed("dlt", "26143", "dlt-ticket-1", "01 02 03 04 05 + 06 07");
    pending = showPurchaseTransferDialog("dlt", transferPurchasedHistoryTickets);
    dialog = document.querySelector(".purchase-transfer-dialog");
    dialog.querySelector('[data-amount]').value = "6.00";
    dialog.querySelector('[data-additional]').checked = true;
    dialog.querySelector("form").requestSubmit();
    const dltResult = await pending;
    const dltRecords = JSON.parse(localStorage.getItem(purchaseKey) || "[]");
    const dltOk = dltResult?.ok === true && dltRecords.length === 1 &&
      dltRecords[0].lines[0].amount === 6 &&
      dltRecords[0].lines[0].additional === true;

    seed("ssq", "", "missing-issue-ticket", "01 02 03 04 05 06 + 07");
    const missingIssue = await showPurchaseTransferDialog("ssq", transferPurchasedHistoryTickets);
    const missingIssueSafe = missingIssue?.ok === false &&
      missingIssue.message.includes("购买期号") &&
      JSON.parse(localStorage.getItem(purchaseKey) || "[]").length === 0;

    return { styleOk, blankBlocked, cancelled: cancelled === null, preservedAfterCancel, ssqOk, dltOk, missingIssueSafe };
  });
  assert(transfer.styleOk, "转入弹窗沿用 App 现有弹窗样式");
  assert(transfer.blankBlocked, "每注金额为空时阻止提交");
  assert(transfer.cancelled && transfer.preservedAfterCancel, "取消转入不会改动选号历史或购买记录");
  assert(transfer.ssqOk, "双色球逐注金额准确写入购买中心");
  assert(transfer.dltOk, "大乐透逐注金额及追加投注状态准确保存");
  assert(transfer.missingIssueSafe, "缺少购买期号时停止转入，不填默认金额");

  await browser.close();
  browser = null;
  console.log("\n[PASS] Phase 4 personalization + purchase transfer checks");
} catch (error) {
  console.error("[FAIL] " + (error?.stack || error));
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  process.exit(exitCode);
}
