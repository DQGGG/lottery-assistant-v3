import { $, \u0024\u0024 as queryAll, clamp, pad2, parseNumList } from "./utils.js";
const \u0024\u0024 = queryAll;
import { setupPurchaseCenter, transferPurchasedHistoryTickets } from "./purchase-center.js";
import { parseTicketCandidates } from "./purchase-center-domain.js";
import { loadDraws, readEmbedded } from "./data.js";
import { refreshLiveDraws } from "./realtime-draws.js";
import { setupAppDataMigration } from "./app-data-migration.js";
import { showPurchaseTransferDialog } from "./purchase-transfer-dialog.js";
import { setupPersonalization } from "./personalization.js";
import { setupOverviewLayout } from "./overview-layout.js";
import { showAppConfirm } from "./app-confirm-dialog.js";
setupPersonalization();
setupOverviewLayout();
import {
  freqFromDraws,
  missCounts,
  topN,
  sumOf,
  spanOf,
  RED_MAX,
  BLUE_MAX,
} from "./stats.js";
import { renderBars } from "./chart.js";
import { renderTrend } from "./trend-chart.js";
import { generateTickets } from "./generator.js";
import { generateAdvanced } from "./advanced-sampler.js";
import { setupLstmController, updateLstmDraws } from "./lstm-controller.js";
import { renderBettingPanel } from "./rational-betting-ui.js";
import {
  renderSsqPrizePanel, setupSsqChasePanel, setupSsqBacktestPanel,
} from "./ssq-betting-ui.js";
import {
  oddEvenRatio,
  bigSmallRatio,
  primeCompositeRatio,
  path012Ratio,
  zoneRatio,
  acValue,
  consecutiveGroups,
  maxSameTail,
  groupBy,
  histogram,
} from "./distribution.js";
import { redChi, blueChi, chiSquaredPValue } from "./chi-square.js";
import { danTuoTickets, complexTickets, combinations, priceOf } from "./combinatorics.js";
import { analyzeDantuo, analyzeComplex, singleTicketAnalysis } from "./dantuo-prize.js";
import { buildTrendMatrix } from "./trend.js";
import { missStats, missStatsWithSignificance } from "./miss-stats.js";
import {
  buildCooccurrenceMatrix,
  topPartners,
  liftOf,
  extremePairs,
  INDEPENDENT_LIFT_BASELINE,
} from "./cooccurrence.js";
import { renderTimeSeries } from "./timeseries.js";
import {
  nextDrawTime,
  saleCutoffOf,
  diffDuration,
  formatChinaTime,
  nextIssueOf,
} from "./countdown.js";
import {
  setupTabs,
  setupTheme,
  renderLatest,
  renderHeroMeta,
  renderRank,
  renderTable,
  renderInsightChips,
  renderTickets,
  formatTicketLine,
  copyToClipboard,
  renderTicketAnalysis,
  showLoadError,
  showDataSourceBanner,
  setRefreshLoading,
  readWinSize,
  readGeneratorConfig,
  showGenError,
  setGenDiagnostics,
  toast,
} from "./ui.js";

const state = {
  meta: {},
  draws: [],
  winSize: 200,
  freqAllRed: null,
  freqAllBlue: null,
  freqRecentRed: null,
  freqRecentBlue: null,
  missRed: null,
  missBlue: null,
  tableRows: [],
  lastTickets: [],
};

function computeStats() {
  state.freqAllRed = freqFromDraws(state.draws, "reds", RED_MAX);
  state.freqAllBlue = freqFromDraws(state.draws, "blue", BLUE_MAX);
  const recent = state.draws.slice(-state.winSize);
  state.freqRecentRed = freqFromDraws(recent, "reds", RED_MAX);
  state.freqRecentBlue = freqFromDraws(recent, "blue", BLUE_MAX);
  state.missRed = missCounts(state.draws, "reds", RED_MAX);
  state.missBlue = missCounts(state.draws, "blue", BLUE_MAX);
  // χ² 显著性检验：找统计上"严格异常"的号码（Bonferroni 修正）
  state.chiSquareRed = missStatsWithSignificance(state.draws, RED_MAX, 6, "reds");
  state.chiSquareBlue = missStatsWithSignificance(state.draws, BLUE_MAX, 1, "blue");
}

function renderOverviewAndInsight() {
  const latest = state.draws[state.draws.length - 1];
  renderHeroMeta(state.meta, state.draws);
  renderLatest(latest);

  renderBars($("#chartRedAll"), state.freqAllRed, RED_MAX, "red");
  renderBars($("#chartBlueAll"), state.freqAllBlue, BLUE_MAX, "blue");
  renderRank($("#rankRedRecent"), topN(state.freqRecentRed, 8, RED_MAX));
  renderRank($("#rankBlueRecent"), topN(state.freqRecentBlue, 6, BLUE_MAX));

  renderBars($("#chartRedMiss"), state.missRed, RED_MAX, "miss", { unit: "期" });
  renderBars($("#chartBlueMiss"), state.missBlue, BLUE_MAX, "miss", { unit: "期" });
  renderInsightChips(state);

  renderDataTable();
}

function renderTrendPanel() {
  const win = Number($("#trendWindow").value || 50);
  const showStats = $("#trendShowStats")?.checked !== false;
  const rows = buildTrendMatrix(state.draws, win);
  // 统计是基于全量数据还是当前窗口？业界惯例是基于当前可视范围。
  const windowedDraws = state.draws.slice(-win);
  const redStats = showStats ? missStats(windowedDraws, RED_MAX, "reds") : null;
  const blueStats = showStats ? missStats(windowedDraws, BLUE_MAX, "blue") : null;
  renderTrend($("#trendRed"), rows, { size: RED_MAX, kind: "red", stats: redStats });
  renderTrend($("#trendBlue"), rows, { size: BLUE_MAX, kind: "blue", stats: blueStats });
}

function renderRatioList(el, entries, top = 8) {
  el.innerHTML = "";
  const totalCount = entries.reduce((a, b) => a + b[1], 0);
  const max = entries[0]?.[1] || 1;
  const items = entries.slice(0, top);
  for (const [k, v] of items) {
    const pct = ((v / totalCount) * 100).toFixed(1);
    const w = Math.round((v / max) * 100);
    const li = document.createElement("li");
    li.innerHTML = `
      <div class="ratio-row">
        <span class="ratio-key">${k}</span>
        <span class="ratio-bar"><i style="width:0%"></i></span>
        <span class="ratio-val">${v} · ${pct}%</span>
      </div>
    `;
    el.appendChild(li);
    // 下一帧再设置真实宽度，触发 CSS 过渡
    requestAnimationFrame(() => {
      const fill = li.querySelector(".ratio-bar i");
      if (fill) fill.style.width = `${w}%`;
    });
  }
}

