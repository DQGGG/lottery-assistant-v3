const HISTORY_KEY = "lottery-assistant-ticket-history-v1";
const PURCHASE_KEY = "lottery-assistant-v3-purchase-center-v1";

function readArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch (_) {
    return [];
  }
}

function collectPendingTickets(lottery) {
  const history = readArray(HISTORY_KEY);
  const purchases = readArray(PURCHASE_KEY);
  const existing = new Set(purchases.map((record) => record.sourceHistory?.ticketId).filter(Boolean));
  const items = [];
  for (const batch of history.filter((item) => item.lottery === lottery)) {
    const ids = Array.isArray(batch.ticketIds) ? batch.ticketIds : [];
    const purchased = new Set(Array.isArray(batch.purchasedTicketIds) ? batch.purchasedTicketIds : []);
    const issues = batch.ticketIssues && typeof batch.ticketIssues === "object" ? batch.ticketIssues : {};
    for (let index = 0; index < (batch.tickets || []).length; index += 1) {
      const ticketId = ids[index];
      if (!ticketId || !purchased.has(ticketId) || existing.has(ticketId)) continue;
      items.push({ ticketId, index, ticket: batch.tickets[index], issue: String(issues[ticketId] || "").trim() });
    }
  }
  return items;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"\']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"' : "&quot;", "\'": "&#39;" }[char]));
}

function createDialog(lottery, items) {
  const dialog = document.createElement("dialog");
  dialog.className = "app-update-dialog purchase-transfer-dialog";
  const title = lottery === "dlt" ? "大乐透号码转入" : "双色球号码转入";
  const rows = items.map((item, index) => `
    <div class="purchase-transfer-row" data-ticket-id="${escapeHtml(item.ticketId)}">
      <div class="purchase-transfer-ticket">
        <strong>第 ${index + 1} 注</strong>
        <span>${escapeHtml(item.ticket)}</span>
        <small>购买期号：${escapeHtml(item.issue)}</small>
      </div>
      <label class="field purchase-transfer-amount">
        <span>实际金额（元）</span>
        <input type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="请输入金额" data-amount />
      </label>
      ${lottery === "dlt" ? `<label class="purchase-transfer-additional"><input type="checkbox" data-additional /> 追加投注</label>` : ""}
    </div>`).join("");
  dialog.innerHTML = `
    <form class="app-update-panel purchase-transfer-panel">
      <div class="app-update-heading">
        <div><div class="app-update-kicker">PURCHASE TRANSFER</div><h2>${title}</h2></div>
        <button class="app-update-close" type="button" data-cancel aria-label="取消">×</button>
      </div>
      <p class="app-update-status">请逐注填写实际购买金额。金额按每注单独保存，不会自动按默认金额估算。</p>
      <div class="purchase-transfer-list">${rows}</div>
      <div class="app-update-actions">
        <button type="button" data-cancel>取消</button>
        <button type="submit" class="app-update-primary">确认转入</button>
      </div>
    </form>`;
  document.body.append(dialog);
  return dialog;
}

export function showPurchaseTransferDialog(lottery, transferTickets) {
  const items = collectPendingTickets(lottery);
  if (items.some((item) => !item.issue)) {
    return Promise.resolve(transferTickets(lottery, () => null, () => false));
  }
  if (!items.length) {
    return Promise.resolve(transferTickets(lottery, () => null, () => false));
  }

  return new Promise((resolve) => {
    const dialog = createDialog(lottery, items);
    const form = dialog.querySelector("form");
    const close = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.querySelectorAll("[data-cancel]").forEach((button) => button.addEventListener("click", () => close(null)));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const amounts = new Map();
      const additional = new Map();
      for (const row of dialog.querySelectorAll("[data-ticket-id]")) {
        const id = row.dataset.ticketId;
        const amount = Number(row.querySelector("[data-amount]")?.value);
        if (!Number.isFinite(amount) || amount <= 0) {
          row.querySelector("[data-amount]")?.focus();
          return;
        }
        amounts.set(id, amount);
        additional.set(id, row.querySelector("[data-additional]")?.checked === true);
      }
      const result = transferTickets(
        lottery,
        ({ ticketId }) => amounts.get(ticketId),
        ({ ticketId }) => additional.get(ticketId) === true,
      );
      close(result);
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close(null);
    });
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  });
}
