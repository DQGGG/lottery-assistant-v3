function parseMoney(value) {
  if (value === null || value === undefined || value === "" || value === "_") return null;
  const amount = Number(String(value).replaceAll(",", "").replace(/[￥¥元\s]/g, ""));
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function parseSsqDraw(item) {
  const reds = String(item.red || "").split(/[,，\s]+/).filter(Boolean).map(Number);
  const blue = Number(item.blue);
  if (reds.length !== 6 || !Number.isInteger(blue)) return null;
  return {
    issue: String(item.code),
    date: item.date || null,
    front: reds,
    back: [blue],
    prizes: (Array.isArray(item.prizegrades) ? item.prizegrades : []).map((prize) => ({
      level: Number(prize.type),
      amount: parseMoney(prize.typemoney),
      winners: parseMoney(prize.typenum),
    })),
    source: "中国福利彩票官网",
    sourceUrl: "https://www.cwl.gov.cn/",
  };
}

function parseDltDraw(item) {
  const values = String(item.lotteryUnsortDrawresult || item.lotteryDrawResult || "")
    .trim().split(/[\s,，+]+/).filter(Boolean).map(Number);
  if (values.length !== 7) return null;
  return {
    issue: String(item.lotteryDrawNum || item.issue || ""),
    date: item.lotteryDrawTime || item.lotterySaleEndtime || null,
    front: values.slice(0, 5),
    back: values.slice(5, 7),
    prizes: (Array.isArray(item.prizeLevelList) ? item.prizeLevelList : []).map((prize) => ({
      label: String(prize.prizeLevel || ""),
      amount: parseMoney(prize.stakeAmountFormat ?? prize.stakeAmount),
      winners: parseMoney(prize.stakeCount),
    })),
    source: "中国体育彩票官方接口",
    sourceUrl: "https://www.lottery.gov.cn/",
  };
}

export async function fetchOfficialDraw(lottery, issue) {
  const targetIssue = String(issue || "").trim();
  if (!targetIssue) throw new Error("请先填写购买期号");

  if (lottery === "ssq") {
    const params = new URLSearchParams({
      name: "ssq",
      issueCount: "",
      issueStart: targetIssue,
      issueEnd: targetIssue,
      dayStart: "",
      dayEnd: "",
      pageNo: "1",
      pageSize: "10",
      systemType: "PC",
    });
    const response = await fetch(
      "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice?" + params,
      { cache: "no-store" },
    );
    if (!response.ok) throw new Error(`福彩官网请求失败（HTTP ${response.status}）`);
    const payload = await response.json();
    const item = (payload.result || []).find((row) => String(row.code) === targetIssue);
    if (!item) return null;
    const draw = parseSsqDraw(item);
    if (!draw) throw new Error("福彩官网返回的开奖数据格式无法识别");
    return draw;
  }

  if (lottery === "dlt") {
    for (let pageNo = 1; pageNo <= 40; pageNo += 1) {
      const params = new URLSearchParams({
        gameNo: "85",
        provinceId: "0",
        pageSize: "100",
        isVerify: "1",
        pageNo: String(pageNo),
      });
      const response = await fetch(
        "https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry?" + params,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error(`体彩官网请求失败（HTTP ${response.status}）`);
      const payload = await response.json();
      const list = payload.value?.list;
      if (!Array.isArray(list)) throw new Error("体彩官网返回的开奖数据格式无法识别");
      const item = list.find((row) => String(row.lotteryDrawNum) === targetIssue);
      if (item) {
        const draw = parseDltDraw(item);
        if (!draw) throw new Error("体彩官网返回的开奖数据格式无法识别");
        return draw;
      }
      const lastIssue = String(list[list.length - 1]?.lotteryDrawNum || "");
      if (!list.length || list.length < 100 || (lastIssue && lastIssue.localeCompare(targetIssue) < 0)) {
        return null;
      }
    }
    throw new Error("该期号超出本次官方数据检索范围，请稍后重试或核实期号");
  }

  throw new Error("未知彩种");
}
