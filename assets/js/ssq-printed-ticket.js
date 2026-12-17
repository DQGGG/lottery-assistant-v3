import { parseTicketCandidates } from "./purchase-center-domain.js";

export function parseSsqPrintedTicket(rawText) {
  const text = String(rawText || "").replace(/\r/g, "").replace(/[：]/g, ":");
  const issueMatches = [...text.matchAll(/开奖期\s*:?\s*(20\d{5,6})/g)].map((match) => match[1]);
  const issues = [...new Set(issueMatches)];
  if (issues.length !== 1) {
    return { ok: false, message: issues.length ? "识别到多个开奖期号，无法确定本张彩票期号。" : "未能识别开奖期号。", fields: {} };
  }

  const rows = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const candidates = [];
  for (const line of rows) {
    // Only read the number row; count text in parentheses is intentionally ignored.
    const match = line.match(/^[A-Z]\\.?\\s*(.*?)\\s*-\\s*(\\d{1,2})(?:\\s*\\(\\s*\\d+\\s*\\))?\\s*$/i);
    if (!match) continue;
    const front = match[1].match(/\\d{1,2}/g) || [];
    const parsed = parseTicketCandidates("ssq", front.join(" ") + " + " + match[2]);
    if (parsed.status === "ok" && parsed.candidates.length === 1) {
      candidates.push(parsed.candidates[0].value);
    }
  }
  const numbers = [...new Set(candidates)];
  if (numbers.length !== 1 || candidates.length !== 1) {
    return {
      ok: false,
      message: candidates.length > 1 ? "识别到多行号码，暂不能确定要核对哪一注。" : "未能完整识别双色球号码，请重新拍摄。",
      fields: {},
    };
  }
  return {
    ok: true,
    message: "双色球号码和开奖期号识别成功，准备查询开奖数据。",
    fields: { lottery: "ssq", issue: issues[0], number: numbers[0] },
  };
}
