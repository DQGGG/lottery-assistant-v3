// Phase 5 end-to-end checks: native confirmation and overview card personalization.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium";
const PORT = 5192;
const server = spawn("node", ["tools/serve.mjs", String(PORT)], { cwd: process.cwd(), stdio: "ignore" });
await sleep(700);
let browser;
try {
  browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  for (const path of ["/index.html", "/dlt.html"]) {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${PORT}${path}`, { waitUntil: "networkidle2", timeout: 20000 });
    await page.waitForSelector("#btnGithub");
    await page.click("#btnGithub");
    await page.waitForSelector("#personalizationDialog[open]");
    const count = await page.$$eval("[data-overview-list] .personalization-item", rows => rows.length);
    if (count !== 3) throw new Error(path + " 概览设置应显示 3 张卡片，实际 " + count);
    await page.click('[data-overview-list] [data-overview-id="recent-window"] button[aria-label^="上移"]');
    await page.click('[data-overview-list] [data-overview-id="recent-window"] button[aria-label^="上移"]');
    await page.click('[data-overview-list] [data-overview-id="all-primary"] input[type="checkbox"]');
    await page.click("[data-save]");
    const saved = await page.evaluate(() => ({
      hidden: document.querySelector('[data-overview-card="all-primary"]').hidden,
      first: document.querySelector("#panel-overview .panel-grid > [data-overview-card]")?.dataset.overviewCard,
      stored: JSON.parse(localStorage.getItem("lottery-assistant-overview-layout-v1-" + (document.body.dataset.lottery || "ssq")) || "{}"),
    }));
    if (!saved.hidden || saved.first !== "recent-window" || !saved.stored.hidden?.includes("all-primary")) {
      throw new Error(path + " 概览卡片隐藏/排序未生效");
    }
    await page.reload({ waitUntil: "networkidle2" });
    const persisted = await page.evaluate(() => ({
      hidden: document.querySelector('[data-overview-card="all-primary"]').hidden,
      first: document.querySelector("#panel-overview .panel-grid > [data-overview-card]")?.dataset.overviewCard,
    }));
    if (!persisted.hidden || persisted.first !== "recent-window") throw new Error(path + " 概览卡片设置刷新后未持久化");
    await page.click("#btnGithub");
    await page.waitForSelector("#personalizationDialog[open]");
    await page.click("[data-reset]");
    await page.click("[data-save]");
    const reset = await page.evaluate(() => [...document.querySelectorAll("#panel-overview [data-overview-card]")].every(card => !card.hidden) &&
      document.querySelector("#panel-overview .panel-grid > [data-overview-card]")?.dataset.overviewCard === "all-primary");
    if (!reset) throw new Error(path + " 恢复默认概览布局失败");

    await page.evaluate(() => {
      window.__confirmResult = null;
      window.__confirmPromise = window.showAppConfirm({ title: "删除本注", message: "确认弹窗测试", confirmText: "确认删除" })
        .then(value => { window.__confirmResult = value; });
    });
    await page.waitForSelector("dialog.app-confirm-dialog[open]");
    const styled = await page.$eval("dialog.app-confirm-dialog", el => el.classList.contains("app-update-dialog") &&
      !!el.querySelector(".app-update-panel") && el.textContent.includes("确认弹窗测试"));
    if (!styled) throw new Error(path + " 删除确认弹窗未复用 App 样式");
    await page.click("dialog.app-confirm-dialog .app-confirm-cancel");
    await page.waitForFunction(() => window.__confirmResult === false);
    await page.close();
    console.log("✓ " + path + " 概览卡片个性化与统一确认弹窗通过");
  }
  await browser.close();
  browser = null;
  console.log("[PASS] Phase 5 UI checks");
} catch (error) {
  console.error("[FAIL] " + (error?.stack || error));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
