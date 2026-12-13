// Phase 5 E2E: app-style delete confirmation and per-lottery overview card layouts.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const PORT = 5192;
const server = spawn("node", ["tools/serve.mjs", String(PORT)], { cwd: process.cwd(), stdio: "ignore" });
await sleep(700);
let browser;
try {
  browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  for (const path of ["/index.html", "/dlt.html"]) {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + PORT + path, { waitUntil: "networkidle2" });
    await page.waitForSelector("[data-overview-layout-trigger]");
    const lottery = path.includes("dlt") ? "dlt" : "ssq";
    const storageKey = "lottery-assistant-overview-layout-v1-" + lottery;
    const initial = await page.$$eval('[data-panel="overview"] > .panel-grid > .card', (cards) => cards.map((card) => card.dataset.overviewCard));
    if (initial.length < 2) throw new Error(path + " 概览卡片初始化失败");
    await page.click("[data-overview-layout-trigger]");
    await page.waitForSelector("#overviewLayoutDialog[open]");
    await page.evaluate(() => {
      const rows = [...document.querySelectorAll("#overviewLayoutDialog [data-list] .overview-layout-item")];
      const first = rows[0].querySelector("input");
      first.checked = false;
      first.dispatchEvent(new Event("change", { bubbles: true }));
      rows[0].querySelector('button[aria-label^="下移"]').click();
      document.querySelector("#overviewLayoutDialog [data-save]").click();
    });
    const layout = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}"), storageKey);
    if (!layout.hidden?.includes(initial[0]) || layout.order?.[0] !== initial[1]) throw new Error(path + " 概览卡片隐藏/排序未保存");
    await page.reload({ waitUntil: "networkidle2" });
    const applied = await page.$eval('[data-overview-card="' + initial[0] + '"]', (el) => el.hidden);
    if (!applied) throw new Error(path + " 概览卡片刷新后隐藏设置未保留");
    await page.click("[data-overview-layout-trigger]");
    await page.click("#overviewLayoutDialog [data-reset]");
    await page.click("#overviewLayoutDialog [data-save]");
    if (await page.$eval('[data-overview-card="' + initial[0] + '"]', (el) => el.hidden)) throw new Error(path + " 恢复默认布局失败");
    await page.close();
  }
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:" + PORT + "/index.html", { waitUntil: "networkidle2" });
  const result = await page.evaluate(async () => {
    const { showAppConfirm } = await import("/assets/js/app-confirm-dialog.js");
    const pending = showAppConfirm({ title: "删除本注", message: "确认删除吗？", confirmLabel: "确认删除" });
    const dialog = document.querySelector("#appConfirmDialog");
    const styled = dialog.classList.contains("app-update-dialog") && dialog.open && dialog.textContent.includes("删除本注");
    dialog.querySelector(".app-update-secondary[data-cancel]").click();
    return { styled, cancelled: await pending === false };
  });
  if (!result.styled || !result.cancelled) throw new Error("删除确认弹窗样式或取消行为异常");
  console.log("[PASS] Phase 5 overview layout + confirmation dialog checks");
} finally {
  if (browser) await browser.close();
  server.kill();
}
