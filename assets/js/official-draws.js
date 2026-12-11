const OFFICIAL_DATA_URL = "./data/official-draws.json";

export async function fetchOfficialDraw(lottery, issue) {
  const targetIssue = String(issue || "").trim();
  if (!targetIssue) throw new Error("请先填写购买期号");
  if (lottery !== "ssq" && lottery !== "dlt") throw new Error("未知彩种");

  // 只读取同源静态 JSON。官方站点请求由 GitHub Actions 完成，避免手机浏览器跨域失败。
  const response = await fetch(OFFICIAL_DATA_URL, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("开奖数据文件读取失败（HTTP " + response.status + "）");
  }
  let payload;
  try {
    payload = await response.json();
  } catch (_) {
    throw new Error("官方开奖数据文件不是有效的 JSON");
  }
  if (!payload || !Array.isArray(payload.draws)) {
    throw new Error("官方开奖数据文件格式异常");
  }

  const draw = payload.draws.find((item) =>
    item && item.lottery === lottery && String(item.issue) === targetIssue
  );
  if (!draw) {
    const status = payload.meta && payload.meta.sourceStatus && payload.meta.sourceStatus[lottery];
    if (status && status !== "ok" && status !== "ok-third-party") {
      throw new Error(lottery === "dlt"
        ? "大乐透官方数据源暂不可用，数据尚未同步；请稍后重试。"
        : "双色球数据源暂不可用，数据尚未同步；请稍后重试。");
    }
    return null;
  }
  if (!Array.isArray(draw.front) || !Array.isArray(draw.back)) {
    throw new Error("官方开奖数据记录格式异常");
  }
  return {
    ...draw,
    prizes: Array.isArray(draw.prizes) ? draw.prizes : [],
    source: draw.source || (lottery === "ssq" ? "中国福利彩票官网" : "中国体育彩票官方接口"),
    sourceUrl: draw.sourceUrl || (lottery === "ssq" ? "https://www.cwl.gov.cn/" : "https://www.lottery.gov.cn/"),
    officialUrl: draw.officialUrl || (lottery === "ssq" ? "https://www.cwl.gov.cn/" : "https://www.lottery.gov.cn/"),
  };
}
