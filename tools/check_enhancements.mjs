// 端到端：4 项功能增强
//   1. 胆拖工具显示中奖率 + payback
//   2. 号码体检显示精确单注中奖率
//   3. 奖级 EV 显示盈亏平衡奖池
//   4. 冷热遗漏显示 χ² 异常号
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 5188;
const server = spawn("node", ["tools/serve.mjs", String(PORT)], {
  cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"],
});
await sleep(800);

let exitCode = 0;
try {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  let ssqDrawRevision = 0;
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/data/official-draws.json")) {
      request.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          meta: { sourceStatus: { ssq: "ok", dlt: "ok" } },
          draws: [
            {
              lottery: "ssq", issue: "2026123", date: "2026-12-10",
              front: [1, 2, 3, 4, 5, 6], back: [7],
              prizes: [{ level: 1, amount: ssqDrawRevision ? 6000000 : 5000000, winners: 1 }],
              source: "E2E 模拟数据", sourceUrl: "https://data.17500.cn/ssq_asc.txt",
              officialUrl: "https://www.cwl.gov.cn/",
            },
            {
              lottery: "dlt", issue: "26123", date: "2026-12-10",
              front: [1, 2, 3, 4, 5], back: [6, 7],
              prizes: [{ label: "一等奖", amount: 12000000, winners: 1 }],
              source: "E2E 模拟数据", sourceUrl: "https://data.17500.cn/dlt_asc.txt",
              officialUrl: "https://www.lottery.gov.cn/",
            },
          ],
        }),
      }).catch(() => {});
      return;
    }
    if (url.includes("ssq_asc.txt")) {
      const row = ["2026123", "2026-12-10", "01", "02", "03", "04", "05", "06", "07", ...Array(20).fill("0")].join(" ");
      request.respond({ status: 200, contentType: "text/plain", headers: { "Access-Control-Allow-Origin": `http://127.0.0.1:${PORT}`, "Access-Control-Allow-Credentials": "true" }, body: row + "\n" }).catch(() => {});
      return;
    }
    if (url.includes("dlt_asc.txt")) {
      const row = ["26123", "2026-12-10", "01", "02", "03", "04", "05", "06", "07", ...Array(23).fill("0")].join(" ");
      request.respond({ status: 200, contentType: "text/plain", headers: { "Access-Control-Allow-Origin": `http://127.0.0.1:${PORT}`, "Access-Control-Allow-Credentials": "true" }, body: row + "\n" }).catch(() => {});
      return;
    }
    if (url.includes("findDrawNotice")) {
      console.log(`[E2E] SSQ official request; simulated revision=${ssqDrawRevision}`);
    }
    if (url.includes("ssq_asc.txt")) {
      console.log(`[E2E] SSQ third-party request; simulated revision=${ssqDrawRevision}`);
    }
    if (url.includes("cwl.gov.cn")) {
      request.respond({
        status: 200,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": `http://127.0.0.1:${PORT}`, "Access-Control-Allow-Credentials": "true" },
        body: JSON.stringify({ result: [{
          code: "2026123", date: "2026-12-10",
          red: "01,02,03,04,05,06", blue: "07",
          prizegrades: [{ type: "1", typenum: "1", typemoney: ssqDrawRevision ? "6,000,000" : "5,000,000" }],
        }] }),
      }).catch(() => {});
      return;
    }
    if (url.includes("webapi.sporttery.cn")) {
      request.respond({
        status: 200,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": `http://127.0.0.1:${PORT}`, "Access-Control-Allow-Credentials": "true" },
        body: JSON.stringify({ value: { list: [{
          lotteryDrawNum: "26123", lotteryDrawTime: "2026-12-10",
          lotteryUnsortDrawresult: "01 02 03 04 05 06 07",
          prizeLevelList: [{
            prizeLevel: "一等奖", stakeCount: "1",
            stakeAmount: "12,000,000", stakeAmountFormat: "12000000",
          }],
        }] } }),
      }).catch(() => {});
      return;
    }
    request.continue().catch(() => {});
  });
  await page.evaluateOnNewDocument(() => {
    // The production fetcher intentionally requires Capacitor; emulate only its
    // native-platform gate in this browser test while all data sources stay mocked.
    Object.defineProperty(window, "Capacitor", {
      configurable: true,
      value: { isNativePlatform: () => true },
    });
    localStorage.setItem("lottery-assistant-v3-purchase-center-v1", JSON.stringify([
      {
        id: "e2e-ssq-purchase", lottery: "ssq", issue: "2026123",
        date: "2026-12-11", source: "E2E", status: "待开奖",
        lines: [{ number: "01 02 03 04 05 06 + 07", multiplier: 1, amount: 2 }],
      },
      {
        id: "e2e-dlt-purchase", lottery: "dlt", issue: "26123",
        date: "2026-12-11", source: "E2E", status: "待开奖",
        lines: [{ number: "01 02 03 04 05 + 06 07", multiplier: 1, amount: 3, additional: true }],
      },
    ]));
  });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !/sw|service worker/i.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(`PageError: ${e.message}`));

  console.log("[1] open SSQ");
  await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: "networkidle2", timeout: 20000 });
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true", { timeout: 15000 });

  // The app now automatically checks locally stored pending records on open.
  // Wait for that first check to settle before the explicit re-check/revision assertions below.
  try {
    await page.waitForFunction(() => document.querySelector('#purchaseRecordList [data-record-id="e2e-ssq-purchase"]')?.textContent.includes("一等奖"), { timeout: 15000 });
    console.log("[1.1] SSQ startup auto-check completed");
  } catch (error) {
    const startupCheckDebug = await page.evaluate(() => ({
      recordText: document.querySelector('#purchaseRecordList [data-record-id="e2e-ssq-purchase"]')?.textContent || "",
      checkNotice: document.querySelector("#purchaseCheckNotice")?.textContent || "",
      storedRecords: localStorage.getItem("lottery-assistant-v3-purchase-center-v1"),
      nativePlatform: window.Capacitor?.isNativePlatform?.(),
    }));
    console.log("  startup auto-check debug:", JSON.stringify(startupCheckDebug));
    throw error;
  }

  // ===== 胆拖工具 =====
  console.log("[2] 胆拖工具：点计算");
  await page.evaluate(() => document.querySelector('[data-tab="tools"]').click());
  await sleep(300);
  await page.evaluate(() => document.querySelector("#btnCalcDanTuo")?.click());
  await sleep(200);
  const dantuoText = await page.evaluate(() => document.querySelector("#danTuoResult")?.textContent || "");
  console.log("  dantuo result:", dantuoText.slice(0, 200));

  await page.evaluate(() => document.querySelector("#btnCalcComplex")?.click());
  await sleep(200);
  const complexText = await page.evaluate(() => document.querySelector("#complexResult")?.textContent || "");
  console.log("  complex result:", complexText.slice(0, 200));

  // ===== 号码体检 =====
  console.log("[3] 号码体检：分析一注");
  await page.evaluate(() => {
    const r = document.querySelector("#manualReds");
    if (r) r.value = "03 11 18 22 27 31";
    const b = document.querySelector("#manualBlue");
    if (b) b.value = "08";
  });
  await page.evaluate(() => document.querySelector("#btnAnalyseTicket")?.click());
  await sleep(200);
  const checkup = await page.evaluate(() => document.querySelector("#ticketAnalysis")?.textContent || "");

  // ===== 智能号码识别 + 保存为实体彩票（SSQ） =====
  console.log("[3.5] SSQ 智能识别与保存实体票");
  const recognizeDebug = await page.evaluate(() => {
    const input = document.querySelector("#manualTicketInput");
    const button = document.querySelector("#btnRecognizeManualTicket");
    const candidates = document.querySelector("#manualTicketCandidates");
    input.value = "03 11 18 22 27 31 + 08";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    button.click();
    return { input: input.value, buttonFound: !!button, disabled: button?.disabled,
      containerFound: !!candidates, text: candidates?.textContent, children: candidates?.children.length };
  });
  console.log("  recognize debug:", JSON.stringify(recognizeDebug));
  const ssqCandidate = await page.evaluate(() => {
    const container = document.querySelector("#manualTicketCandidates");
    const button = container?.querySelector("button");
    const result = { html: container?.innerHTML || "", buttonCount: container?.querySelectorAll("button").length || 0 };
    if (button) button.click();
    return result;
  });
  console.log("  candidate debug:", JSON.stringify(ssqCandidate));
  if (!ssqCandidate.buttonCount) throw new Error("SSQ smart recognition produced no selectable candidate button");
  const ssqCandidateState = await page.evaluate(() => ({
    reds: document.querySelector("#manualReds")?.value,
    blue: document.querySelector("#manualBlue")?.value,
    saveHidden: document.querySelector("#btnSaveManualTicket")?.hidden,
    analysis: document.querySelector("#ticketAnalysis")?.textContent || "",
    candidates: document.querySelector("#manualTicketCandidates")?.textContent || "",
  }));
  console.log("  candidate selection state:", JSON.stringify(ssqCandidateState));
  await page.waitForFunction(() => !document.querySelector("#btnSaveManualTicket")?.hidden, { timeout: 10000 });
  const ssqSmart = await page.evaluate(() => ({
    reds: document.querySelector("#manualReds")?.value,
    blue: document.querySelector("#manualBlue")?.value,
    report: document.querySelector("#ticketAnalysis")?.textContent || "",
  }));
  await page.evaluate(() => document.querySelector("#btnSaveManualTicket")?.click());
  const ssqEntryDebug = await page.evaluate(() => ({
    formExists: !!document.querySelector("#purchaseEntryForm"),
    formHidden: document.querySelector("#purchaseEntryForm")?.hidden,
    activeTab: document.querySelector("#tab-purchase-center")?.getAttribute("aria-selected"),
    activePanel: document.querySelector("#panel-purchase-center")?.className,
    number: document.querySelector("#purchaseEntryLines [data-number]")?.value,
    source: document.querySelector("#purchaseSource")?.value,
  }));
  console.log("  purchase entry debug:", JSON.stringify(ssqEntryDebug));
  await page.waitForFunction(() => !document.querySelector("#purchaseEntryForm")?.hidden, { timeout: 10000 });
  const ssqSave = await page.evaluate(() => ({
    number: document.querySelector("#purchaseEntryLines [data-number]")?.value,
    source: document.querySelector("#purchaseSource")?.value,
  }));

  // ===== 启动自动核奖 + 官方数据更正留痕（SSQ） =====
  // Startup auto-check has already completed above; verify its original 5m snapshot.
  const initialSsqSnapshot = await page.evaluate(() => {
    const records = JSON.parse(localStorage.getItem("lottery-assistant-v3-purchase-center-v1") || "[]");
    const record = records.find((item) => item.id === "e2e-ssq-purchase");
    return record?.checkedDrawSnapshot || record?.lines?.[0]?.checkResult?.drawSnapshot || "";
  });
  if (!initialSsqSnapshot.includes("5000000")) {
    throw new Error(`Expected initial SSQ prize snapshot of 5000000, got: ${initialSsqSnapshot}`);
  }
  const ssqPrizeCheck = await page.evaluate(() => document.querySelector('#purchaseRecordList [data-record-id="e2e-ssq-purchase"]')?.textContent || "");
  ssqDrawRevision = 1;
  await page.evaluate(() => document.querySelector('#purchaseRecordList [data-record-id="e2e-ssq-purchase"] .purchase-record-actions button')?.click());
  try {
    await page.waitForFunction(() => document.querySelector('#purchaseRecordList [data-record-id="e2e-ssq-purchase"]')?.textContent.includes("核奖修订记录（1）"), { timeout: 5000 });
  } catch (error) {
    const revisionDebug = await page.evaluate(() => {
      const records = JSON.parse(localStorage.getItem("lottery-assistant-v3-purchase-center-v1") || "[]");
      const record = records.find((item) => item.id === "e2e-ssq-purchase");
      return {
        revisions: record?.revisions?.length || 0,
        checkedDrawSnapshot: record?.checkedDrawSnapshot || null,
        checkResult: record?.lines?.map((line) => line.checkResult || null) || [],
        cardText: document.querySelector('#purchaseRecordList [data-record-id="e2e-ssq-purchase"]')?.textContent || "",
        buttonText: document.querySelector('#purchaseRecordList [data-record-id="e2e-ssq-purchase"] .purchase-record-actions button')?.textContent || "",
      };
    });
    console.log("[E2E] revision failure diagnostics:", JSON.stringify(revisionDebug));
    throw error;
  }
  const ssqRevision = await page.evaluate(() => document.querySelector('#purchaseRecordList [data-record-id="e2e-ssq-purchase"]')?.textContent || "");

  // ===== 奖级 EV 显示盈亏平衡奖池 =====
  console.log("[4] 奖级 EV：盈亏平衡奖池");
  await page.evaluate(() => document.querySelector('[data-tab="prize"]').click());
  await sleep(400);
  const prizeText = await page.evaluate(() => document.querySelector("#ssqPrizeBatchSummary")?.textContent || "");

  // ===== 冷热遗漏 χ² =====
  console.log("[5] 冷热遗漏：χ² 异常号");
  await page.evaluate(() => document.querySelector('[data-tab="insight"]').click());
  await sleep(400);
  const insightChips = await page.evaluate(() => document.querySelector("#insightChips")?.textContent || "");

  // ===== 大乐透智能号码识别 + 保存为实体彩票 =====
  console.log("[6] open DLT and verify smart input");
  await page.goto(`http://127.0.0.1:${PORT}/dlt.html`, { waitUntil: "networkidle2", timeout: 20000 });
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true", { timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-tab="tools"]')?.click());
  await page.evaluate(() => {
    document.querySelector("#manualTicketInput").value = "03 11 18 22 31 + 04 09";
    document.querySelector("#btnRecognizeManualTicket").click();
  });
  await page.waitForFunction(() => !!document.querySelector("#manualTicketCandidates button"), { timeout: 5000 });
  await page.evaluate(() => document.querySelector("#manualTicketCandidates button")?.click());
  await page.waitForFunction(() => !document.querySelector("#btnSaveManualTicket")?.hidden, { timeout: 5000 });
  const dltSmart = await page.evaluate(() => ({
    front: document.querySelector("#manualFront")?.value,
    back: document.querySelector("#manualBack")?.value,
    report: document.querySelector("#ticketAnalysis")?.textContent || "",
  }));
  await page.evaluate(() => document.querySelector("#btnSaveManualTicket")?.click());
  await page.waitForFunction(() => !document.querySelector("#purchaseEntryForm")?.hidden, { timeout: 5000 });
  const dltSave = await page.evaluate(() => ({
    number: document.querySelector("#purchaseEntryLines [data-number]")?.value,
    source: document.querySelector("#purchaseSource")?.value,
  }));

  // ===== 官方自动核奖（DLT 追加投注奖金） =====
  await page.evaluate(() => document.querySelector("#purchaseRecordList .purchase-record-actions button")?.click());
  await page.waitForFunction(() => document.querySelector('#purchaseRecordList [data-record-id="e2e-dlt-purchase"]')?.textContent.includes("一等奖"), { timeout: 5000 });
  const dltPrizeCheck = await page.evaluate(() => document.querySelector("#purchaseRecordList")?.textContent || "");

  console.log("  SSQ smart/save:", JSON.stringify({ ssqSmart, ssqSave }));
  console.log("  DLT smart/save:", JSON.stringify({ dltSmart, dltSave }));
  console.log("  DLT smart/save:", JSON.stringify({ dltSmart, dltSave }));

  const checks = [
    ["胆拖：显示中奖率", dantuoText.includes("中奖") || dantuoText.includes("中一")],
    ["胆拖：显示 payback", dantuoText.includes("payback") || dantuoText.includes("回报") || dantuoText.includes("期望")],
    ["复式：显示中奖率", complexText.includes("中奖") || complexText.includes("中一")],
    ["体检：显示精确中奖率", checkup.includes("中一注") || checkup.includes("精确") || checkup.includes("期望回报")],
    ["奖级：盈亏平衡奖池", prizeText.includes("盈亏平衡") || prizeText.includes("breakeven")],
    ["冷热：χ² chip 文案", insightChips.includes("χ²") || insightChips.includes("严格") || insightChips.includes("Bonferroni") || insightChips.includes("z=")],
    ["双色球智能识别填入号码", ssqSmart.reds === "03 11 18 22 27 31" && ssqSmart.blue === "08"],
    ["双色球识别后生成体检报告", ssqSmart.report.length > 20],
    ["双色球保存实体票转入购买表单", ssqSave.number === "03 11 18 22 27 31 + 08" && ssqSave.source === "实体彩票"],
    ["大乐透智能识别填入号码", dltSmart.front === "03 11 18 22 31" && dltSmart.back === "04 09"],
    ["大乐透识别后生成体检报告", dltSmart.report.length > 20],
    ["大乐透保存实体票转入购买表单", dltSave.number === "03 11 18 22 31 + 04 09" && dltSave.source === "实体彩票"],
    ["双色球官方核奖显示奖级和奖金", ssqPrizeCheck.includes("一等奖") && ssqPrizeCheck.includes("¥5000000.00")],
    ["双色球官方更正生成修订记录", ssqRevision.includes("核奖修订记录（1）") && ssqRevision.includes("¥6000000.00")],
    ["大乐透官方核奖包含追加奖金", dltPrizeCheck.includes("一等奖") && dltPrizeCheck.includes("¥21600000.00")],
  ];
  let pass = 0;
  for (const [n, ok] of checks) {
    console.log(`  ${ok ? "✓" : "✗"} ${n}`);
    if (ok) pass++;
  }
  console.log(`\n[6] console.error: ${errors.length}`);
  errors.slice(0, 3).forEach((e) => console.log(`    ! ${e}`));
  if (pass !== checks.length || errors.length) {
    console.log(`\n[FAIL] ${pass}/${checks.length}, errors=${errors.length}`);
    if (insightChips.length < 50) console.log("  insightChips text was:", JSON.stringify(insightChips));
    exitCode = 1;
  } else {
    console.log(`\n[PASS] ${pass}/${checks.length} · 0 错误 · 4 项增强全部生效`);
  }
  await browser.close();
} catch (err) {
  console.error(`[ERROR] ${err.message}`);
  console.error(err.stack);
  exitCode = 1;
} finally {
  server.kill();
  process.exit(exitCode);
}
