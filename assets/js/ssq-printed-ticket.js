import { parseTicketCandidates } from "./purchase-center-domain.js";

function unique(values) {
  return [...new Set(values)];
}

export function parseSsqPrintedTicket(rawText) {
  const text = String(rawText || "").replace(/\r/g, "").replace(/[：]/g, ":");
  const issue = text.match(/开奖期\s*:?\s*(20\d{5,6})/)?.[1] || "";
  const amountPatterns = [
    /合计\s*[:：]?\s*([0-9]+(?:\.[0-9]{1,2})?)\s*元/,
    /开奖期\s*[:：]?[^\n]*?([^\d]|^)([0-9]+(?:\.[0-9]{1,2})?)\s*元/,
  ];
  let amount = null;
  const totalMatch = text.match(amountPatterns[0]);
  if (totalMatch) amount = Number(totalMatch[1]);
  if (amount === null) {
    const issueLine = text.split("\n").find((line) => /开奖期/.test(line)) || "";
    const inlineAmount = issueLine.match(/(?:^|[^\d])([0-9]+(?:\.[0-9]{1,2})?)\s*元/);
    if (inlineAmount) amount = Number(inlineAmount[1]);
  }

  const rows = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const ticketRows = rows.map((line) => {
    // ML Kit may insert spaces around punctuation or duplicate a digit in the
    // parenthesized count. Keep the number extraction independent of spacing.
    const match = line.match(/^([A-Z])\.?\s*(.*?)\s*-\s*(\d{1,2})\s*\(\s*(\d{1,2})\s*\)\s*$/i);
    if (!match) return null;
    const front = match[2].match(/\d{1,2}/g) || [];
    const parsed = parseTicketCandidates("ssq", front.join(" ") + " + " + match[3]);
    if (parsed.status !== "ok" || parsed.candidates.length !== 1) return null;
    const rawCount = match[4];
    const countCandidates = [Number(rawCount)];
    // A repeated single digit such as "(11)" can be an OCR duplicate of "(1)".
    // It is only accepted when the ticket total independently validates it.
    if (/^(\d)\1$/.test(rawCount)) countCandidates.push(Number(rawCount[0]));
    return {
      label: match[1].toUpperCase(),
      number: parsed.candidates[0].value,
      countCandidates: unique(countCandidates),
    };
  }).filter(Boolean);

  const dateMatch = text.match(/(\d{2})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  const purchaseDate = dateMatch
    ? `20${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`
    : "";

  if (!issue) return { ok: false, message: "未能可靠识别开奖期号。", fields: {} };
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, message: "未能可靠识别票面合计金额。", fields: {} };
  if (ticketRows.length !== 1) return { ok: false, message: "当前仅自动录入一行单式号码；多注或复式票暂不自动入账。", fields: {} };

  const ticket = ticketRows[0];
  const validCombinations = [];
  for (const count of ticket.countCandidates) {
    if (!Number.isInteger(count) || count < 1) continue;
    const multiplier = amount / (count * 2);
    if (Number.isInteger(multiplier) && multiplier >= 1) {
      validCombinations.push({ count, multiplier });
    }
  }
  if (validCombinations.length !== 1) {
    return {
      ok: false,
      message: validCombinations.length
        ? "票面注数存在多种可能，无法可靠区分，暂不自动入账。"
        : "票面金额与注数、倍数无法相互验证，暂不自动入账。",
      fields: {},
    };
  }
  const { count, multiplier } = validCombinations[0];
  return {
    ok: true,
    message: "双色球单式票识别成功，号码、期号、注数和金额校验一致。",
    fields: { lottery: "ssq", issue, number: ticket.number, count, multiplier, amount, purchaseDate },
  };
}
