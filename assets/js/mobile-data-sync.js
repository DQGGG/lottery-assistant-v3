import { loadDraws } from "./data.js";
import { loadDltDraws } from "./dlt-data.js";

const SSQ_URL = "https://datachart.500.com/ssq/history/newinc/history.php?start=30&end=99999";
const DLT_URL = "https://datachart.500.com/dlt/history/newinc/history.php?start=30&end=99999";
const SSQ_CACHE_KEY = "lottery-assistant-ssq-draws-cache-v1";
const DLT_CACHE_KEY = "lottery-assistant-dlt-draws-cache-v1";
const KEEP_RECENT = 30;

export function isNativeApp() {
  try {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  } catch (_) {
    return false;
  }
}

async function fetchHistory(url, referer) {
  const response = await fetch(`${url}&_=${Date.now()}`, {
    method: "GET",
    cache: "no-store",
    headers: {
      "Accept": "text/html,application/xhtml+xml",
      "Accept-Language": "zh-CN,zh;q=0.9",
      "Referer": referer,
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const html = await response.text();
  if (!html || html.length < 1000) throw new Error("数据源返回内容异常");
  return html;
}

function normaliseSsqIssue(shortIssue) {
  const yy = Number(shortIssue.slice(0, 2));
  const year = yy < 80 ? 2000 + yy : 1900 + yy;
  return `${year}${shortIssue.slice(2)}`;
}

function validSsq(draw) {
  return /^\d{7}$/.test(draw.issue)
    && draw.reds.length === 6
    && new Set(draw.reds).size === 6
    && draw.reds.every((n) => n >= 1 && n <= 33)
    && Number.isInteger(draw.blue) && draw.blue >= 1 && draw.blue <= 16;
}

export function parseSsqHistory(html) {
  const clean = String(html).replace(/<!--[\s\S]*?-->/g, "");
  const rowRe = /<tr\s+class="t_tr1">.*?<td>(\d{5})<\/td>(?:\s*<td[^>]*>(\d{2})<\/td>){6}\s*<td[^>]*>(\d{2})<\/td>[\s\S]*?<td>(\d{4}-\d{2}-\d{2})<\/td>[\s\S]*?<\/tr>/g;
  const draws = [];
  for (const match of clean.matchAll(rowRe)) {
    const row = match[0];
    const cells = [...row.matchAll(/<td[^>]*>\s*(\d{2})\s*<\/td>/g)].map((m) => Number(m[1]));
    if (cells.length < 7) continue;
    const shortIssue = match[1];
    const reds = cells.slice(0, 6).sort((a, b) => a - b);
    const blue = cells[6];
    const dateMatch = row.match(/(\d{4}-\d{2}-\d{2})/g);
    const draw = {
      issue: normaliseSsqIssue(shortIssue),
      year: Number(normaliseSsqIssue(shortIssue).slice(0, 4)),
      date: dateMatch?.at(-1) || null,
      reds,
      blue,
    };
    if (validSsq(draw)) draws.push(draw);
  }
  return [...new Map(draws.map((d) => [d.issue, d])).values()]
    .sort((a, b) => a.issue.localeCompare(b.issue))
    .slice(-KEEP_RECENT);
}

function validDlt(draw) {
  return /^\d{5}$/.test(draw.issue)
    && draw.front.length === 5
    && new Set(draw.front).size === 5
    && draw.front.every((n) => n >= 1 && n <= 35)
    && draw.back.length === 2
    && new Set(draw.back).size === 2
    && draw.back.every((n) => n >= 1 && n <= 12);
}

export function parseDltHistory(html) {
  const clean = String(html).replace(/<!--[\s\S]*?-->/g, "");
  const rows = clean.match(/<tr\s+class="t_tr1">[\s\S]*?<\/tr>/g) || [];
  const draws = [];
  for (const row of rows) {
    const issue = row.match(/<td[^>]*class="t_tr1"[^>]*>\s*(\d{5})\s*<\/td>/)?.[1];
    if (!issue) continue;
    const front = [...row.matchAll(/<td[^>]*class="[^"]*cfont2[^"]*"[^>]*>\s*(\d{2})\s*<\/td>/g)]
      .slice(0, 5).map((m) => Number(m[1])).sort((a, b) => a - b);
    const back = [...row.matchAll(/<td[^>]*class="[^"]*cfont4[^"]*"[^>]*>\s*(\d{2})\s*<\/td>/g)]
      .slice(0, 2).map((m) => Number(m[1])).sort((a, b) => a - b);
    const dates = row.match(/\d{4}-\d{2}-\d{2}/g) || [];
    const draw = { issue, year: Number(issue.slice(0, 2)) + 2000, date: dates.at(-1) || null, front, back };
    if (validDlt(draw)) draws.push(draw);
  }
  return [...new Map(draws.map((d) => [d.issue, d])).values()]
    .sort((a, b) => a.issue.localeCompare(b.issue))
    .slice(-KEEP_RECENT);
}

function mergeByIssue(oldDraws, freshDraws) {
  const byIssue = new Map((oldDraws || []).map((draw) => [String(draw.issue), draw]));
  for (const draw of freshDraws) byIssue.set(String(draw.issue), draw);
  return [...byIssue.values()].sort((a, b) => String(a.issue).localeCompare(String(b.issue)));
}

async function updateSsq() {
  const html = await fetchHistory(SSQ_URL, "https://datachart.500.com/ssq/history/");
  const fresh = parseSsqHistory(html);
  if (!fresh.length) throw new Error("双色球数据解析失败或没有有效记录");
  const current = await loadDraws();
  const draws = mergeByIssue(current.draws, fresh);
  const added = draws.filter((d) => !current.draws.some((old) => old.issue === d.issue)).length;
  const meta = { ...current.meta, count: draws.length, generatedAt: new Date().toISOString(), source: "500.com（App直连）" };
  localStorage.setItem(SSQ_CACHE_KEY, JSON.stringify({ meta, draws }));
  return { ok: true, added, count: draws.length, latest: draws.at(-1)?.issue || "—" };
}

async function updateDlt() {
  const html = await fetchHistory(DLT_URL, "https://datachart.500.com/dlt/history/");
  const fresh = parseDltHistory(html);
  if (!fresh.length) throw new Error("大乐透数据解析失败或没有有效记录");
  const current = await loadDltDraws();
  const draws = mergeByIssue(current.draws, fresh);
  const added = draws.filter((d) => !current.draws.some((old) => old.issue === d.issue)).length;
  const meta = { ...current.meta, count: draws.length, generatedAt: new Date().toISOString(), source: "500.com（App直连）" };
  localStorage.setItem(DLT_CACHE_KEY, JSON.stringify({ meta, draws }));
  return { ok: true, added, count: draws.length, latest: draws.at(-1)?.issue || "—" };
}

async function settleUpdate(update) {
  try {
    return await update();
  } catch (error) {
    return { ok: false, error: error?.message || String(error) };
  }
}

export async function refreshSsqDraws() {
  if (!isNativeApp()) throw new Error("直接数据源刷新仅在 Capacitor App 中启用");
  return settleUpdate(updateSsq);
}

export async function refreshDltDraws() {
  if (!isNativeApp()) throw new Error("直接数据源刷新仅在 Capacitor App 中启用");
  return settleUpdate(updateDlt);
}

export async function refreshAllDraws() {
  if (!isNativeApp()) throw new Error("直接数据源刷新仅在 Capacitor App 中启用");
  const [ssq, dlt] = await Promise.all([refreshSsqDraws(), refreshDltDraws()]);
  return { ssq, dlt, completedAt: new Date().toISOString() };
}