function renderDistributionPanel() {
  const draws = state.draws;
  renderRatioList($("#distOddEven"), groupBy(draws, (r) => oddEvenRatio(r)));
  renderRatioList($("#distBigSmall"), groupBy(draws, (r) => bigSmallRatio(r)));
  renderRatioList($("#distPrime"), groupBy(draws, (r) => primeCompositeRatio(r)));
  renderRatioList($("#dist012"), groupBy(draws, (r) => path012Ratio(r)));
  renderRatioList($("#distZone"), groupBy(draws, (r) => zoneRatio(r)));
  const acEntries = groupBy(draws, (r) => String(acValue(r)))
    .sort((a, b) => Number(a[0]) - Number(b[0]));
  renderRatioList($("#distAC"), acEntries, 11);

  // 和值分布直方图：用现有 renderBars 需要定长数组，转成 [0..N] 形式
  const sums = draws.map((d) => sumOf(d.reds));
  const spans = draws.map((d) => spanOf(d.reds));
  drawHistogram($("#chartSum"), sums, 21, 183);
  drawHistogram($("#chartSpan"), spans, 5, 32);

  renderTimeSeriesPanel();
  renderCooccurrencePanel();
}

function renderTimeSeriesPanel() {
  const container = $("#tsChart");
  if (!container) return;
  const kind = $("#tsKind")?.value || "sum";
  const winSel = $("#tsWindow")?.value || "300";
  const ma = clamp(Number($("#tsMA")?.value || 30), 1, 200);
  const len = winSel === "all" ? state.draws.length : Math.min(state.draws.length, Number(winSel));
  const slice = state.draws.slice(-len);
  renderTimeSeries(container, slice, kind, { window: ma });
}

function renderCooccurrencePanel() {
  const container = $("#partnerList");
  const extreme = $("#extremePairs");
  if (!container || !extreme) return;
  if (!state.coMatrix) {
    state.coMatrix = buildCooccurrenceMatrix(state.draws);
  }
  const m = state.coMatrix;
  const num = clamp(Number($("#partnerNum")?.value || 6), 1, 33);
  const k = clamp(Number($("#partnerK")?.value || 8), 3, 32);
  const partners = topPartners(m, num, k);
  container.innerHTML = "";
  for (const [n, count] of partners) {
    const lift = liftOf(m, state.freqAllRed, state.draws.length, num, n);
    const li = document.createElement("li");
    li.innerHTML = `
      <span class="ball red" style="width:26px;height:26px;font-size:11px;box-shadow:none">${pad2(n)}</span>
      <span class="muted" style="margin-left:auto; font-family:var(--mono); font-size:12px">
        ×&nbsp;<strong style="color:var(--text)">${count}</strong>
        &nbsp;·&nbsp; lift <strong style="color:${liftColor(lift)}">${lift.toFixed(2)}</strong>
      </span>
    `;
    container.appendChild(li);
  }

  // 极端对
  const ex = extremePairs(m, state.freqAllRed, state.draws.length, 8);
  extreme.innerHTML = "";
  for (const p of ex) {
    const li = document.createElement("li");
    li.innerHTML = `
      <span class="ball red" style="width:24px;height:24px;font-size:10px;box-shadow:none">${pad2(p.a)}</span>
      <span class="ball red" style="width:24px;height:24px;font-size:10px;box-shadow:none">${pad2(p.b)}</span>
      <span class="muted" style="margin-left:auto; font-family:var(--mono); font-size:12px">
        ×&nbsp;${p.count} · lift <strong style="color:${liftColor(p.lift)}">${p.lift.toFixed(2)}</strong>
      </span>
    `;
    extreme.appendChild(li);
  }
}

function liftColor(lift) {
  // 接近独立基线（≈0.86）= 中性；偏离越远越黄
  const base = INDEPENDENT_LIFT_BASELINE;
  const dev = Math.abs(lift - base);
  if (dev < 0.05) return "var(--acid)";
  if (dev < 0.15) return "var(--gold)";
  return "var(--red-2)";
}

function drawHistogram(container, values, min, max) {
  const buckets = Array(max - min + 1).fill(0);
  for (const v of values) {
    if (v >= min && v <= max) buckets[v - min]++;
  }
  // 用一个"伪 1-indexed"数组喂给 renderBars（它忽略 index 0）
  const arr = [0, ...buckets];
  renderBars(container, arr, buckets.length, "red", { unit: "期" });
}

function renderScience() {
  const rc = redChi(state.draws);
  const bc = blueChi(state.draws);
  const pR = chiSquaredPValue(rc.chi, rc.df);
  const pB = chiSquaredPValue(bc.chi, bc.df);

  $("#chiRed").textContent = rc.chi.toFixed(2);
  $("#pRed").textContent = formatP(pR);
  $("#rejectRed").innerHTML = verdictChip(pR);
  $("#chiBlue").textContent = bc.chi.toFixed(2);
  $("#pBlue").textContent = formatP(pB);
  $("#rejectBlue").innerHTML = verdictChip(pB);

  const rRej = pR < 0.05, bRej = pB < 0.05;
  let verdict;
  if (!rRej && !bRej) {
    verdict = `红球 p=${formatP(pR)}、蓝球 p=${formatP(pB)}，两者都 <strong>显著大于 0.05</strong>。
      统计上没有证据拒绝"均匀分布"假设——换句话说，
      <strong>历史数据与"完全随机摇出"完全一致</strong>。
      "冷号热号"只是随机波动的自然产物，不构成下期的预测依据。`;
  } else if (rRej && !bRej) {
    verdict = `红球 p=${formatP(pR)} < 0.05，观察到显著偏差；蓝球 p=${formatP(pB)} 未显著。
      红球偏差可能来自摇奖设备物理不对称、样本量、或碰巧的极端情况。
      <strong>显著性 ≠ 可预测性</strong>，它只告诉你"均匀假设在此样本下成立/不成立"。`;
  } else {
    verdict = `红球 p=${formatP(pR)}、蓝球 p=${formatP(pB)}，存在显著偏差。
      这不代表"冷号会补"，更可能的解释是：摇奖装置的物理随机性不完美。
      即便如此，<strong>下一期仍然是独立同分布的随机抽取</strong>。`;
  }
  $("#scienceVerdict").innerHTML = verdict + "<br/><br/>"
    + `<em class="muted">样本：${state.draws.length} 期（${state.draws[0].issue} – ${state.draws[state.draws.length - 1].issue}）</em>`;
}

function formatP(p) {
  if (p < 0.0001) return "< 0.0001";
  return p.toFixed(4);
}

function verdictChip(p) {
  if (p < 0.05) {
    return `<span class="chip chip-warn">拒绝（p&lt;0.05）</span>`;
  }
  return `<span class="chip chip-ok">不拒绝（数据与均匀一致）</span>`;
}

function readDataLimit() {
  const value = $("#dataLimit")?.value || "50";
  return value === "all" ? Infinity : Number(value);
}

