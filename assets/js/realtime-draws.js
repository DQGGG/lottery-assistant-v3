// Real-time draw retrieval. Only records confirmed by two independent sources are merged.
const SSQ_PAGE = "https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/";
const SSQ_API = "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice";
const DLT_API = "https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry";
const SSQ_TEXT = "https://data.17500.cn/ssq_asc.txt";
const DLT_TEXT = "https://data.17500.cn/dlt_asc.txt";
const HEADERS = {
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
  "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36",
};

async function getText(url, headers = {}) {
  // CapacitorHttp is configured to patch fetch on native Android. Using the
  // patched Fetch API avoids depending on undocumented global plugin exports.
  // CapacitorCookies is enabled so the official SSQ session cookie is shared.
  if (!globalThis.Capacitor?.isNativePlatform?.()) {
    throw new Error("实时开奖抓取需要安装原生 Android 版；网页环境受数据源跨域策略限制");
  }
  const response = await fetch(url, {
    method: "GET",
    headers: { ...HEADERS, ...headers },
    credentials: "include",
    cache: "no-store",
  });
  if (!response || !response.ok) {
    throw new Error(`HTTP ${response?.status || "无响应"} ${new URL(url).hostname}`);
  }
  const raw = await response.text();
  if (!raw) throw new Error("数据源返回空内容");
  return raw;
}
async function getJson(url, headers = {}) {
  const raw = await getText(url, headers);
  try { return JSON.parse(raw); } catch { throw new Error("接口返回内容不是有效 JSON"); }
}
function ints(value) {
  return String(value ?? "").trim().split(/[,，+\s]+/).filter(Boolean).map(Number);
}
function validIssue(issue, lottery) {
  return lottery === "ssq" ? /^\d{7}$/.test(String(issue)) : /^\d{5,6}$/.test(String(issue));
}
export function validateDraw(draw, lottery) {
  if (!draw || !validIssue(draw.issue, lottery)) throw new Error(`${lottery}期号格式无效`);
  const front = draw.front || [], back = draw.back || [];
  const expectedFront = lottery === "ssq" ? 6 : 5;
  const maxFront = lottery === "ssq" ? 33 : 35;
  const maxBack = lottery === "ssq" ? 16 : 12;
  if (front.length !== expectedFront || new Set(front).size !== expectedFront || front.some(n => !Number.isInteger(n) || n < 1 || n > maxFront)) throw new Error(`${lottery}前区号码校验失败：${draw.issue}`);
  if (back.length !== (lottery === "ssq" ? 1 : 2) || new Set(back).size !== back.length || back.some(n => !Number.isInteger(n) || n < 1 || n > maxBack)) throw new Error(`${lottery}后区号码校验失败：${draw.issue}`);
  if (!draw.date || !Number.isFinite(Date.parse(String(draw.date).replace(/[（(].*$/, "").replaceAll(".", "-")))) throw new Error(`${lottery}开奖日期无效：${draw.issue}`);
  return { ...draw, front: [...front].sort((a,b)=>a-b), back: [...back].sort((a,b)=>a-b) };
}
function parseOfficialMoney(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim().replace(/[,￥¥元]/g, "");
  if (!raw || ["_", "-", "*", "—"].includes(raw)) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}
export function parseSsqPrizes(item) {
  if (!Array.isArray(item.prizegrades)) return [];
  return item.prizegrades.flatMap((p) => {
    const level = Number(p.type);
    if (!Number.isInteger(level) || level < 1 || level > 6) return [];
    return [{ level, amount: parseOfficialMoney(p.typemoney), winners: parseOfficialMoney(p.typenum) }];
  });
}
export function parseDltPrizes(item) {
  if (!Array.isArray(item.prizeLevelList)) return [];
  return item.prizeLevelList.flatMap((p) => {
    const label = String(p.prizeLevel || "").trim();
    if (!label) return [];
    return [{ label, amount: parseOfficialMoney(p.stakeAmountFormat ?? p.stakeAmount), winners: parseOfficialMoney(p.stakeCount) }];
  });
}
function fromSsqOfficial(item) {
  return validateDraw({ issue: String(item.code || ""), date: String(item.date || "").replace(/[（(].*$/, ""), front: ints(item.red), back: ints(item.blue), prizes: parseSsqPrizes(item), source: "中国福利彩票官网" }, "ssq");
}
function fromDltOfficial(item) {
  const all = ints(item.lotteryUnsortDrawresult || item.lotteryDrawResult);
  return validateDraw({ issue: String(item.lotteryDrawNum || ""), date: String(item.lotteryDrawTime || item.lotterySaleEndtime || "").slice(0,10), front: all.slice(0,5), back: all.slice(5), prizes: parseDltPrizes(item), source: "中国体育彩票官方接口" }, "dlt");
}
export function fromTextLine(line, lottery) {
  const f = line.trim().split(/\s+/);
  if (!f[0]) return null;
  // Match the published text-file layouts used by the repository's
  // validated importer; truncated rows must never be treated as draws.
  const minimumFields = lottery === "ssq" ? 29 : 32;
  if (f.length < minimumFields) {
    throw new Error(`乐彩网${lottery === "ssq" ? "双色球" : "大乐透"}记录字段不足：${f[0]}`);
  }
  return lottery === "ssq"
    ? validateDraw({ issue:f[0], date:f[1], front:f.slice(2,8).map(Number), back:[Number(f[8])], source:"乐彩网第三方数据" }, "ssq")
    : validateDraw({ issue:f[0], date:f[1], front:f.slice(2,7).map(Number), back:f.slice(7,9).map(Number), source:"乐彩网第三方数据" }, "dlt");
}
async function fetchSsqOfficial() {
  await getText(SSQ_PAGE, { "Referer": "https://www.cwl.gov.cn/" });
  const data = await getJson(SSQ_API + "?name=ssq&issueCount=100&pageNo=1&pageSize=100&systemType=PC", { "Referer": SSQ_PAGE });
  if (!Array.isArray(data.result) || !data.result.length) throw new Error("福彩官方接口暂未返回开奖记录（可能尚未发布或会话校验未通过）");
  return data.result.map(fromSsqOfficial);
}
async function fetchDltOfficial() {
  const data = await getJson(DLT_API + "?gameNo=85&provinceId=0&pageNo=1&pageSize=100&isVerify=1", { "Referer": "https://m.lottery.gov.cn/" });
  const rows = data?.value?.list;
  if (!Array.isArray(rows) || !rows.length) throw new Error("体彩官方接口未返回大乐透开奖记录");
  return rows.map(fromDltOfficial);
}
async function fetchTextSource(lottery) {
  const url = lottery === "ssq" ? SSQ_TEXT : DLT_TEXT;
  const text = await getText(url, { "Referer": lottery === "ssq" ? "https://ssq.17500.cn/" : "https://www.17500.cn/" });
  const rows = text.split(/\r?\n/).filter(Boolean).map(line => fromTextLine(line, lottery)).filter(Boolean);
  if (!rows.length) throw new Error("乐彩网公开历史数据为空");
  return rows;
}
function latest(rows) {
  return rows.slice().sort((a,b)=>String(a.issue).localeCompare(String(b.issue))).at(-1);
}
function sameNumbers(a,b) {
  return a.issue === b.issue && JSON.stringify(a.front) === JSON.stringify(b.front) && JSON.stringify(a.back) === JSON.stringify(b.back);
}
export function mergeConfirmedDraws(base, sourceRows, lottery) {
  const groups = new Map();
  for (const { name, rows } of sourceRows) {
    const draw = latest(rows);
    if (!draw) continue;
    const key = draw.issue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ name, draw });
  }
  const candidates = [...groups.entries()].sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  if (!candidates.length) throw new Error("没有可用的实时开奖数据");
  const [issue, votes] = candidates.at(-1);
  if (votes.length < 2) throw new Error(`最新候选第${issue}期只有一个来源，暂不写入，等待第二来源核验`);
  if (votes.some(v => !sameNumbers(v.draw, votes[0].draw))) throw new Error(`第${issue}期不同来源号码不一致，已拦截写入`);
  const confirmed = { ...votes[0].draw, source: votes.map(v=>v.name).join(" + "), verified: true };
  const map = new Map(base.map(d=>[String(d.issue),d]));
  map.set(String(issue), { ...map.get(String(issue)), ...confirmed });
  const draws = [...map.values()].sort((a,b)=>String(a.issue).localeCompare(String(b.issue)));
  return { draws, latest: confirmed, sources: votes.map(v=>v.name) };
}

