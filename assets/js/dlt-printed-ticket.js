import { parseTicketCandidates } from "./purchase-center-domain.js";

export function parseDltPrintedTicket(rawText) {
  const text = String(rawText || "").replace(/\\r/g, "").replace(/[：]/g, ":");
  const issueMatches = [
    ...text.matchAll(/第\\s*(26\\d{3})\\s*期/g),
    ...text.matchAll(/开奖期\\s*:?\\s*(26\\d{3})/g),
  ].map((match) => match[1]);
  const issues = [...new Set(issueMatches)];
  if (issues.length !== 1) {
    return { ok: false, message: issues.length ? "识别到多个开奖期号，无法确定本张彩票期号。" : "未能识别大乐透开奖期号。", fields: {} };
  }

  const rows = text.split("\\n").map((line) => line.trim()).filter(Boolean);
  const candidates = [];
  for (const line of rows) {
    const normalized = line.replace(/[＋]/g, "+");
    let parsed = parseTicketCandidates("dlt", normalized);
    if (parsed.status !== "ok" || parsed.candidates.length !== 1) {
      const match = normalized.match(/(\\d{1,2}(?:[\\s,，、]+\\d{1,2}){4})\\s*\\+\\s*(\\d{1,2}(?:[\\s,，、]+\\d{1,2}){1})/);
      if (!match) continue;
      parsed = parseTicketCandidates("dlt", match[1] + " + " + match[2]);
    }
    if (parsed.status === "ok" && parsed.candidates.length === 1) {
      candidates.push(parsed.candidates[0].value);
    }
  }
  const numbers = [...new Set(candidates)];
  if (numbers.length !== 1 || candidates.length !== 1) {
    return {
      ok: false,
      message: candidates.length > 1 ? "识别到多行大乐透号码，暂不能确定要核对哪一注。" : "未能完整识别大乐透前区和后区号码，请重新拍摄。",
      fields: {},
    };
  }
  return {
    ok: true,
    message: "大乐透号码和开奖期号识别成功，准备查询开奖数据。",
    fields: { lottery: "dlt", issue: issues[0], number: numbers[0] },
  };
}
