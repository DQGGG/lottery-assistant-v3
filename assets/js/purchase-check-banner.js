export const CHECK_BANNER_KEY = "lottery-assistant-v3-purchase-check-banner-v1";

export function buildPurchaseCheckNotice(records, lottery, issue) {
  if (!Array.isArray(records)) return null;
  const winningCount = records
    .filter((record) => record.lottery === lottery && String(record.issue) === String(issue))
    .reduce((sum, record) => sum + (record.lines || []).filter((line) =>
      line.checkResult?.status === "checked" && Number(line.checkResult?.level) > 0
    ).length, 0);
  return { lottery, issue: String(issue), winningCount };
}

export function readPurchaseCheckNotice(storage) {
  try {
    const notice = JSON.parse(storage.getItem(CHECK_BANNER_KEY) || "null");
    return notice && notice.issue ? notice : null;
  } catch (_) { return null; }
}

export function savePurchaseCheckNotice(storage, records, lottery, issue) {
  const notice = buildPurchaseCheckNotice(records, lottery, issue);
  if (!notice) return false;
  try { storage.setItem(CHECK_BANNER_KEY, JSON.stringify(notice)); return true; }
  catch (_) { return false; }
}

export function acknowledgePurchaseCheckNotice(storage) {
  try { storage.removeItem(CHECK_BANNER_KEY); return true; }
  catch (_) { return false; }
}
