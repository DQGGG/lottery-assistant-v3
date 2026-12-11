import { parseTicketCandidates } from "./purchase-center-domain.js";

const STORAGE_KEY = "lottery-assistant-v3-purchase-center-v1";

function localDateValue() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function readRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : null;
  } catch (_) {
    return null;
  }
}

function money(value) {
  return "¥" + (Number(value) || 0).toFixed(2);
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setupPurchaseCenter(lottery) {
  const root = document.querySelector("#purchaseCenterRoot");
  if (!root) return;

  const form = root.querySelector("#purchaseEntryForm");
  const lineList = root.querySelector("#purchaseEntryLines");
  const recordList = root.querySelector("#purchaseRecordList");
  const notice = root.querySelector("#purchaseFormNotice");
  const sourceSelect = root.querySelector("#purchaseSource");
  let activeFilter = "全部记录";

  function currentRecords() {
    const stored = readRecords();
    return (Array.isArray(stored) ? stored : [])
      .filter((record) => record.lottery === lottery)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }

  function addEntryLine() {
    const row = element("div", "purchase-entry-line");
    const numberField = element("div", "purchase-line-field");
    const numberLabel = element("label", "", "购买号码");
    const numberInput = element("input");
    numberInput.type = "text";
    numberInput.dataset.number = "true";
    numberInput.setAttribute("aria-label", "购买号码");
    numberInput.placeholder = lottery === "ssq" ? "例如：03 08 12 19 25 31 + 09" : "例如：03 08 12 19 25 + 04 09";
    numberLabel.append(numberInput);
    numberField.append(numberLabel);

    const recognitionBox = element("div", "purchase-recognition");
    const recognizeButton = element("button", "btn ghost", "智能识别");
    recognizeButton.type = "button";
    recognizeButton.addEventListener("click", () => {
      recognitionBox.replaceChildren();
      const result = parseTicketCandidates(lottery, numberInput.value);
      recognitionBox.append(element("span", "meta", result.message));
      result.candidates.forEach((candidate, index) => {
        const choose = element("button", "btn ghost", result.candidates.length > 1
          ? `候选 ${index + 1}：${candidate.value}`
          : `确认号码：${candidate.value}`);
        choose.type = "button";
        choose.addEventListener("click", () => {
          numberInput.value = candidate.value;
          recognitionBox.replaceChildren(element("span", "meta", "号码已确认，可以继续填写倍数和实际金额。"));
        });
        recognitionBox.append(choose);
      });
    });
    recognitionBox.append(recognizeButton);
    numberField.append(recognitionBox);

    const multiplierField = element("label", "purchase-line-field purchase-line-small");
    multiplierField.append(element("span", "", "倍数"));
    const multiplierInput = element("input");
    multiplierInput.type = "number";
    multiplierInput.min = "1";
    multiplierInput.step = "1";
    multiplierInput.value = "1";
    multiplierInput.dataset.multiplier = "true";
    multiplierField.append(multiplierInput);

    const amountField = element("label", "purchase-line-field purchase-line-small");
    amountField.append(element("span", "", "本注金额（元）"));
    const amountInput = element("input");
    amountInput.type = "number";
    amountInput.min = "0.01";
    amountInput.step = "0.01";
    amountInput.placeholder = "手动填写";
    amountInput.dataset.amount = "true";
    amountField.append(amountInput);

    const remove = element("button", "btn ghost purchase-remove-line", "删除");
    remove.type = "button";
    remove.setAttribute("aria-label", "删除这一注");
    remove.addEventListener("click", () => {
      if (lineList.children.length > 1) row.remove();
      else numberInput.value = "";
    });

    row.append(numberField, multiplierField, amountField, remove);
    lineList.append(row);
  }

  function showForm(source) {
    form.hidden = false;
    if (source) sourceSelect.value = source;
    if (!lineList.children.length) addEntryLine();
    const dateInput = root.querySelector("#purchaseDate");
    if (!dateInput.value) dateInput.value = localDateValue();
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function render() {
    const records = currentRecords();
    const totalAmount = records.reduce((sum, record) => {
      return sum + (Array.isArray(record.lines) ? record.lines.reduce((n, line) => n + (Number(line.amount) || 0), 0) : 0);
    }, 0);
    const waitingDraw = records.filter((record) => record.status === "待开奖").length;
    const waitingPrize = records.filter((record) => record.status === "待核奖").length;
    root.querySelector("#purchaseStatCount").textContent = String(records.length);
    root.querySelector("#purchaseStatAmount").textContent = money(totalAmount);
    root.querySelector("#purchaseStatWaiting").textContent = String(waitingDraw);
    root.querySelector("#purchaseStatCheck").textContent = String(waitingPrize);

    recordList.replaceChildren();
    if (readRecords() === null) {
      notice.textContent = "本机购买记录读取失败或数据格式异常。为防止覆盖旧数据，暂时禁止保存；请先备份并恢复记录。";
    }
    const visible = records.filter((record) => activeFilter === "全部记录" || record.status === activeFilter);
    root.querySelector("#purchaseRecordCount").textContent = "当前 " + visible.length + " 条";

    if (!visible.length) {
      const empty = element("div", "purchase-empty");
      empty.append(element("div", "purchase-empty-mark", "＋"));
      empty.append(element("strong", "", activeFilter === "全部记录" ? "还没有购买记录" : "暂无此状态的记录"));
      empty.append(element("p", "", "可以先录入实体彩票，购买记录会保存在当前设备的浏览器中。"));
      recordList.append(empty);
      return;
    }

    visible.forEach((record) => {
      const card = element("article", "purchase-record");
      const head = element("div", "purchase-record-head");
      const title = element("div", "purchase-record-title");
      title.append(element("strong", "", lottery === "ssq" ? "双色球" : "大乐透"));
      title.append(element("span", "purchase-record-issue", (record.issue || "未填写期号") + " 期"));
      const status = element("span", "purchase-status", record.status || "待开奖");
      if (record.status === "已核奖") status.classList.add("is-checked");
      else if (record.status === "待核奖") status.classList.add("is-checking");
      else status.classList.add("is-waiting");
      head.append(title, status);
      card.append(head);

      const lines = Array.isArray(record.lines) ? record.lines : [];
      lines.forEach((line, index) => {
        const lineNode = element("div", "purchase-record-line");
        lineNode.append(element("span", "purchase-record-index", String(index + 1).padStart(2, "0")));
        lineNode.append(element("span", "purchase-record-number", line.number || "号码未填写"));
        const meta = element("span", "purchase-record-meta", (Number(line.multiplier) || 1) + "倍 · " + money(line.amount));
        lineNode.append(meta);
        card.append(lineNode);
      });

      const foot = element("div", "purchase-record-foot");
      foot.append(element("span", "", "购买日期：" + (record.date || "未填写")));
      foot.append(element("span", "", "来源：" + (record.source || "手动录入")));
      foot.append(element("strong", "", money(lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0))));
      card.append(foot);
      recordList.append(card);
    });
  }

  root.querySelector("#purchaseAddButton").addEventListener("click", () => showForm("手动录入"));
  root.querySelector("#purchaseEntityButton").addEventListener("click", () => showForm("实体彩票"));
  root.querySelector("#purchaseCancelButton").addEventListener("click", () => {
    form.hidden = true;
    notice.textContent = "";
  });
  root.querySelector("#purchaseAddLineButton").addEventListener("click", addEntryLine);

  root.querySelectorAll("[data-purchase-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.purchaseFilter;
      root.querySelectorAll("[data-purchase-filter]").forEach((item) => {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", active ? "true" : "false");
      });
      render();
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    notice.textContent = "";
    const issue = root.querySelector("#purchaseIssue").value.trim();
    const date = root.querySelector("#purchaseDate").value;
    const rows = Array.from(lineList.querySelectorAll(".purchase-entry-line"));
    if (!issue || !date || !rows.length) {
      notice.textContent = "请填写开奖期号、购买日期和至少一注号码。";
      return;
    }

    const lines = [];
    for (const row of rows) {
      const number = row.querySelector("[data-number]").value.trim();
      const multiplier = Number(row.querySelector("[data-multiplier]").value);
      const amount = Number(row.querySelector("[data-amount]").value);
      if (!number || !Number.isInteger(multiplier) || multiplier < 1 || !Number.isFinite(amount) || amount <= 0) {
        notice.textContent = "每注都需要填写号码、正整数倍数和大于 0 的实际金额。";
        return;
      }
      lines.push({ number, multiplier, amount });
    }

    const records = readRecords();
    if (!Array.isArray(records)) {
      notice.textContent = "本机购买记录读取失败或数据格式异常，已停止保存以防止覆盖旧数据。请先备份并恢复记录。";
      return;
    }
    records.push({
      id: "purchase-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
      lottery,
      issue,
      date,
      source: sourceSelect.value,
      status: "待开奖",
      lines,
      createdAt: new Date().toISOString(),
    });

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch (_) {
      notice.textContent = "当前浏览器无法保存本地记录，请检查存储空间或浏览器权限。";
      return;
    }

    root.querySelector("#purchaseIssue").value = "";
    lineList.replaceChildren();
    addEntryLine();
    form.hidden = true;
    activeFilter = "全部记录";
    root.querySelectorAll("[data-purchase-filter]").forEach((button) => {
      const active = button.dataset.purchaseFilter === activeFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    render();
  });

  addEntryLine();
  render();
}

export { setupPurchaseCenter };
