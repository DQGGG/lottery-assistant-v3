import { loadDraws } from "./data.js";
import { loadDltDraws } from "./dlt-data.js";

// TEMP FALLBACK TEST: deliberately unreachable primary host; restore after device verification.
const SSQ_URL = "https://ssq-primary-disabled.invalid/history.php?start=30&end=99999";
const DLT_URL = "https://dlt-primary-disabled.invalid/history.php?start=30&end=99999";
const SSQ_OFFICIAL_PAGE = "https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/";
const SSQ_OFFICIAL_API = "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice";
const DLT_OFFICIAL_API = "https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry";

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


function parseOfficialSsq(json) {
  if (!json || Number(json.state) !== 0 || !Array.isArray(json.result)) throw new Error(json?.message || "福彩官网返回状态异常");
  const draws = json.result.map(item => {
    const issue = String(item.code || "");
    const reds = String(item.red || "").split(/[,，\s]+/).filter(Boolean).map(Number).sort((a,b)=>a-b);
    const blue = Number(item.blue);
    const date = String(item.date || "").match(/\d{4}-\d{2}-\d{2}/)?.[0] || null;
    return { issue, year:Number(issue.slice(0,4)), date, reds, blue };
  }).filter(validSsq);
  if (!draws.length || new Set(draws.map(d=>d.issue)).size !== draws.length) throw new Error("福彩官网记录为空或期号重复");
  return draws.sort((a,b)=>a.issue.localeCompare(b.issue)).slice(-KEEP_RECENT);
}

function parseOfficialDlt(json) {
  const list = json?.value?.list;
  if (json?.success !== true || String(json?.errorCode ?? "") !== "0" || !Array.isArray(list)) throw new Error(json?.errorMessage || json?.message || "体彩官网返回状态异常");
  const draws = list.map(item => {
    const issue = String(item.lotteryDrawNum || "").trim();
    const nums = String(item.lotteryDrawResult || "").trim().split(/[,+\s]+/).filter(Boolean).map(Number);
    return { issue, year:Number(issue.slice(0,2))+2000, date:String(item.lotteryDrawTime || "").slice(0,10), front:nums.slice(0,5).sort((a,b)=>a-b), back:nums.slice(5,7).sort((a,b)=>a-b), verify:item.verify };
  }).filter(d => validDlt(d) && (d.verify === undefined || Number(d.verify) === 1))
    .map(({verify,...d})=>d);
  if (!draws.length || new Set(draws.map(d=>d.issue)).size !== draws.length) throw new Error("体彩官网记录为空、未审核或期号重复");
  return draws.sort((a,b)=>a.issue.localeCompare(b.issue)).slice(-KEEP_RECENT);
}

async function fetchOfficialJson(url, referer) {
  const response = await fetch(url, { method:"GET", cache:"no-store", headers:{
    "Accept":"application/json, text/plain, */*", "Accept-Language":"zh-CN,zh;q=0.9",
    "Referer":referer, "User-Agent":"Mozilla/5.0"
  }});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function fetchOfficialSsq() {
  const page = await fetch(SSQ_OFFICIAL_PAGE, { method:"GET", cache:"no-store", headers:{ "Accept":"text/html,application/xhtml+xml", "User-Agent":"Mozilla/5.0" }});
  if (!page.ok) throw new Error(`福彩官网页面 HTTP ${page.status}`);
  const params = new URLSearchParams({name:"ssq",issueCount:"30",pageNo:"1",pageSize:"30",systemType:"PC"});
  return parseOfficialSsq(await fetchOfficialJson(`${SSQ_OFFICIAL_API}?${params}`, SSQ_OFFICIAL_PAGE));
}

async function fetchOfficialDlt() {
  const params = new URLSearchParams({gameNo:"85",provinceId:"0",pageNo:"1",pageSize:"30",isVerify:"1"});
  return parseOfficialDlt(await fetchOfficialJson(`${DLT_OFFICIAL_API}?${params}`, "https://www.lottery.gov.cn/"));
}

function assertNoConflicts(currentDraws, freshDraws, kind) {
  const old = new Map((currentDraws || []).map(d=>[String(d.issue),d]));
  for (const draw of freshDraws) {
    const prior = old.get(String(draw.issue));
    if (!prior) continue;
    const same = kind === "ssq"
      ? [...prior.reds].sort((a,b)=>a-b).join(",") === draw.reds.join(",") && Number(prior.blue) === draw.blue
      : [...prior.front].sort((a,b)=>a-b).join(",") === draw.front.join(",") && [...prior.back].sort((a,b)=>a-b).join(",") === draw.back.join(",");
    if (!same) throw new Error(`第 ${draw.issue} 期号码与本地记录冲突，已停止覆盖`);
  }
}

async function getSsqFresh() {
  try {
    const draws = parseSsqHistory(await fetchHistory(SSQ_URL, "https://datachart.500.com/ssq/history/"));
    if (!draws.length) throw new Error("500.com 数据解析失败");
    return {draws,source:"500.com（App直连）"};
  } catch (primary) {
    try { return {draws:await fetchOfficialSsq(),source:"中国福彩网备用源"}; }
    catch (fallback) { throw new Error(`500.com失败：${primary.message}；福彩官网备用源失败：${fallback.message}`); }
  }
}

async function getDltFresh() {
  try {
    const draws = parseDltHistory(await fetchHistory(DLT_URL, "https://datachart.500.com/dlt/history/"));
    if (!draws.length) throw new Error("500.com 数据解析失败");
    return {draws,source:"500.com（App直连）"};
  } catch (primary) {
    try { return {draws:await fetchOfficialDlt(),source:"中国体彩网备用源"}; }
    catch (fallback) { throw new Error(`500.com失败：${primary.message}；体彩官网备用源失败：${fallback.message}`); }
  }
}

async function updateSsq() {
  const current = await loadDraws();
  const {draws:fresh,source} = await getSsqFresh();
  assertNoConflicts(current.draws,fresh,"ssq");
  const draws = mergeByIssue(current.draws,fresh);
  const added = draws.filter(d=>!current.draws.some(old=>old.issue===d.issue)).length;
  const meta = {...current.meta,count:draws.length,generatedAt:new Date().toISOString(),source};
  localStorage.setItem(SSQ_CACHE_KEY,JSON.stringify({meta,draws}));
  return {ok:true,added,count:draws.length,latest:draws.at(-1)?.issue || "—",source};
}

async function updateDlt() {
  const current = await loadDltDraws();
  const {draws:fresh,source} = await getDltFresh();
  assertNoConflicts(current.draws,fresh,"dlt");
  const draws = mergeByIssue(current.draws,fresh);
  const added = draws.filter(d=>!current.draws.some(old=>old.issue===d.issue)).length;
  const meta = {...current.meta,count:draws.length,generatedAt:new Date().toISOString(),source};
  localStorage.setItem(DLT_CACHE_KEY,JSON.stringify({meta,draws}));
  return {ok:true,added,count:draws.length,latest:draws.at(-1)?.issue || "—",source};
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
