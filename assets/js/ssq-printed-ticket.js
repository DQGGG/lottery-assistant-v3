import { parseTicketCandidates } from "./purchase-center-domain.js";

export function parseSsqPrintedTicket(rawText) {
  const text = String(rawText || "").replace(/\r/g, "");
  const issue = text.match(/开奖期\s*[:：]?\s*(20\d{5,6})/)?.[1] || "";
  const amountMatch = text.match(/合计\s*([0-9]+(?:\.[0-9]{1,2})?)\s*元/);
  const amount = amountMatch ? Number(amountMatch[1]) : null;
  const rows = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const ticketRows = rows.map((line) => {
    const match = line.match(/^([A-Z])\.?\s*(.*?)\s*-\s*(\d{1,2})\s*\(\s*(\d+)\s*\)\s*$/i);
    if (!match) return null;
    const front = match[2].match(/\d{1,2}/g) || [];
    const parsed = parseTicketCandidates("ssq", front.join(" ") + " + " + match[3]);
    if (parsed.status !== "ok" || parsed.candidates.length !== 1) return null;
    return { label: match[1].toUpperCase(), number: parsed.candidates[0].value, count: Number(match[4]) };
  }).filter(Boolean);
  const dateMatch = text.match(/(\d{2})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  const purchaseDate = dateMatch
    ? `20${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`
    : "";
  if (!issue) return { ok: false, message: "未能可靠识别开奖期号。", fields: {} };
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, message: "未能可靠识别票面合计金额。", fields: {} };
  if (ticketRows.length !== 1) return { ok: false, message: "当前样本识别规则要求恰好一行单式号码；多注或复式票暂不自动入账。", fields: {} };
  const ticket = ticketRows[0];
  if (!Number.isInteger(ticket.count) || ticket.count !== 1) {
    return { ok: false, message: "票面注数不是当前单式样本规则，暂不自动入账。", fields: {} };
  }
  const unitPrice = 2;
  const multiplier = amount / (ticket.count * unitPrice);
  if (!Number.isInteger(multiplier) || multiplier < 1
    || ticket.count * multiplier * unitPrice !== amount) {
    return { ok: false, message: "票面金额与注数、倍数无法相互验证，暂不自动入账。", fields: {} };
  }
  return {
    ok: true,
    message: "双色球单式票识别成功，号码、期号、注数和金额校验一致。",
    fields: { lottery: "ssq", issue, number: ticket.number, count: ticket.count, multiplier, amount, purchaseDate },
  };
}