function limitDataRows(rows) {
  const limit = readDataLimit();
  const ordered = rows.slice().reverse();
  return Number.isFinite(limit) ? ordered.slice(0, limit) : ordered;
}

function filterDataRows(query) {
  const q = query.trim();
  if (!q) return state.draws;
  const qLower = q.toLowerCase();
  const blueMatch = q.match(/(?:蓝|blue|b)\s*0?(\d{1,2})/i);
  const blue = blueMatch ? Number(blueMatch[1]) : null;
  const redNums = blueMatch ? [] : parseNumList(q, 1, 33);

  return state.draws.filter((d) => {
    const textHit = String(d.issue).includes(q) || String(d.date || "").toLowerCase().includes(qLower);
    const redHit = redNums.length > 0 && redNums.every((n) => d.reds.includes(n));
    const blueHit = blue != null && d.blue === blue;
    return textHit || redHit || blueHit;
  });
}

function renderDataTable() {
  const q = ($("#qIssue")?.value || "").trim();
  const rows = limitDataRows(filterDataRows(q));
  state.tableRows = rows;
  const scope = readDataLimit() === Infinity ? "全部" : `最近 ${readDataLimit()} 期`;
  const prefix = q ? `搜索 "${q}"` : scope;
  renderTable(rows, `${prefix}：显示 ${rows.length} 条；总数据 ${state.draws.length} 期（倒序）。`);
}

function exportCurrentCsv() {
  const rows = state.tableRows;
  const lines = [["issue", "date", "reds", "blue"].join(",")];
  for (const d of rows) {
    lines.push([d.issue, d.date || "", d.reds.map(pad2).join(" "), pad2(d.blue)].map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","));
  }
  const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ssq-data-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function recognizeManualTicket() {
  const result = parseTicketCandidates("ssq", $("#manualTicketInput")?.value || "");
  const container = $("#manualTicketCandidates");
  if (!container) return;
  container.replaceChildren();
  const message = document.createElement("span");
  message.className = "meta";
  message.textContent = result.message;
  container.append(message);
  result.candidates.forEach((candidate, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn ghost";
    button.textContent = result.candidates.length > 1
      ? `候选 ${index + 1}：${candidate.value}`
      : `确认号码：${candidate.value}`;
    button.addEventListener("click", () => {
      const [redText, blueText] = candidate.value.split("+").map((part) => part.trim());
      $("#manualReds").value = redText;
      $("#manualBlue").value = blueText;
      container.replaceChildren();
      analyseManualTicket();
    });
    container.append(button);
  });
}

function saveManualTicketAsEntity() {
  const first = $("#manualReds")?.value?.trim();
  const second = $("#manualBlue")?.value?.trim();
  if (!first || !second) return;
  const number = first + " + " + second;
  $("#tab-purchase-center")?.click();
  window.dispatchEvent(new CustomEvent("lottery-assistant:open-purchase-entry", {
    detail: { lottery: "ssq", number },
  }));
}

function analyseManualTicket() {
  const saveButton = $("#btnSaveManualTicket");
  if (saveButton) saveButton.hidden = true;

  const reds = parseNumList($("#manualReds")?.value, 1, 33).sort((a, b) => a - b);
  const blueList = parseNumList($("#manualBlue")?.value, 1, 16);
  if (reds.length !== 6) {
    renderTicketAnalysis({ error: `红球需要 6 个不重复号码（当前 ${reds.length} 个）` });
    return;
  }
  if (blueList.length !== 1) {
    renderTicketAnalysis({ error: `蓝球需要 1 个号码（当前 ${blueList.length} 个）` });
    return;
  }

  const blue = blueList[0];
  const latest = state.draws[state.draws.length - 1];
  const key = reds.join(",");
  const historyHits = state.draws.filter((d) => d.blue === blue && d.reds.join(",") === key);
  const prizeAnalysis = singleTicketAnalysis({ prizeBand: "expected" });
  renderTicketAnalysis({
    reds,
    blue,
    sum: sumOf(reds),
    span: spanOf(reds),
    oddEven: oddEvenRatio(reds),
    bigSmall: bigSmallRatio(reds),
    primeComposite: primeCompositeRatio(reds),
    path012: path012Ratio(reds),
    zone: zoneRatio(reds),
    ac: acValue(reds),
    consecutiveGroups: consecutiveGroups(reds),
    maxSameTail: maxSameTail(reds),
    repeatReds: latest ? reds.filter((n) => latest.reds.includes(n)) : [],
    repeatBlue: latest ? latest.blue === blue : false,
    historyHits,
    prizeAnalysis,
  });
  if (saveButton) saveButton.hidden = false;
}

function renderTools() {
  $("#btnCalcDanTuo").addEventListener("click", () => {
    try {
      const danCount = Number($("#danCount").value);
      const tuoCount = Number($("#tuoCount").value);
      const blueCount = Number($("#blueCount").value);
      const n = danTuoTickets({ danCount, tuoCount, blueCount });
      // 中奖率分析（精确）
      const analysis = analyzeDantuo({ danCount, tuoCount, blueCount, prizeBand: "expected" });
      $("#danTuoResult").innerHTML = renderTicketsWithPrize(n, analysis);
    } catch (e) {
      $("#danTuoResult").innerHTML = `<span class="chip chip-warn">${e.message}</span>`;
    }
  });
  $("#btnCalcComplex").addEventListener("click", () => {
    try {
      const red = Number($("#complexRed").value);
      const blue = Number($("#complexBlue").value);
      const n = complexTickets(red, blue);
      const analysis = analyzeComplex({ redCount: red, blueCount: blue, prizeBand: "expected" });
      $("#complexResult").innerHTML = renderTicketsWithPrize(n, analysis);
    } catch (e) {
      $("#complexResult").innerHTML = `<span class="chip chip-warn">${e.message}</span>`;
    }
  });
  $("#btnAnalyseTicket").addEventListener("click", analyseManualTicket);
  $("#btnRecognizeManualTicket")?.addEventListener("click", recognizeManualTicket);
  $("#btnSaveManualTicket")?.addEventListener("click", saveManualTicketAsEntity);
  ["#manualTicketInput", "#manualReds", "#manualBlue"].forEach((selector) => {
    $(selector)?.addEventListener("input", () => {
      const saveButton = $("#btnSaveManualTicket");
      if (saveButton) saveButton.hidden = true;
    });
  });
  $("#manualReds").addEventListener("keydown", (e) => {
    if (e.key === "Enter") analyseManualTicket();
  });
  $("#manualBlue").addEventListener("keydown", (e) => {
    if (e.key === "Enter") analyseManualTicket();
  });

  const ref = $("#refTable");
  ref.innerHTML = "";
  for (const r of [6, 7, 8, 9, 10, 12, 15, 20]) {
    const n = combinations(r, 6);
    const tr = document.createElement("tr");
    tr.innerHTML = `<td class="mono">${r}</td><td class="mono">${n.toLocaleString()}</td><td class="mono">${priceOf(n).toLocaleString()}</td>`;
    ref.appendChild(tr);
  }
}

