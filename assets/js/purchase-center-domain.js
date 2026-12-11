const LOTTERY_RULES = {
  ssq: { frontCount: 6, frontMax: 33, backCount: 1, backMax: 16, name: "双色球" },
  dlt: { frontCount: 5, frontMax: 35, backCount: 2, backMax: 12, name: "大乐透" },
};

function canonical(values) {
  return values.map((value) => String(value).padStart(2, "0"));
}

function validGroups(lottery, front, back) {
  const rule = LOTTERY_RULES[lottery];
  if (!rule || front.length !== rule.frontCount || back.length !== rule.backCount) return false;
  const valid = (values, max) => values.every((n) => Number.isInteger(n) && n >= 1 && n <= max)
    && new Set(values).size === values.length;
  return valid(front, rule.frontMax) && valid(back, rule.backMax);
}

function buildCandidate(lottery, tokens) {
  const rule = LOTTERY_RULES[lottery];
  if (!rule || tokens.length !== rule.frontCount + rule.backCount) return null;
  if (!tokens.every((token) => /^\d{1,2}$/.test(token))) return null;
  const values = tokens.map(Number);
  const front = values.slice(0, rule.frontCount).sort((a, b) => a - b);
  const back = values.slice(rule.frontCount).sort((a, b) => a - b);
  if (!validGroups(lottery, front, back)) return null;
  return {
    front,
    back,
    value: canonical(front).join(" ") + " + " + canonical(back).join(" "),
  };
}

function splitContinuousDigits(lottery, digits, limit = 30) {
  const rule = LOTTERY_RULES[lottery];
  if (!rule) return [];
  const count = rule.frontCount + rule.backCount;
  const found = new Map();
  function visit(offset, tokens) {
    if (found.size >= limit) return;
    if (tokens.length === count) {
      if (offset === digits.length) {
        const candidate = buildCandidate(lottery, tokens);
        if (candidate) found.set(candidate.value, candidate);
      }
      return;
    }
    const remainingSlots = count - tokens.length - 1;
    for (let width = 1; width <= 2; width += 1) {
      const next = offset + width;
      if (next > digits.length || digits.length - next < remainingSlots
        || digits.length - next > remainingSlots * 2) continue;
      visit(next, [...tokens, digits.slice(offset, next)]);
    }
  }
  visit(0, []);
  return [...found.values()];
}

/**
 * Parse a manually entered SSQ/DLT ticket.
 * Delimited input is interpreted literally; an unseparated digit string is
 * split into every valid 7-number candidate and never silently guessed.
 */
export function parseTicketCandidates(lottery, raw) {
  const rule = LOTTERY_RULES[lottery];
  if (!rule) return { status: "invalid", candidates: [], message: "未知彩种" };
  const input = String(raw ?? "").trim();
  if (!input) return { status: "invalid", candidates: [], message: "请先输入号码" };

  let candidates = [];
  if (input.includes("+")) {
    const parts = input.split("+");
    if (parts.length !== 2) return { status: "invalid", candidates: [], message: "号码分区格式不正确" };
    const front = parts[0].trim().split(/[\s,，、;；]+/).filter(Boolean);
    const back = parts[1].trim().split(/[\s,，、;；]+/).filter(Boolean);
    const candidate = buildCandidate(lottery, [...front, ...back]);
    if (candidate) candidates = [candidate];
  } else if (/[\s,，、;；]/.test(input)) {
    const tokens = input.split(/[\s,，、;；]+/).filter(Boolean);
    const candidate = buildCandidate(lottery, tokens);
    if (candidate) candidates = [candidate];
  } else if (/^\d+$/.test(input)) {
    candidates = splitContinuousDigits(lottery, input);
  }

  if (!candidates.length) {
    return {
      status: "invalid",
      candidates: [],
      message: `无法识别。请确认${rule.frontCount}个前区和${rule.backCount}个后区号码均在范围内且不重复。`,
    };
  }
  return {
    status: candidates.length === 1 ? "ok" : "ambiguous",
    candidates,
    message: candidates.length === 1 ? "号码识别成功，请确认后再保存。" : "存在多种有效拆分，请选择正确的一组；系统不会擅自决定。",
  };
}

export function formatTicketForLottery(lottery, front, back) {
  const candidate = buildCandidate(lottery, [...front, ...back].map(String));
  return candidate?.value ?? null;
}

export { LOTTERY_RULES };

export function evaluateTicketAgainstDraw(lottery, rawTicket, draw, classifyHit, { additional = false } = {}) {
  const parsed = parseTicketCandidates(lottery, rawTicket);
  if (parsed.status !== "ok") {
    return { status: "invalid", message: "号码格式异常，无法核奖" };
  }
  const ticket = parsed.candidates[0];
  const frontHit = ticket.front.filter((number) => draw.front.includes(number)).length;
  const backHit = ticket.back.filter((number) => draw.back.includes(number)).length;
  const level = classifyHit(frontHit, backHit, draw.issue);
  const labels = ["", "一等奖", "二等奖", "三等奖", "四等奖", "五等奖", "六等奖", "七等奖", "八等奖", "九等奖"];
  const prizeLabel = level ? labels[level] : "未中奖";
  const prize = level
    ? (lottery === "ssq"
      ? (draw.prizes || []).find((item) => item.level === level)
      : (draw.prizes || []).find((item) => item.label === prizeLabel))
    : null;
  let unitPrizeAmount = level ? prize?.amount ?? null : 0;
  if (lottery === "dlt" && additional && level >= 1 && level <= 2
    && unitPrizeAmount !== null) {
    unitPrizeAmount *= 1.8;
  }
  return {
    status: "checked",
    frontHit,
    backHit,
    level,
    prizeLabel,
    unitPrizeAmount,
  };
}
