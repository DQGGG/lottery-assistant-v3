// Menu navigation checks: centered visible tabs and spatially directional touch navigation.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium";
const PORT = 5193;
const server = spawn("node", ["tools/serve.mjs", String(PORT)], { cwd: process.cwd(), stdio: "ignore" });
await sleep(700);
let browser;

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log("  ✓ " + message);
}

async function swipe(page, selector, dx, dy = 0) {
  await page.$eval(selector, (element, movement) => {
    const startX = 180;
    const startY = 140;
    const start = new Touch({ identifier: 1, target: element, clientX: startX, clientY: startY });
    element.dispatchEvent(new TouchEvent("touchstart", {
      bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start],
    }));
    const end = new Touch({
      identifier: 1, target: element,
      clientX: startX + movement.dx, clientY: startY + movement.dy,
    });
    element.dispatchEvent(new TouchEvent("touchend", {
      bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end],
    }));
  }, { dx, dy });
}

try {
  browser = await puppeteer.launch({
    executablePath: CHROME, headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  for (const path of ["/index.html", "/dlt.html"]) {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(`http://127.0.0.1:${PORT}${path}`, { waitUntil: "networkidle2", timeout: 20000 });

    // 仅保留三个菜单，确认导航组在原显示栏内居中。
    await page.evaluate(() => {
      const ids = [...document.querySelectorAll(".tabs [data-tab]")].map(tab => tab.dataset.tab);
      const keep = new Set(["overview", "generator", "purchase-center"]);
      localStorage.setItem("lottery-assistant-personalization-v1", JSON.stringify({
        hiddenTabs: ids.filter(id => !keep.has(id)), order: [],
      }));
    });
    await page.reload({ waitUntil: "networkidle2" });
    const centered = await page.$eval(".tabs", nav => {
      const visible = [...nav.querySelectorAll("[data-tab]")].filter(tab => !tab.hidden);
      const navRect = nav.getBoundingClientRect();
      const first = visible[0].getBoundingClientRect();
      const last = visible.at(-1).getBoundingClientRect();
      return {
        count: visible.length,
        offset: Math.abs((first.left + last.right) / 2 - (navRect.left + navRect.right) / 2),
        overflow: nav.scrollWidth > nav.clientWidth + 1,
      };
    });
    assert(centered.count === 3 && !centered.overflow && centered.offset <= 2,
      path + " 隐藏菜单后剩余入口整体居中");

    // 手势方向与画面移动一致：左滑进入右侧，右滑进入左侧。
    await page.click('.tabs [data-tab="generator"]');
    await swipe(page, "#panel-generator", -110);
    await page.waitForFunction(() => document.querySelector(".tabs [data-tab].is-active")?.dataset.tab === "purchase-center");
    assert(true, path + " 生成器左滑进入右侧购买中心");

    await swipe(page, "#panel-purchase-center", 110);
    await page.waitForFunction(() => document.querySelector(".tabs [data-tab].is-active")?.dataset.tab === "generator");
    assert(true, path + " 购买中心右滑进入左侧生成器");

    await swipe(page, "#panel-generator", 110);
    await page.waitForFunction(() => document.querySelector(".tabs [data-tab].is-active")?.dataset.tab === "overview");
    assert(true, path + " 生成器右滑进入左侧概览");

    await swipe(page, "#panel-overview", 110);
    const edgeUnchanged = await page.$eval(".tabs [data-tab].is-active", tab => tab.dataset.tab === "overview");
    assert(edgeUnchanged, path + " 最右侧不循环切换");

    // 隐藏中间菜单并调整顺序：滑动只按当前可见 DOM 顺序定位。
    await page.evaluate(() => {
      const ids = [...document.querySelectorAll(".tabs [data-tab]")].map(tab => tab.dataset.tab);
      const order = ["overview", "trend", "insight", "distribution", "lstm", "purchase-center",
        "generator", "rational", "backtest", "prize", "chase", "tools", "science", "data"];
      localStorage.setItem("lottery-assistant-personalization-v1", JSON.stringify({
        hiddenTabs: ["rational"], order: order.filter(id => ids.includes(id)),
      }));
    });
    await page.reload({ waitUntil: "networkidle2" });
    await page.click('.tabs [data-tab="generator"]');
    await swipe(page, "#panel-generator", -110);
    await page.waitForFunction(() => document.querySelector(".tabs [data-tab].is-active")?.dataset.tab === "purchase-center");
    assert(true, path + " 排序变化后左滑进入实际右侧菜单");

    await swipe(page, "#panel-purchase-center", 110);
    await page.waitForFunction(() => document.querySelector(".tabs [data-tab].is-active")?.dataset.tab === "generator");
    await swipe(page, "#panel-generator", -110);
    await page.waitForFunction(() => document.querySelector(".tabs [data-tab].is-active")?.dataset.tab === "backtest");
    assert(true, path + " 隐藏菜单自动跳过且左滑进入实际右侧菜单");

    // 纵向手势和控件上的手势不能误切菜单。
    await swipe(page, "#panel-backtest", 8, 130);
    const afterVertical = await page.$eval(".tabs [data-tab].is-active", tab => tab.dataset.tab);
    assert(afterVertical === "backtest", path + " 纵向滚动不触发菜单切换");

    const action = await page.$("#panel-backtest button");
    if (action) {
      await swipe(page, "#panel-backtest button", -120);
      const afterControl = await page.$eval(".tabs [data-tab].is-active", tab => tab.dataset.tab);
      assert(afterControl === "backtest", path + " 内容区按钮手势不触发菜单切换");
    }

    await page.close();
  }

  console.log("\n[PASS] Menu centering + directional swipe navigation");
} catch (error) {
  console.error("[FAIL] " + (error?.stack || error));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