function onGenerate() {
  const recent = state.draws.slice(-state.winSize);
  const freqR = freqFromDraws(recent, "reds", RED_MAX);
  const freqB = freqFromDraws(recent, "blue", BLUE_MAX);
  const cfg = readGeneratorConfig();
  const lastDraw = state.draws[state.draws.length - 1];
  const avoidLast = cfg.avoidLast && lastDraw ? lastDraw.reds : [];
  const engine = $("#engine")?.value || "legacy";
  const seed = $("#seedInput")?.value?.trim() || null;

  try {
    if (engine === "legacy") {
      runLegacyGenerator({ freqR, freqB, cfg, avoidLast });
    } else {
      runAdvancedGenerator({
        freqR, freqB,
        totalDraws: recent.length,
        cfg, avoidLast, engine, seed,
      });
    }
  } catch (e) {
    state.lastTickets = [];
    $("#btnCopyAll").disabled = true;
    $("#btnSaveTickets").disabled = true;
    showGenError(e.message || String(e));
    setGenDiagnostics("");
    renderSamplerDiagnostics(null);
  }
}

function runLegacyGenerator({ freqR, freqB, cfg, avoidLast }) {
  const result = generateTickets({
    freqR, freqB,
    strategyRed: cfg.strategyRed,
    strategyBlue: cfg.strategyBlue,
    alpha: cfg.alpha,
    constraints: cfg.constraints,
    count: cfg.count,
    optimize: cfg.optimize,
    includeRed: cfg.includeRed,
    excludeRed: cfg.excludeRed,
    excludeBlue: cfg.excludeBlue,
    avoidLast,
  });
  state.lastTickets = result.tickets;
  renderTickets(result.tickets, { tries: result.tries, failureReasons: result.failureReasons });
  $("#btnCopyAll").disabled = result.tickets.length === 0;
  $("#btnSaveTickets").disabled = result.tickets.length === 0;
  const parsed = [
    cfg.includeRed.length ? `胆码 ${cfg.includeRed.length}` : "",
    cfg.excludeRed.length ? `排除红 ${cfg.excludeRed.length}` : "",
    cfg.excludeBlue.length ? `排除蓝 ${cfg.excludeBlue.length}` : "",
    cfg.optimize === "diverse" ? "低撞号/分散覆盖已启用" : "",
  ].filter(Boolean).join(" · ");
  setGenDiagnostics(
    `经典引擎 · 已生成 ${result.tickets.length}/${cfg.count} 注 · ${priceOf(result.tickets.length)} 元 · 尝试 ${result.tries} 次` +
    (parsed ? ` · ${parsed}` : "") +
    (avoidLast.length ? ` · 已避开上一期 ${avoidLast.length} 个红球` : "")
  );
  renderSamplerDiagnostics(null);
}

function runAdvancedGenerator({ freqR, freqB, totalDraws, cfg, avoidLast, engine, seed }) {
  const result = generateAdvanced({
    freqR, freqB, totalDraws,
    method: engine,
    count: cfg.count,
    constraints: cfg.constraints,
    includeRed: cfg.includeRed,
    excludeRed: cfg.excludeRed,
    excludeBlue: cfg.excludeBlue,
    avoidLast,
    seed,
  });
  state.lastTickets = result.tickets;
  renderTickets(result.tickets, {
    tries: result.diagnostics.tries || 0,
    failureReasons: result.diagnostics.failureReasons || {},
  });
  $("#btnCopyAll").disabled = result.tickets.length === 0;
  $("#btnSaveTickets").disabled = result.tickets.length === 0;
  setGenDiagnostics(
    `${result.diagnostics.samplerLabel || engine} · 已生成 ${result.tickets.length}/${cfg.count} 注 · ${priceOf(result.tickets.length)} 元`
  );
  renderSamplerDiagnostics(result.diagnostics);
}

function renderSamplerDiagnostics(diag) {
  const el = $("#samplerDiag");
  if (!el) return;
  if (!diag) {
    el.style.display = "none";
    el.innerHTML = "";
    return;
  }
  el.style.display = "";

  const score = diag.qualityScore;
  const scoreColor = score >= 80 ? "var(--acid)" : score >= 60 ? "var(--gold)" : "var(--red-2)";
  const items = [];
  items.push(`<div class="diag-line"><span>采样器</span><strong class="mono">${escape(diag.samplerLabel || diag.method)}</strong></div>`);
  items.push(`<div class="diag-line"><span>种子（可复制重现）</span><strong class="mono" title="点击复制" id="diagSeed">${escape(diag.seed)}</strong></div>`);
  items.push(`<div class="diag-line"><span>候选池大小</span><strong class="mono">${diag.poolSize ?? "—"}${diag.pinned?.length ? ` · 胆码 ${diag.pinned.length}` : ""}</strong></div>`);
  items.push(`<div class="diag-line"><span>分布质量分（vs 后验）</span><strong class="mono" style="color:${scoreColor}">${score}/100</strong></div>`);
  items.push(`<div class="diag-line"><span>JS 距离</span><strong class="mono">${diag.jsDistance.toFixed(4)}</strong></div>`);
  items.push(`<div class="diag-line"><span>Wasserstein-1</span><strong class="mono">${diag.wasserstein.toFixed(3)}</strong></div>`);
  if (diag.acceptRate != null) {
    const ar = diag.acceptRate;
    const arColor = ar >= 0.2 && ar <= 0.5 ? "var(--acid)" : "var(--gold)";
    items.push(`<div class="diag-line"><span>MCMC 接受率</span><strong class="mono" style="color:${arColor}">${(ar * 100).toFixed(1)}%</strong> <span class="muted fine">理想区间 20%–50%</span></div>`);
  }
  if (diag.ess != null) {
    items.push(`<div class="diag-line"><span>有效样本数 ESS</span><strong class="mono">${Math.round(diag.ess)}</strong> · τ_int <span class="mono">${diag.tauInt?.toFixed(2)}</span></div>`);
  }
  if (diag.rHat != null && Number.isFinite(diag.rHat)) {
    const rOk = diag.rHat < 1.1;
    const rColor = rOk ? "var(--acid)" : diag.rHat < 1.2 ? "var(--gold)" : "var(--red-2)";
    items.push(`<div class="diag-line"><span>Gelman-Rubin R̂</span><strong class="mono" style="color:${rColor}">${diag.rHat.toFixed(3)}</strong> <span class="muted fine">&lt; 1.1 为收敛</span></div>`);
  }
  if (diag.tries) {
    items.push(`<div class="diag-line"><span>采样尝试</span><strong class="mono">${diag.tries}</strong></div>`);
  }

  el.innerHTML = `
    <div class="diag-head">
      <span class="diag-tag">采样诊断</span>
      <span class="muted fine">所有指标在浏览器本地实时计算</span>
    </div>
    <div class="diag-grid">${items.join("")}</div>
    <div class="callout" style="margin-top:12px">
      <div class="callout-title">如何理解</div>
      <div class="callout-body">
        <strong>质量分</strong> 衡量采样输出的频率分布与贝叶斯后验的接近程度——满分代表"采样器准确反映了你设定的目标分布"。<br/>
        <strong>它和"中奖概率无关"</strong>。在独立同分布的彩票模型下，任何采样器的中奖期望都等于均匀随机：${(1 / 17721088).toExponential(2)}（一等奖 1/17,721,088）。
      </div>
    </div>
  `;

  const seedEl = $("#diagSeed");
  if (seedEl) {
    seedEl.style.cursor = "copy";
    seedEl.addEventListener("click", async () => {
      await copyToClipboard(diag.seed);
      toast("种子已复制：粘到「种子」输入框可重现该结果");
    });
  }
}