export function verifyDrawForIssue(sourceRows, lottery, issue) {
  const targetIssue = String(issue);
  const matches = sourceRows.map(({ name, rows }) => ({
    name,
    draw: rows.find((item) => String(item.issue) === targetIssue) || null,
  }));
  if (matches.some((item) => !item.draw)) {
    const missing = matches.filter((item) => !item.draw).map((item) => item.name);
    throw new Error(`第${targetIssue}期缺少来源记录：${missing.join("、")}；未执行核奖`);
  }
  if (!sameNumbers(matches[0].draw, matches[1].draw)) {
    throw new Error(`第${targetIssue}期两个实时来源开奖号码不一致，已停止核奖`);
  }
  const confirmed = matches.find((item) => item.name.includes("官方"))?.draw || matches[0].draw;
  const officialPrizes = Array.isArray(confirmed.prizes) ? confirmed.prizes : [];
  return {
    ...confirmed,
    issue: targetIssue,
    source: matches.map((item) => item.name).join(" + "),
    sourceUrl: "https://www.17500.cn/",
    officialUrl: lottery === "ssq" ? "https://www.cwl.gov.cn/" : "https://www.lottery.gov.cn/",
    verified: true,
    prizes: officialPrizes,
    prizeSource: officialPrizes.length ? confirmed.source : null,
    prizeConfirmed: officialPrizes.length > 0 && officialPrizes.every((p) => p.amount !== null),
  };
}

