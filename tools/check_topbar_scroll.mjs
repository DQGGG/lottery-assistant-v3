// Verify that the two-row top navigation remains pinned during real document scrolling.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium";
const PORT = 5194;
const server = spawn("node", ["tools/serve.mjs", String(PORT)], { cwd: process.cwd(), stdio: "ignore" });
await sleep(700);
let browser;

function assert(condition, message, details = "") {
  if (!condition) throw new Error(message + (details ? "\n" + details : ""));
  console.log("  ✓ " + message);
}

try {
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  for (const path of ["/index.html", "/dlt.html"]) {
    const page = await browser.newPage();
    await page.setViewport({
      width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    });
    await page.setUserAgent(
      "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
    );
    await page.goto(`http://127.0.0.1:${PORT}${path}`, {
      waitUntil: "networkidle2", timeout: 20000,
    });

    const before = await page.evaluate(() => {
      const header = document.querySelector(".topbar");
      return {
        top: header.getBoundingClientRect().top,
        height: header.getBoundingClientRect().height,
        scrollHeight: document.documentElement.scrollHeight,
        viewportHeight: window.innerHeight,
        position: getComputedStyle(header).position,
        bodyOverflowY: getComputedStyle(document.body).overflowY,
        htmlOverflowY: getComputedStyle(document.documentElement).overflowY,
      };
    });
    assert(before.scrollHeight > before.viewportHeight + 300,
      path + " 页面具备足够的真实纵向滚动距离", JSON.stringify(before));

    for (const y of [180, 520, 1100]) {
      await page.evaluate(value => window.scrollTo(0, value), y);
      await page.waitForFunction(value => Math.abs(window.scrollY - value) < 3, { timeout: 3000 }, y);
      const state = await page.evaluate(() => {
        const header = document.querySelector(".topbar");
        const rect = header.getBoundingClientRect();
        const tabs = document.querySelector(".tabs").getBoundingClientRect();
        return {
          scrollY: window.scrollY,
          headerTop: rect.top,
          headerBottom: rect.bottom,
          headerHeight: rect.height,
          tabsTop: tabs.top,
          tabsBottom: tabs.bottom,
          position: getComputedStyle(header).position,
        };
      });
      assert(Math.abs(state.headerTop) <= 1,
        path + ` 滚动到 ${y}px 后顶部菜单仍贴住屏幕顶端`,
        JSON.stringify(state));
      assert(state.tabsBottom <= state.headerBottom + 1 && state.tabsTop >= state.headerTop - 1,
        path + ` 滚动到 ${y}px 后两排导航仍完整位于固定顶栏内`,
        JSON.stringify(state));
    }

    await page.evaluate(() => window.scrollTo(0, 0));
    const reset = await page.$eval(".topbar", el => el.getBoundingClientRect().top);
    assert(Math.abs(reset) <= 1, path + " 返回顶部后顶栏位置正常");
    await page.close();
  }

  console.log("\n[PASS] Android-like mobile topbar scroll verification");
} catch (error) {
  console.error("[FAIL] " + (error?.stack || error));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