function escape(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function onCopyAll() {
  if (!state.lastTickets.length) return;
  await copyToClipboard(state.lastTickets.map(formatTicketLine).join("\n"));
  const btn = $("#btnCopyAll");
  const original = btn.textContent;
  btn.textContent = "已复制";
  setTimeout(() => (btn.textContent = original), 1200);
  toast(`已复制 ${state.lastTickets.length} 注到剪贴板`);
}
function ensureTicketIds(item) {
  if (!Array.isArray(item.ticketIds)) {
    item.ticketIds = [];
  }

  const used = new Set(item.ticketIds.filter(Boolean));

  item.ticketIds = item.tickets.map((ticket, index) => {
    let id = item.ticketIds[index];

    if (!id || item.ticketIds.indexOf(id) !== index) {
      id = `${item.id}-${index}-${Math.random().toString(36).slice(2, 10)}`;
      while (used.has(id)) {
        id = `${item.id}-${index}-${Math.random().toString(36).slice(2, 10)}`;
      }
    }

    used.add(id);
    return id;
  });

  return item.ticketIds;
}
function onShowTicketHistory(keepOtherHistoryOpen = null) {
  const box = $("#ticketHistory");
  const key = "lottery-assistant-ticket-history-v1";
const wasOtherHistoryOpen = keepOtherHistoryOpen ?? (box.querySelector("details")?.open ?? false);
  try {
        const allHistory = JSON.parse(localStorage.getItem(key) || "[]");
    const history = allHistory.filter(item => item.lottery === "ssq");

    history.forEach(item => ensureTicketIds(item));
    localStorage.setItem(key, JSON.stringify(allHistory));
    box.style.display = "";

    if (!history.length) {
      box.innerHTML = `
        <div class="ticket">
          <div>
            <div class="meta">选号历史</div>
            <div>暂时还没有保存的号码</div>
          </div>
        </div>
      `;
      return;
    }

    box.innerHTML = `
      <div class="card-title" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span>选号历史 <span class="card-num">${history.length} 批记录</span></span>
        <button class="btn ghost" type="button" data-transfer-ssq-history>转入购买中心</button>
      </div>
            ${history.map(item => `
        <div class="ticket" style="display:block">
          <div class="meta" style="margin-bottom:8px;font-weight:700">
            双色球
          </div>
          <div class="meta" style="margin-bottom:4px">
            保存时间：${escape(new Date(item.savedAt).toLocaleString())}
          </div>
          ${item.source ? `<div class="meta" style="margin-bottom:12px">来源：${escape(item.source)}</div>` : `<div style="margin-bottom:12px"></div>`}
          ${item.tickets.map((ticket, index) => {
            const parts = ticket.split("+");
            const reds = (parts[0] || "").trim().split(/\s+/);
            const blue = (parts[1] || "").trim();
            const ticketId = item.ticketIds[index];
const isPurchased = Array.isArray(item.purchasedTicketIds)
  && item.purchasedTicketIds.includes(ticketId);
const ticketIssue = item.ticketIssues?.[ticketId] || (item.source === "LSTM预测" ? item.targetIssue || "" : "");
            return `
              <div class="nums" style="margin:8px 0;align-items:center">
                <span class="meta">#${index + 1}</span>
                ${reds.map(n => `<span class="ball red">${escape(n)}</span>`).join("")}
                <span class="ball blue">${escape(blue)}</span>
              </div>
                            <div data-ticket-controls="${ticketId}">
  <div class="ticket-purchase-controls">
    <label class="check ticket-purchase-label">
      <input type="checkbox"
        data-purchase-ssq-batch="${item.id}"
        data-purchase-ssq-index="${index}"
        ${isPurchased ? "checked" : ""}>
      <span>${isPurchased ? "已购买 · 已锁定 🔒" : "已购买"}</span>
    </label>
    <input type="text" inputmode="numeric"
      placeholder="购买期号"
      value="${escape(ticketIssue)}"
      data-ticket-issue="${item.id}-${index}"
      ${isPurchased && ticketIssue ? "disabled" : ""}
      class="ticket-issue-input" size="${Math.min(12, Math.max(8, String(ticketIssue).length + 2))}">
  </div>
  <div style="display:flex;gap:8px;margin:2px 0 8px 28px">
    <button class="btn ghost" type="button"
      data-delete-ticket-batch="${item.id}"
      data-delete-ticket-index="${index}"
      style="flex:1;min-width:0">
      删除本注
    </button>
  </div>
</div>
            `;
          }).join("")}
        </div>
      `).join("")}
    `;
    const historyBatches = Array.from(box.children)
      .filter(el => el.classList.contains("ticket"));

    const latestCard = document.createElement("div");
    latestCard.className = "ticket";
    latestCard.innerHTML =
      '<div class="meta" style="font-weight:700;margin-bottom:8px">最近一次选号</div>';

    latestCard.appendChild(historyBatches[0]);

    const otherCard = document.createElement("div");
    otherCard.className = "ticket ticket-history-other";
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = `其他历史记录（${historyBatches.length - 1}批）`;
    details.appendChild(summary);
details.open = wasOtherHistoryOpen;
    if (historyBatches.length > 1) {
      historyBatches.slice(1).forEach(batch => details.appendChild(batch));
    } else {
      const empty = document.createElement("div");
      empty.className = "meta";
      empty.textContent = "暂无其他历史记录";
      details.appendChild(empty);
    }

    otherCard.appendChild(details);
    box.appendChild(latestCard);
    box.appendChild(otherCard);
    box.querySelector("[data-transfer-ssq-history]")?.addEventListener("click", async () => {
      const result = await showPurchaseTransferDialog("ssq", transferPurchasedHistoryTickets);
      if (!result) return;
      toast(result.message);
      if (result.ok) onShowTicketHistory(wasOtherHistoryOpen);
    });
    box.querySelectorAll("[data-ticket-issue]").forEach(input => {
      const fitIssueInput = () => {
        input.size = Math.min(12, Math.max(8, input.value.length + 2));
      };
      input.addEventListener("input", fitIssueInput);
      fitIssueInput();
    });
    box.querySelectorAll("[data-delete-history]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const keepOpen = btn.closest("details")?.open ?? false;
const id = Number(btn.dataset.deleteHistory);
        const allHistory = JSON.parse(localStorage.getItem(key) || "[]");
const batch = allHistory.find(item =>
  item.id === id && item.lottery === "ssq"
);

if (!batch) return;

if (Array.isArray(batch.purchasedTicketIds)
    && batch.purchasedTicketIds.length > 0) {
  toast("这一批包含已购买号码，请先逐注解除锁定");
  return;
}

const updated = allHistory.filter(item => item.id !== id);

        localStorage.setItem(key, JSON.stringify(updated));
        toast("已删除这一批号码");
        onShowTicketHistory(keepOpen);
      });
    });
    box.querySelectorAll("[data-ticket-issue]").forEach(input => {
  input.addEventListener("change", () => {
    
    const parts = input.dataset.ticketIssue.split("-");
    const batchId = Number(parts[0]);
    const ticketIndex = Number(parts[1]);

    const allHistory = JSON.parse(localStorage.getItem(key) || "[]");
    const batch = allHistory.find(item =>
      item.id === batchId && item.lottery === "ssq"
    );

    if (!batch || !batch.tickets[ticketIndex]) return;

    ensureTicketIds(batch);
    const ticketId = batch.ticketIds[ticketIndex];
    const issue = input.value.trim();

    if (!batch.ticketIssues || typeof batch.ticketIssues !== "object") {
      batch.ticketIssues = {};
    }

    if (issue) {
      batch.ticketIssues[ticketId] = issue;
    } else {
      delete batch.ticketIssues[ticketId];
    }

    localStorage.setItem(key, JSON.stringify(allHistory));

const purchaseInput = input.closest("[data-ticket-controls]")
  ?.querySelector("[data-purchase-ssq-batch]");

if (purchaseInput?.checked) {
  input.disabled = true;
}
  });
});
        box.querySelectorAll("[data-purchase-ssq-batch]").forEach(input => {
      input.addEventListener("change", () => {
        const keepOpen = input.closest("details")?.open ?? false;
        const batchId = Number(input.dataset.purchaseSsqBatch);
        const ticketIndex = Number(input.dataset.purchaseSsqIndex);

        const allHistory = JSON.parse(localStorage.getItem(key) || "[]");
        const batch = allHistory.find(item =>
          item.id === batchId && item.lottery === "ssq"
        );

        if (!batch || !batch.tickets[ticketIndex]) {
          toast("找不到这注历史号码");
          onShowTicketHistory(keepOpen);
          return;
        }

        ensureTicketIds(batch);

        const ticketId = batch.ticketIds[ticketIndex];
        if (!Array.isArray(batch.purchasedTicketIds)) {
          batch.purchasedTicketIds = [];
        }

        const controls = input.closest("[data-ticket-controls]");
const issueInput = controls?.querySelector("[data-ticket-issue]");
const issue = issueInput?.value.trim() || "";

if (input.checked) {
  if (!issue) {
    toast("请先填写购买期号，再勾选已购买");
    onShowTicketHistory(keepOpen);
    return;
  }

  if (!batch.ticketIssues || typeof batch.ticketIssues !== "object") {
    batch.ticketIssues = {};
  }

  batch.ticketIssues[ticketId] = issue;
  if (!batch.ticketPurchasedAt || typeof batch.ticketPurchasedAt !== "object") {
    batch.ticketPurchasedAt = {};
  }
  batch.ticketPurchasedAt[ticketId] = new Date().toISOString();

  if (!batch.purchasedTicketIds.includes(ticketId)) {
    batch.purchasedTicketIds.push(ticketId);
  }
} else {
  batch.purchasedTicketIds =
    batch.purchasedTicketIds.filter(id => id !== ticketId);
  if (batch.ticketPurchasedAt) delete batch.ticketPurchasedAt[ticketId];
}
          

        localStorage.setItem(key, JSON.stringify(allHistory));
        onShowTicketHistory(keepOpen);
      });
    });
                box.querySelectorAll("[data-delete-ticket-batch]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const keepOpen = btn.closest("details")?.open ?? false;
        const batchId = Number(btn.dataset.deleteTicketBatch);
        const ticketIndex = Number(btn.dataset.deleteTicketIndex);

        const history = JSON.parse(localStorage.getItem(key) || "[]");
        const batch = history.find(item =>
          item.id === batchId && item.lottery === "ssq"
        );

        if (!batch || !batch.tickets[ticketIndex]) {
          toast("找不到这注历史号码");
          return;
        }

                ensureTicketIds(batch);
        const ticketId = batch.ticketIds[ticketIndex];
        const isPurchased = Array.isArray(batch.purchasedTicketIds)
          && batch.purchasedTicketIds.includes(ticketId);

        if (isPurchased) {
          const unlock = await showAppConfirm({ title: "解除购买锁定", message: "这注号码已经购买并锁定。解除锁定后，号码仍会保留在选号历史中。", confirmLabel: "解除锁定", danger: false });
          if (!unlock) return;

          batch.purchasedTicketIds =
            batch.purchasedTicketIds.filter(id => id !== ticketId);

          localStorage.setItem(key, JSON.stringify(history));
          toast("已解除锁定，号码仍然保留");
          onShowTicketHistory(keepOpen);
          return;
        }

        const shouldDelete = await showAppConfirm({ title: "删除本注", message: "确定从选号历史中删除这一注号码吗？删除后无法自动恢复。", confirmLabel: "确认删除" });
        if (!shouldDelete) return;
if (batch.ticketIssues) delete batch.ticketIssues[ticketId];
        batch.tickets.splice(ticketIndex, 1);
        batch.ticketIds.splice(ticketIndex, 1);

        const updated = batch.tickets.length
          ? history
          : history.filter(item => item.id !== batchId);

        localStorage.setItem(key, JSON.stringify(updated));
        toast("已删除这一注号码");
        onShowTicketHistory(keepOpen);
      });
    });
  } catch (error) {
    box.style.display = "";
    box.innerHTML = `
      <div class="ticket">读取历史记录失败，请检查浏览器本地存储。</div>
    `;
  }
}
function saveLstmPredictionToHistory({ tickets, targetIssue }) {
  if (!Array.isArray(tickets) || !tickets.length) return false;
  const key = "lottery-assistant-ticket-history-v1";
  try {
    const history = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(history)) return false;
    history.unshift({
      id: Date.now(),
      lottery: "ssq",
      savedAt: new Date().toISOString(),
      source: "LSTM预测",
      targetIssue: String(targetIssue || ""),
      tickets: tickets.map(String),
    });
    localStorage.setItem(key, JSON.stringify(history));
    return true;
  } catch (error) {
    toast("保存失败，请检查手机存储空间");
    return false;
  }
}

