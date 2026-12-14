const HISTORY_KEY = "lottery-assistant-ticket-history-v1";

/**
 * Save a generator or LSTM batch without changing the existing history schema.
 * Returns false when input, stored data, or local storage is unavailable.
 */
export function saveTicketHistoryBatch({
  lottery,
  source,
  tickets,
  targetIssue,
}) {
  if (!["ssq", "dlt"].includes(lottery)) return false;
  if (!["生成器推荐", "LSTM预测"].includes(source)) return false;
  if (!Array.isArray(tickets) || tickets.length === 0) return false;

  try {
    const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    if (!Array.isArray(history)) return false;

    const batch = {
      id: Date.now(),
      lottery,
      savedAt: new Date().toISOString(),
      source,
    };

    if (source === "LSTM预测") {
      batch.targetIssue = String(targetIssue || "");
    }

    batch.tickets = tickets.map(String);
    history.unshift(batch);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}