export async function fetchVerifiedDraw(lottery, issue) {
  if (lottery !== "ssq" && lottery !== "dlt") throw new Error("未知彩种");
  const jobs = lottery === "ssq"
    ? [{name:"中国福利彩票官网", run:fetchSsqOfficial}, {name:"乐彩网第三方数据", run:()=>fetchTextSource("ssq")}]
    : [{name:"中国体育彩票官方接口", run:fetchDltOfficial}, {name:"乐彩网第三方数据", run:()=>fetchTextSource("dlt")}];
  const results = await Promise.all(jobs.map(async (job) => ({name:job.name, rows:await job.run()})));
  return verifyDrawForIssue(results, lottery, issue);
}

export async function refreshLiveDraws(lottery, baseDraws) {
  const jobs = lottery === "ssq"
    ? [{name:"中国福利彩票官网", run:fetchSsqOfficial}, {name:"乐彩网第三方数据", run:()=>fetchTextSource("ssq")}]
    : [{name:"中国体育彩票官方接口", run:fetchDltOfficial}, {name:"乐彩网第三方数据", run:()=>fetchTextSource("dlt")}];
  const settled = await Promise.allSettled(jobs.map(j=>j.run()));
  const good = settled.flatMap((r,i)=>r.status==="fulfilled" ? [{name:jobs[i].name,rows:r.value}] : []);
  const errors = settled.flatMap((r,i)=>r.status==="rejected" ? [jobs[i].name+": "+(r.reason?.message || r.reason)] : []);
  if (good.length < 2) throw new Error("实时多源核验未完成；"+errors.join("；"));
  const baseNormalized = lottery === "ssq"
    ? baseDraws.map(d => ({ ...d, front: d.reds, back: [Number(d.blue)] }))
    : baseDraws;
  const result = mergeConfirmedDraws(baseNormalized, good, lottery);
  const appDraws = lottery === "ssq"
    ? result.draws.map(d => {
        const { front, back, ...rest } = d;
        return { ...rest, reds: front, blue: back?.[0] };
      })
    : result.draws;
  return {
    meta: { source: result.sources.join(" + "), verification: "two-source-consensus", verifiedAt: new Date().toISOString(), latestIssue: result.latest.issue },
    draws: appDraws,
    source: "live-verified",
  };
}