function onSaveTickets() {
  if (!state.lastTickets.length) {
    toast("请先生成号码");
    return;
  }

  const key = "lottery-assistant-ticket-history-v1";

  try {
    const history = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(history)) throw new Error("选号历史数据格式无效");
    const savedCount = state.lastTickets.length;

    history.unshift({
      id: Date.now(),
      lottery: "ssq",
      savedAt: new Date().toISOString(),
      source: "生成器推荐",
      tickets: state.lastTickets.map(formatTicketLine),
    });

    localStorage.setItem(key, JSON.stringify(history));

    // 保存成功后立即清空当前生成结果，防止再次点击造成重复归档。
    state.lastTickets = [];
    $("#results").innerHTML = '<div class="fine muted">本批号码已保存到选号历史。</div>';
    $("#btnCopyAll").disabled = true;
    $("#btnSaveTickets").disabled = true;
    setGenDiagnostics("");
    renderSamplerDiagnostics(null);
    toast(`已保存 ${savedCount} 注号码，请到选号历史查看`);
  } catch (error) {
    toast("保存失败，请检查手机存储空间");
  }
}
function onSearch() {
  renderDataTable();
}


const SSQ_AUTO_REFRESH_KEY = "lottery-assistant-v3-ssq-auto-refresh-at";
const SSQ_REFRESH_CACHE_KEY = "lottery-assistant-v3-ssq-refresh-cache";
const AUTO_REFRESH_INTERVAL_MS = 3 * 60 * 60 * 1000;

