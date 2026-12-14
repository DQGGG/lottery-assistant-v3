// Phase 5 performance and device-compatibility baseline.
// Uses local assets only; does not mutate app data or browser storage.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium";
const PORT = 5193;
const HOST = `http://127.0.0.1:${PORT}`;
const VIEWPORTS = [
  { name: "small-mobile", width: 360, height: 740, mobile: true },
  { name: "standard-mobile", width: 390, height: 844, mobile: true },
  { name: "tablet", width: 768, height: 1024, mobile: true },
  { name: "desktop", width: 1280, height: 800, mobile: false },
];
const PAGES = [
  { path: "/index.html", id: "ssq", tabs: ["trend", "generator", "purchase-center"] },
  { path: "/dlt.html", id: "dlt", tabs: ["trend", "generator", "purchase-center"] },
];

const server = spawn("node", ["tools/serve.mjs", String(PORT)], {
  cwd: process.cwd(),
  stdio: "ignore",
});
let browser;
const failures = [];

try {
  await sleep(700);
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  for (const viewport of VIEWPORTS) {
    for (const pageDef of PAGES) {
      const page = await browser.newPage();
      await page.setViewport({
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        isMobile: viewport.mobile,
        hasTouch: viewport.mobile,
      });
      const consoleErrors = [];
      const failedLocalRequests = [];
      page.on("console", message => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      page.on("requestfailed", request => {
        if (request.url().startsWith(HOST)) {
          failedLocalRequests.push(`${request.url()} — ${request.failure()?.errorText || "failed"}`);
        }
      });

      try {
        await page.goto(`${HOST}${pageDef.path}`, {
          waitUntil: "networkidle2",
          timeout: 30000,
        });
        await page.waitForSelector(".tabs .tab[data-tab='overview']");
        const metrics = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0];
          const paints = performance.getEntriesByType("paint");
          const resources = performance.getEntriesByType("resource");
          const localResources = resources.filter(item => item.name.startsWith(location.origin));
          return {
            viewport: { width: innerWidth, height: innerHeight },
            documentWidth: document.documentElement.scrollWidth,
            documentClientWidth: document.documentElement.clientWidth,
            horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            domContentLoadedMs: Math.round(nav?.domContentLoadedEventEnd || 0),
            loadMs: Math.round(nav?.loadEventEnd || 0),
            firstContentfulPaintMs: Math.round(paints.find(item => item.name === "first-contentful-paint")?.startTime || 0),
            localResourceCount: localResources.length,
            localTransferBytes: localResources.reduce((sum, item) => sum + (item.transferSize || 0), 0),
            jsHeapUsedBytes: performance.memory?.usedJSHeapSize ?? null,
            tabCount: document.querySelectorAll(".tabs .tab").length,
          };
        });

        console.log(`[${viewport.name} / ${pageDef.id}] ${JSON.stringify(metrics)}`);
        if (metrics.horizontalOverflow) {
          failures.push(`${viewport.name}/${pageDef.id}: 页面横向溢出 ${metrics.documentWidth} > ${metrics.documentClientWidth}`);
        }
        if (!metrics.tabCount) failures.push(`${viewport.name}/${pageDef.id}: 导航标签未加载`);
        if (metrics.firstContentfulPaintMs > 8000) {
          failures.push(`${viewport.name}/${pageDef.id}: 首次内容绘制超过 8 秒`);
        }
        if (metrics.loadMs > 12000) {
          failures.push(`${viewport.name}/${pageDef.id}: 页面 load 超过 12 秒`);
        }

        for (const error of failedLocalRequests) failures.push(`${viewport.name}/${pageDef.id}: 本地资源加载失败：${error}`);
        for (const error of consoleErrors) failures.push(`${viewport.name}/${pageDef.id}: 控制台错误：${error}`);

        // Exercise representative navigation on each viewport without changing persisted data.
        for (const tab of pageDef.tabs) {
          const button = await page.$(`.tabs .tab[data-tab="${tab}"]`);
          if (button) {
            await button.click();
            await page.waitForFunction(name =>
              document.querySelector(`.tabs .tab[data-tab="${name}"]`)?.classList.contains("is-active"),
              { timeout: 5000 },
              tab,
            );
          }
        }
      } catch (error) {
        failures.push(`${viewport.name}/${pageDef.id}: ${error?.message || error}`);
      } finally {
        await page.close();
      }
    }
  }
} catch (error) {
  failures.push(error?.stack || String(error));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

if (failures.length) {
  console.error(`[FAIL] Phase 5 audit: ${failures.length} issue(s)`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exitCode = 1;
} else {
  console.log("[PASS] Phase 5 performance/device baseline");
}