function readRefreshCache(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value && Array.isArray(value.draws) && value.draws.length ? value : null;
  } catch (_) {
    return null;
  }
}

function writeRefreshCache(key, payload) {
  try {
    localStorage.setItem(key, JSON.stringify({ ...payload, savedAt: Date.now() }));
  } catch (_) {}
}

function autoRefreshIsDue(key, cache) {
  if (!cache) return true;
  try {
    const last = Number(localStorage.getItem(key) || 0);
    return !Number.isFinite(last) || last <= 0 || Date.now() - last >= AUTO_REFRESH_INTERVAL_MS;
  } catch (_) {
    return true;
  }
}

function markAutoRefreshSuccess(key) {
  try { localStorage.setItem(key, String(Date.now())); } catch (_) {}
}

function refreshSuccessMessage(lottery, source, meta, draws) {
  const sources = source === "embedded"
    ? ["备用源：内置数据"]
    : String(meta?.source || "在线数据").split(/\s*\+\s*/).filter(Boolean);
  const latest = draws?.[draws.length - 1];
  const sourceLines = sources.length > 1
    ? `来自:${sources[0]}\n　　${sources.slice(1).join("、")}`
    : `来自:${sources[0] || "在线数据"}`;
  return `${lottery}刷新成功\n${sourceLines}\n最新一期:${latest?.issue || "暂无"}`;
}

async function onRefresh() {
  setRefreshLoading(true);
  try {
    const cached = await loadDraws({ noCache: true });
    const { meta, draws, source } = await refreshLiveDraws("ssq", cached.draws);
    state.meta = meta;
    state.draws = draws;
    state.winSize = readWinSize();
    state.coMatrix = null; // 重新构建
    computeStats();
    renderAll();
    updateLstmDraws(draws);
    writeRefreshCache(SSQ_REFRESH_CACHE_KEY, { meta, draws, source });
    toast(refreshSuccessMessage("双色球", source, meta, draws), 3000);
  } catch (err) {
    toast(`刷新失败：${err.message || err}`);
  } finally {
    setRefreshLoading(false);
  }
}
function renderAll() {
  renderOverviewAndInsight();
  renderTrendPanel();
  renderDistributionPanel();
  renderScience();
}

function bindInteractions() {
  $("#btnApplyWin").addEventListener("click", () => {
    state.winSize = clamp(Number($("#winSize").value || 200), 20, 1000);
    computeStats();
    renderAll();
  });
  $("#trendWindow").addEventListener("change", renderTrendPanel);
  $("#trendShowStats")?.addEventListener("change", renderTrendPanel);
  $("#tsKind")?.addEventListener("change", renderTimeSeriesPanel);
  $("#tsWindow")?.addEventListener("change", renderTimeSeriesPanel);
  $("#tsMA")?.addEventListener("input", renderTimeSeriesPanel);
  $("#btnPartner")?.addEventListener("click", renderCooccurrencePanel);
  $("#partnerNum")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") renderCooccurrencePanel();
  });
  $("#btnGen").addEventListener("click", onGenerate);
  $("#btnCopyAll").addEventListener("click", onCopyAll);
  $("#btnSaveTickets").addEventListener("click", onSaveTickets);
  $("#btnTicketHistory").addEventListener("click", () => onShowTicketHistory(false));
  $("#btnSearch").addEventListener("click", onSearch);
  $("#qIssue").addEventListener("keydown", (e) => {
    if (e.key === "Enter") onSearch();
  });
  $("#dataLimit").addEventListener("change", renderDataTable);
  $("#btnClear").addEventListener("click", () => {
    $("#qIssue").value = "";
    renderDataTable();
  });
  $("#btnExportCsv").addEventListener("click", () => {
    exportCurrentCsv();
    toast("已导出 CSV");
  });
  $("#btnRefresh").addEventListener("click", onRefresh);
  document.addEventListener("ssq:theme", () => {
    // 主题切换时重绘所有 SVG（颜色取自 CSS 变量）
    renderAll();
  });

  // tab 切换时重绘当前面板内的图表（避免隐藏期间宽度=0 的回退）
  document.querySelectorAll(".tab").forEach((t) => {
    t.addEventListener("click", () => {
      requestAnimationFrame(() => {
        const name = t.dataset.tab;
        if (name === "overview") {
          renderBars($("#chartRedAll"), state.freqAllRed, RED_MAX, "red");
          renderBars($("#chartBlueAll"), state.freqAllBlue, BLUE_MAX, "blue");
        } else if (name === "insight") {
          renderBars($("#chartRedMiss"), state.missRed, RED_MAX, "miss", { unit: "期" });
          renderBars($("#chartBlueMiss"), state.missBlue, BLUE_MAX, "miss", { unit: "期" });
        } else if (name === "distribution") {
          renderDistributionPanel();
        } else if (name === "trend") {
          renderTrendPanel();
        }
      });
    });
  });

  window.addEventListener("resize", debounceResize);
  renderTools();
}

let resizeTimer = null;
function debounceResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    renderBars($("#chartRedAll"), state.freqAllRed, RED_MAX, "red");
    renderBars($("#chartBlueAll"), state.freqAllBlue, BLUE_MAX, "blue");
    renderBars($("#chartRedMiss"), state.missRed, RED_MAX, "miss", { unit: "期" });
    renderBars($("#chartBlueMiss"), state.missBlue, BLUE_MAX, "miss", { unit: "期" });
  }, 160);
}

async function main() {
  setupAppDataMigration();
  setupTabs();
  setupPurchaseCenter("ssq");
  setupTheme();
  try {
    const cached = readRefreshCache(SSQ_REFRESH_CACHE_KEY);
    const shouldRefresh = autoRefreshIsDue(SSQ_AUTO_REFRESH_KEY, cached);
    let loaded;
    let autoRefreshError = null;
    let didAutoRefresh = false;

    if (shouldRefresh) {
      try {
        const cachedBase = await loadDraws({ noCache: true });
        loaded = await refreshLiveDraws("ssq", cachedBase.draws);
        writeRefreshCache(SSQ_REFRESH_CACHE_KEY, loaded);
        markAutoRefreshSuccess(SSQ_AUTO_REFRESH_KEY);
        didAutoRefresh = true;
      } catch (error) {
        autoRefreshError = error;
        const embedded = readEmbedded();
        loaded = cached || (embedded ? { ...embedded, source: "embedded" } : null);
        if (!loaded) throw error;
        loaded = { ...loaded, fetchError: error };
      }
    } else {
      loaded = cached;
    }

    const { meta, draws, source, fetchError } = loaded;
    if (!draws.length) throw new Error("数据为空");
    state.meta = meta;
    state.draws = draws;
    state.winSize = readWinSize();
    computeStats();
    renderAll();
    bindInteractions();
    document.documentElement.dataset.appReady = "true";
    showDataSourceBanner(source, fetchError);
    startCountdown();
    setupLstmController(draws, saveLstmPredictionToHistory);
    renderBettingPanel({ container: document.querySelector("#rationalBettingBody"), lottery: "ssq" });

    // 投注侧三大面板（与大乐透对等）
    renderSsqPrizePanel();
    setupSsqChasePanel();
    setupSsqBacktestPanel(() => state.draws);
    if (didAutoRefresh) {
      toast(refreshSuccessMessage("双色球", source, meta, draws), 3000);
    } else if (autoRefreshError) {
      toast(`双色球自动刷新失败\n当前显示缓存数据\n${autoRefreshError.message || autoRefreshError}`, 3000);
    }
    // 监听 prize 输入实时刷新
    document.querySelector("#ssqPrizeBand")?.addEventListener("change", renderSsqPrizePanel);
    document.querySelector("#ssqPrizeTickets")?.addEventListener("input", renderSsqPrizePanel);
  } catch (err) {
    toast("自动刷新失败 · 双色球｜" + (err.message || err));
    showLoadError(String(err.message || err));
  }
}

let countdownTimer = null;
function startCountdown() {
  const tick = () => {
    const now = new Date();
    const target = nextDrawTime(now);
    if (!target) return;
    const diff = diffDuration(target, now);
    const setText = (id, v) => {
      const el = $(id);
      if (el) el.textContent = String(v).padStart(2, "0");
    };
    setText("#cdDays", diff.days);
    setText("#cdHours", diff.hours);
    setText("#cdMinutes", diff.minutes);
    setText("#cdSeconds", diff.seconds);

    const cutoff = saleCutoffOf(target);
    const beforeCutoff = now.getTime() < cutoff.getTime();
    const latest = state.draws[state.draws.length - 1];
    const nextIssue = latest ? nextIssueOf(latest.issue, target) : null;
    const labelEl = $("#countdownLabel");
    if (labelEl) labelEl.textContent = nextIssue ? `第 ${nextIssue} 期` : "下期";

    const metaEl = $("#countdownMeta");
    if (metaEl) {
      metaEl.innerHTML = `开奖时间：<strong class="mono">${formatChinaTime(target)}</strong> · ${
        beforeCutoff
          ? `投注截止：<strong class="mono">${formatChinaTime(cutoff).slice(11)}</strong>`
          : `<span style="color:var(--gold)">本期投注已截止，等待开奖</span>`
      }`;
    }
  };
  tick();
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(tick, 1000);
}

window.addEventListener("DOMContentLoaded", main);


/* ============================================================
 * 胆拖 / 复式：注数 + 中奖率综合渲染
 * ============================================================ */
function renderTicketsWithPrize(n, analysis) {
  const evColor = analysis.netEv >= 0 ? "var(--acid)" : "var(--red-2)";
  const lvRows = analysis.byLevel.map((b) => {
    const expected = b.expectedTickets;
    const pct = (b.pAtLeastOne * 100).toFixed(b.pAtLeastOne < 0.001 ? 6 : 2);
    return `
      <tr>
        <td class="fine">${b.label}</td>
        <td class="mono fine">${expected < 1e-4 ? expected.toExponential(2) : expected.toFixed(4)}</td>
        <td class="mono fine">${pct}%</td>
        <td class="mono fine">${b.prize.toLocaleString()}</td>
      </tr>
    `;
  }).join("");
  const anyWinPct = (analysis.pAtLeastOneAny * 100).toFixed(analysis.pAtLeastOneAny < 0.01 ? 4 : 2);

  return `
    <div><strong class="mono big-num">${n.toLocaleString()}</strong> 注</div>
    <div class="muted">合计 <strong class="mono">${priceOf(n).toLocaleString()}</strong> 元</div>
    <div class="dantuo-mini-stats" style="margin-top:12px">
      <div class="diag-line">
        <span>至少中一注奖概率</span>
        <strong class="mono" style="color:var(--gold)">${anyWinPct}%</strong>
      </div>
      <div class="diag-line">
        <span>期望中奖注数</span>
        <strong class="mono">${analysis.expectedAnyWin.toFixed(4)}</strong>
      </div>
      <div class="diag-line">
        <span>每注期望中奖率</span>
        <strong class="mono">${(analysis.expectedAnyWinPct * 100).toFixed(2)}%</strong>
      </div>
      <div class="diag-line">
        <span>期望回报率（payback）</span>
        <strong class="mono" style="color:${evColor}">${(analysis.payoutRatio * 100).toFixed(1)}%</strong>
      </div>
      <div class="diag-line">
        <span>期望净收益</span>
        <strong class="mono" style="color:${evColor}">${analysis.netEv.toFixed(2)} 元</strong>
      </div>
    </div>
    <details class="dantuo-mini-table" style="margin-top:10px">
      <summary class="fine muted" style="cursor:pointer">展开 6 奖级精确明细</summary>
      <table class="table mini" style="margin-top:6px">
        <thead><tr><th class="fine">奖级</th><th class="fine">期望注数</th><th class="fine">至少 1 注 P</th><th class="fine">奖金</th></tr></thead>
        <tbody>${lvRows}</tbody>
      </table>
    </details>
    <div class="hint" style="margin-top:8px">奖金按"期望"档浮动估计；payback &lt; 100% 表示长期亏损（彩票 EV 数学结论）。</div>
  `;
}
