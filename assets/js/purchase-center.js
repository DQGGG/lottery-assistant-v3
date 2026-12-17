import { evaluateTicketAgainstDraw, parseTicketCandidates } from "./purchase-center-domain.js";
import { fetchVerifiedDraw } from "./realtime-draws.js";
import { classifyHit as classifySsqHit } from "./ssq-prize.js";
import { classifyHit as classifyDltHit } from "./dlt-prize.js";
import { CHECK_BANNER_KEY, readPurchaseCheckNotice, savePurchaseCheckNotice, acknowledgePurchaseCheckNotice } from "./purchase-check-banner.js";
import { readPurchaseRecycleBin, movePurchaseLineToRecycleBin, restorePurchaseRecycleItem, permanentlyDeletePurchaseRecycleItem } from "./purchase-recycle-bin.js";
import { checkPendingPurchaseRecords } from "./purchase-check-batch.js";
import { parseSsqPrintedTicket } from "./ssq-printed-ticket.js";

const STORAGE_KEY = "lottery-assistant-v3-purchase-center-v1";


function renderTopCheckBanner() {
  const host = document.querySelector("#purchaseCheckBannerHost");
  if (!host) return;
  const notice = readPurchaseCheckNotice(localStorage);
  host.replaceChildren();
  if (!notice || !notice.issue) return;
  const isWinning = Number(notice.winningCount) > 0;
  const banner = element("section", "purchase-check-banner " + (isWinning ? "is-winning" : "is-clear"));
  banner.setAttribute("role", "status");
  banner.setAttribute("aria-live", "polite");
  const heading = element("strong", "purchase-check-banner-title", isWinning ? "发现中奖记录" : "核对完成");
  const lotteryName = notice.lottery === "ssq" ? "双色球" : "大乐透";
  const message = element("p", "purchase-check-banner-message",
    lotteryName + "第 " + notice.issue + " 期核对完成，" +
    (isWinning ? "发现 " + notice.winningCount + " 注中奖记录。" : "暂无中奖记录。"));
  const actions = element("div", "purchase-check-banner-actions");
  const acknowledge = element("button", "btn ghost", "我知道了");
  acknowledge.type = "button";
  acknowledge.addEventListener("click", () => {
    acknowledgePurchaseCheckNotice(localStorage);
    host.replaceChildren();
  });
  actions.append(acknowledge);
  banner.append(heading, message, actions);
  host.append(banner);
}

function saveTopCheckBanner(lottery, issue) {
  const records = readRecords();
  if (savePurchaseCheckNotice(localStorage, records, lottery, issue)) renderTopCheckBanner();
}



function localDateValue() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function localDateFrom(value) {
  if (!value) return localDateValue();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return localDateValue();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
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

const HISTORY_STORAGE_KEY = "lottery-assistant-ticket-history-v1";

export function transferPurchasedHistoryTickets(lottery, amountProvider, additionalProvider = () => false) {
  let history;
  let purchases;
  try {
    history = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || "[]");
    purchases = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch (_) {
    return { ok: false, message: "历史记录或购买记录读取失败，未进行转入。" };
  }
  if (!Array.isArray(history) || !Array.isArray(purchases)) {
    return { ok: false, message: "本机记录格式异常，已停止转入以保护原数据。" };
  }

  // Validate candidate history batches before pairing ticket values with IDs.
  // Legacy, never-purchased batches may not have IDs yet; the history UI assigns
  // them when the user marks a ticket as purchased.
  for (const batch of history.filter((item) => item?.lottery === lottery)) {
    if (!Array.isArray(batch.tickets)) {
      return { ok: false, message: "选号历史号码列表格式异常，已停止转入以保护原数据。" };
    }
    const hasPurchasedIds = Array.isArray(batch.purchasedTicketIds) && batch.purchasedTicketIds.length > 0;
    if (batch.purchasedTicketIds !== undefined && !Array.isArray(batch.purchasedTicketIds)) {
      return { ok: false, message: "选号历史购买标记格式异常，已停止转入以保护原数据。" };
    }
    if (!Array.isArray(batch.ticketIds)) {
      if (hasPurchasedIds) {
        return { ok: false, message: "已购买号码缺少对应编号，已停止转入以保护原数据。" };
      }
      continue;
    }
    if (batch.ticketIds.length !== batch.tickets.length) {
      return { ok: false, message: "选号历史号码与编号数量不一致，已停止转入以保护原数据。" };
    }
    const ids = batch.ticketIds;
    if (ids.some((id) => typeof id !== "string" || !id.trim()) || new Set(ids).size !== ids.length) {
      return { ok: false, message: "选号历史存在空白或重复编号，已停止转入以保护原数据。" };
    }
    if (hasPurchasedIds && batch.purchasedTicketIds.some((id) => !ids.includes(id))) {
      return { ok: false, message: "已购买标记找不到对应号码，已停止转入以保护原数据。" };
    }
  }

  const existingSources = new Set(purchases
    .map((record) => record.sourceHistory?.ticketId)
    .filter(Boolean));
  const additions = [];
  const removals = new Map();

  for (const batch of history.filter((item) => item.lottery === lottery)) {
    const ids = Array.isArray(batch.ticketIds) ? batch.ticketIds : [];
    const purchased = new Set(Array.isArray(batch.purchasedTicketIds) ? batch.purchasedTicketIds : []);
    const issues = batch.ticketIssues && typeof batch.ticketIssues === "object" ? batch.ticketIssues : {};
    for (let index = 0; index < (batch.tickets || []).length; index += 1) {
      const ticketId = ids[index];
      if (!ticketId || !purchased.has(ticketId)) continue;
      const issue = String(issues[ticketId] || "").trim();
      if (!issue) {
        return { ok: false, message: "有已购买号码尚未填写购买期号，请补齐后再转入。" };
      }
      if (!existingSources.has(ticketId)) {
        const amount = amountProvider({ lottery, batch, ticket: batch.tickets[index], ticketId, index, issue });
        if (amount === null || amount === undefined || amount === "") {
          return { ok: false, cancelled: true, message: "已取消转入，选号历史保持不变。" };
        }
        const numericAmount = Number(amount);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
          return { ok: false, message: "每注实际金额必须大于 0，选号历史保持不变。" };
        }
        const additional = lottery === "dlt" ? additionalProvider({ batch, ticket: batch.tickets[index], ticketId, index, issue }) === true : false;
        additions.push({
          id: "purchase-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
          lottery,
          issue,
          date: localDateFrom(batch.ticketPurchasedAt?.[ticketId]),
          source: "选号历史转入",
          status: "待开奖",
          lines: [{ number: batch.tickets[index], multiplier: 1, amount: numericAmount, additional }],
          sourceHistory: {
            batchId: batch.id,
            ticketId,
            savedAt: batch.savedAt || null,
            method: batch.method || batch.source || "选号历史",
          },
          createdAt: new Date().toISOString(),
        });
      }
      if (!removals.has(batch.id)) removals.set(batch.id, new Set());
      removals.get(batch.id).add(ticketId);
    }
  }

  const transferredCount = [...removals.values()].reduce((sum, ids) => sum + ids.size, 0);
  if (!transferredCount) {
    return { ok: false, message: "没有找到已勾选且填写期号的号码，请先标记已购买。" };
  }

  const nextHistory = [];
  for (const batch of history) {
    const removeIds = removals.get(batch.id);
    if (!removeIds) {
      nextHistory.push(batch);
      continue;
    }
    const oldIds = Array.isArray(batch.ticketIds) ? batch.ticketIds : [];
    const keepIndexes = oldIds.map((id, index) => ({ id, index })).filter(({ id }) => !removeIds.has(id));
    if (!keepIndexes.length) continue;
    const nextBatch = {
      ...batch,
      tickets: keepIndexes.map(({ index }) => batch.tickets[index]),
      ticketIds: keepIndexes.map(({ id }) => id),
      purchasedTicketIds: (batch.purchasedTicketIds || []).filter((id) => !removeIds.has(id)),
      ticketIssues: Object.fromEntries(Object.entries(batch.ticketIssues || {}).filter(([id]) => !removeIds.has(id))),
      ticketPurchasedAt: Object.fromEntries(Object.entries(batch.ticketPurchasedAt || {}).filter(([id]) => !removeIds.has(id))),
    };
    nextHistory.push(nextBatch);
  }

  const nextPurchases = [...purchases, ...additions];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPurchases));
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(nextHistory));
  } catch (_) {
    // If history removal failed after purchase save, restore the purchase snapshot.
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(purchases)); } catch (_) {}
    return { ok: false, message: "保存失败，未完成转入；请检查本机存储空间。" };
  }
  // Notify the already-mounted purchase center so transferred tickets appear immediately.
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new window.CustomEvent("lottery-assistant:purchase-records-updated", {
      detail: { lottery, source: "history-transfer" },
    }));
  }
  return { ok: true, count: transferredCount, message: `已转入 ${transferredCount} 注购买记录，选号历史中的对应号码已移除。` };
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
  const checkNotice = root.querySelector("#purchaseCheckNotice");
  const sourceSelect = root.querySelector("#purchaseSource");
  const recycleToggle = root.querySelector("#purchaseRecycleBinToggle");
  const recyclePanel = root.querySelector("#purchaseRecycleBinPanel");
  const recycleList = root.querySelector("#purchaseRecycleBinList");
  let recycleOpen = false;
  let activeFilter = "全部记录";
  const drawRequestsByIssue = new Map();

  function getVerifiedDrawForIssue(issue) {
    const key = String(issue);
    if (!drawRequestsByIssue.has(key)) {
      const request = fetchVerifiedDraw(lottery, key).finally(() => drawRequestsByIssue.delete(key));
      drawRequestsByIssue.set(key, request);
    }
    return drawRequestsByIssue.get(key);
  }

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

    let additionalField = null;
    if (lottery === "dlt") {
      additionalField = element("label", "purchase-line-field purchase-line-small");
      additionalField.append(element("span", "", "追加投注"));
      const additionalInput = element("input");
      additionalInput.type = "checkbox";
      additionalInput.dataset.additional = "true";
      additionalField.append(additionalInput);
    }

    const remove = element("button", "btn ghost purchase-remove-line", "删除");
    remove.type = "button";
    remove.setAttribute("aria-label", "删除这一注");
    remove.addEventListener("click", () => {
      if (lineList.children.length > 1) row.remove();
      else numberInput.value = "";
    });

    if (lottery === "dlt") row.classList.add("purchase-entry-line-dlt");
    row.append(numberField, multiplierField, amountField);
    if (additionalField) row.append(additionalField);
    row.append(remove);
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

  async function checkRecord(recordId, suppliedDraw = undefined) {
    const records = readRecords();
    if (!Array.isArray(records)) {
      checkNotice.textContent = "购买记录读取失败，已停止核奖。";
      return;
    }
    const record = records.find((item) => item.id === recordId && item.lottery === lottery);
    if (!record) {
      checkNotice.textContent = "找不到这条购买记录。";
      return;
    }
    let draw = suppliedDraw;
    if (draw === undefined) {
      try {
        draw = await getVerifiedDrawForIssue(record.issue);
      } catch (error) {
        checkNotice.textContent = `开奖数据源暂时无法获取：${error.message || "网络或接口异常"}。本次未修改核奖结果。`;
        return;
      }
    }
    if (!draw) {
      checkNotice.textContent = `${lottery === "ssq" ? "双色球" : "大乐透"}第 ${record.issue} 期尚未查到开奖数据；当前状态“${record.status || "待开奖"}”和已有核奖结果均已保留。`;
      return;
    }

    const snapshot = JSON.stringify({
      issue: draw.issue, front: draw.front, back: draw.back, prizes: draw.prizes,
    });
    const checkedAt = new Date().toISOString();
    const previousResults = (record.lines || []).map((line) => line.checkResult || null);
    if (record.checkedDrawSnapshot && record.checkedDrawSnapshot !== snapshot) {
      if (!Array.isArray(record.revisions)) record.revisions = [];
      record.revisions.push({
        checkedAt,
        issue: record.issue,
        reason: "实时双来源核验的开奖数据发生变化，保留前次核奖结果",
        previousDrawSnapshot: record.checkedDrawSnapshot,
        previousResults,
      });
    }

    const classifyHit = lottery === "ssq" ? classifySsqHit : classifyDltHit;
    for (const line of record.lines || []) {
      const evaluation = evaluateTicketAgainstDraw(lottery, line.number, draw, classifyHit, {
        additional: line.additional === true,
      });
      if (evaluation.status !== "checked") {
        line.checkResult = { ...evaluation, checkedAt };
        continue;
      }
      const multiplier = Math.max(1, Number(line.multiplier) || 1);
      line.checkResult = {
        ...evaluation,
        checkedAt,
        issue: draw.issue,
        source: draw.source,
        sourceUrl: draw.sourceUrl,
        phase: evaluation.level > 0
          ? (evaluation.unitPrizeAmount === null ? "draw-confirmed-prize-pending" : "fully-confirmed")
          : "draw-confirmed-no-prize",
        prizeAmount: evaluation.level > 0 && evaluation.unitPrizeAmount !== null
          ? evaluation.unitPrizeAmount * multiplier
          : (evaluation.level > 0 ? null : 0),
        prizeStatus: evaluation.level > 0
          ? (evaluation.unitPrizeAmount === null ? "待官方奖金明细" : "官方奖金已确认")
          : "未中奖",
        prizeSource: evaluation.level > 0 && evaluation.unitPrizeAmount !== null ? draw.prizeSource || draw.source : null,
        drawSnapshot: snapshot,
      };
    }

    record.checkedAt = checkedAt;
    record.checkedDrawSnapshot = snapshot;
    record.drawSource = draw.source;
    record.drawSourceUrl = draw.sourceUrl;
    record.drawOfficialUrl = draw.officialUrl;
    const allDrawsChecked = (record.lines || []).every((line) => line.checkResult?.status === "checked");
    const hasPotentialPrize = (record.lines || []).some((line) => Number(line.checkResult?.level) > 0 && line.checkResult?.prizeAmount === null);
    record.status = allDrawsChecked && !hasPotentialPrize ? "已核奖" : "待核奖";
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
      const thirdPartyNotice = draw.verified
        ? "（官方与第三方号码已交叉验证；奖金金额待官方奖级数据确认）"
        : "";
      const prizePending = (record.lines || []).some((line) => Number(line.checkResult?.level) > 0 && line.checkResult?.prizeAmount === null);
      checkNotice.textContent = `已使用${draw.source}确认第 ${draw.issue} 期开奖号码并完成命中判断${prizePending ? "；命中注的奖金等待官方明细公布后再确认" : ""}${thirdPartyNotice}；${record.revisions?.length || 0} 条数据修订记录。`;
      if (allDrawsChecked) {
        saveTopCheckBanner(lottery, draw.issue);
      }
    } catch (_) {
      checkNotice.textContent = "核奖结果保存失败，原购买记录未被覆盖。";
    }
  }

  function renderRecycleBin() {
    const items = readPurchaseRecycleBin(localStorage);
    recycleList.replaceChildren();
    if (!Array.isArray(items)) {
      recycleList.append(element("p", "purchase-form-notice", "回收站数据读取失败，为保护记录已停止操作。"));
      recycleToggle.textContent = "回收站（读取异常）";
      recyclePanel.hidden = !recycleOpen;
      return;
    }
    const visibleItems = items
      .filter((item) => item.lottery === lottery)
      .sort((a, b) => String(b.deletedAt || "").localeCompare(String(a.deletedAt || "")));
    recycleToggle.textContent = "回收站（" + visibleItems.length + "）";
    recycleToggle.setAttribute("aria-expanded", recycleOpen ? "true" : "false");
    recyclePanel.hidden = !recycleOpen;

    if (!visibleItems.length) {
      recycleList.append(element("p", "meta", "回收站为空。删除的号码会在这里保留，恢复前不会参与自动核奖。"));
      return;
    }

    visibleItems.forEach((item) => {
      const card = element("article", "purchase-record purchase-recycle-item");
      const head = element("div", "purchase-record-head");
      const title = element("div", "purchase-record-title");
      title.append(element("strong", "", (lottery === "ssq" ? "双色球" : "大乐透") + " · 第 " + (item.issue || "未填写") + " 期"));
      title.append(element("span", "meta", "删除时间：" + (item.deletedAt ? new Date(item.deletedAt).toLocaleString() : "未知")));
      head.append(title);
      card.append(head);

      const line = element("div", "purchase-record-line");
      line.append(element("div", "purchase-record-meta", item.line?.number || "号码信息缺失"));
      const detail = (Number(item.line?.multiplier) || 1) + " 倍 · " + money(item.line?.amount) +
        (item.line?.additional ? " · 追加投注" : "");
      line.append(element("span", "purchase-record-meta", detail));
      if (item.line?.checkResult) {
        const result = item.line.checkResult;
        const resultText = result.status !== "checked"
          ? result.message || "待核对"
          : result.level
            ? (result.prizeLabel || "已中奖") + " · " +
              (result.prizeAmount === null ? "奖金待官方确认" : money(result.prizeAmount))
            : "未中奖";
        line.append(element("span", "purchase-record-meta purchase-record-result", "原核奖结果：" + resultText));
      }
      card.append(line);

      const source = item.recordSnapshot?.sourceHistory;
      const foot = element("div", "purchase-record-foot");
      foot.append(element("span", "", "原购买日期：" + (item.recordSnapshot?.date || "未填写")));
      foot.append(element("span", "", "原记录来源：" + (item.recordSnapshot?.source || "手动录入")));
      if (source?.batchId) foot.append(element("span", "", "选号批次：" + source.batchId));
      if (source?.savedAt) foot.append(element("span", "", "选号保存时间：" + new Date(source.savedAt).toLocaleString()));
      if (source?.method) foot.append(element("span", "", "选号方式：" + source.method));
      card.append(foot);

      const actions = element("div", "purchase-record-actions");
      const restoreButton = element("button", "btn ghost", "恢复号码");
      restoreButton.type = "button";
      restoreButton.addEventListener("click", () => {
        const result = restorePurchaseRecycleItem(localStorage, item.id);
        checkNotice.textContent = result.message || (result.ok ? "号码已恢复到原购买记录。" : "恢复失败，回收站记录仍保留。");
        render();
      });
      const permanentButton = element("button", "btn ghost", "永久删除");
      permanentButton.type = "button";
      permanentButton.addEventListener("click", async () => {
        const confirmed = await window.showAppConfirm({
          title: "永久删除",
          message: "确定永久删除这条回收站号码吗？永久删除后无法通过回收站恢复。",
          confirmText: "永久删除",
        });
        if (!confirmed) return;
        const result = permanentlyDeletePurchaseRecycleItem(localStorage, item.id);
        checkNotice.textContent = result.ok ? "已永久删除这条回收站记录。" : result.message;
        render();
      });
      actions.append(restoreButton, permanentButton);
      card.append(actions);
      recycleList.append(card);
    });
  }

  function render() {
    renderRecycleBin();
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
      card.dataset.recordId = String(record.id || "");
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
      const deleteButtons = [];
      lines.forEach((line, index) => {
        const lineNode = element("div", "purchase-record-line");
        lineNode.append(element("span", "purchase-record-index", String(index + 1).padStart(2, "0")));
        const numberDisplay = element("span", "purchase-record-number");
        const parsedTicket = parseTicketCandidates(lottery, line.number || "");
        if (parsedTicket.status === "ok") {
          const ticket = parsedTicket.candidates[0];
          ticket.front.forEach((number) => {
            numberDisplay.append(element("span", "purchase-ball purchase-ball-red", String(number).padStart(2, "0")));
          });
          numberDisplay.append(element("span", "purchase-ball-separator", "+"));
          ticket.back.forEach((number) => {
            numberDisplay.append(element("span", "purchase-ball purchase-ball-blue", String(number).padStart(2, "0")));
          });
          numberDisplay.setAttribute("aria-label", line.number);
        } else {
          numberDisplay.textContent = line.number || "号码未填写";
        }
        lineNode.append(numberDisplay);
        const lineTools = element("div", "purchase-record-line-tools");
        let lineInfo = record.scanOnly ? "实体票拍照核奖" : (Number(line.multiplier) || 1) + "倍 · " + money(line.amount) + (line.additional ? " · 追加投注" : "");
        if (line.checkResult) {
          const resultText = line.checkResult.status !== "checked"
            ? line.checkResult.message || "待核对"
            : line.checkResult.level
              ? `${line.checkResult.prizeLabel} · ${line.checkResult.prizeAmount === null ? "奖金待官方确认" : `${line.checkResult.prizeStatus === "官方奖金已确认" ? "官方奖金" : "奖金"} ${money(line.checkResult.prizeAmount)}`}`
              : "未中奖";
          lineInfo += " · " + resultText;
        }
        lineTools.append(element("span", "purchase-record-meta purchase-record-result", lineInfo));
        const deleteButton = element("button", "btn ghost purchase-delete-ticket", "删除此注");
        deleteButton.type = "button";
        deleteButton.setAttribute("aria-label", `删除第 ${index + 1} 注`);
        deleteButton.addEventListener("click", async () => {
          const confirmed = await window.showAppConfirm({
            title: "删除此注",
            message: "确定将购买中心第 " + (index + 1) + " 注移入回收站吗？号码、金额和核奖结果会保留，可随时恢复。",
            confirmText: "移入回收站",
          });
          if (!confirmed) return;
          const result = movePurchaseLineToRecycleBin(localStorage, {
            lottery,
            recordId: record.id,
            lineIndex: index,
          });
          checkNotice.textContent = result.ok
            ? "已移入回收站，可在回收站恢复。"
            : result.message || "删除失败，原购买记录已保留。";
          render();
        });
        deleteButtons.push(deleteButton);
        lineNode.append(lineTools);
        card.append(lineNode);
      });

      const foot = element("div", "purchase-record-foot");
      foot.append(element("span", "", record.scanOnly ? "扫描日期：" + (record.date || "未填写") : "购买日期：" + (record.date || "未填写")));
      foot.append(element("span", "", "来源：" + (record.source || "手动录入")));
      if (record.sourceHistory) {
        foot.append(element("span", "", "关联选号批次：" + String(record.sourceHistory.batchId || "—")));
        if (record.sourceHistory.savedAt) {
          foot.append(element("span", "", "选号保存时间：" + new Date(record.sourceHistory.savedAt).toLocaleString()));
        }
        if (record.sourceHistory.method) {
          foot.append(element("span", "", "选号方式：" + String(record.sourceHistory.method)));
        }
      }
      if (record.drawSource) foot.append(element("span", "", "核奖数据：" + record.drawSource));
      if (record.drawOfficialUrl) {
        const verifyLink = element("a", "purchase-source-link", "官方核验入口");
        verifyLink.href = record.drawOfficialUrl;
        verifyLink.target = "_blank";
        verifyLink.rel = "noopener noreferrer";
        foot.append(verifyLink);
      }
      if (record.checkedAt) foot.append(element("span", "", "核奖时间：" + new Date(record.checkedAt).toLocaleString()));
      if (!record.scanOnly) foot.append(element("strong", "", money(lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0))));
      card.append(foot);

      const actions = element("div", "purchase-record-actions");
      const checkButton = element("button", "btn ghost", record.status === "已核奖" ? "重新核奖" : "自动核奖");
      checkButton.type = "button";
      checkButton.addEventListener("click", async () => {
        checkButton.disabled = true;
        checkButton.textContent = "正在查询开奖数据…";
        await checkRecord(record.id);
        render();
      });
      actions.append(checkButton, ...deleteButtons);
      if (Array.isArray(record.revisions) && record.revisions.length) {
        const revisionDetails = element("details", "purchase-revisions");
        const summary = element("summary", "", `核奖修订记录（${record.revisions.length}）`);
        revisionDetails.append(summary);
        record.revisions.forEach((revision) => {
          const oldSummary = (revision.previousResults || [])
            .map((result) => result
              ? `${result.prizeLabel || "已核对"}（${result.prizeAmount === null ? "金额待确认" : money(result.prizeAmount)}）`
              : "此前未核奖")
            .join("；");
          revisionDetails.append(element("p", "meta", `${new Date(revision.checkedAt).toLocaleString()} · ${revision.reason} · 原结果：${oldSummary || "无"}`));
        });
        actions.append(revisionDetails);
      }
      card.append(actions);
      recordList.append(card);
    });
  }

  recycleToggle.addEventListener("click", () => {
    recycleOpen = !recycleOpen;
    renderRecycleBin();
  });

  root.querySelector("#purchaseAddButton").addEventListener("click", () => showForm("手动录入"));
  root.querySelector("#purchaseEntityButton").addEventListener("click", () => showForm("实体彩票"));
  const scanButton = root.querySelector("#purchaseScanButton");
  const scanFile = root.querySelector("#purchaseScanFile");
  const scanStatus = root.querySelector("#purchaseScanStatus");
  const scanOcrText = root.querySelector("#purchaseScanOcrText");
  scanButton?.addEventListener("click", () => {
    if (!window.Capacitor?.Plugins?.TicketScanner) {
      scanStatus.textContent = "当前环境未提供本地 OCR 扫描能力，请在正式 Android App 中使用扫描功能。";
      return;
    }
    scanFile?.click();
  });
  scanFile?.addEventListener("change", async () => {
    const file = scanFile.files?.[0];
    if (!file) return;
    scanStatus.textContent = "正在识别双色球实体票，请稍候……";
    scanButton.disabled = true;
    try {
      if (lottery !== "ssq") {
        const legacyDataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("读取照片失败"));
          reader.readAsDataURL(file);
        });
        const legacyImage = String(legacyDataUrl).split(",")[1] || "";
        const legacyResult = await window.Capacitor.Plugins.TicketScanner.recognize({ image: legacyImage });
        const legacyText = String(legacyResult?.text || "").trim();
        if (!legacyText) throw new Error("没有识别到清晰文字，请重新拍摄。");
        scanOcrText.hidden = false;
        scanOcrText.replaceChildren(element("strong", "", "扫描识别原文（请核对）"), element("pre", "", legacyText));
        showForm("实体彩票扫描");
        const legacyIssue = legacyText.match(/(?:第\s*)?(\d{5})(?:\s*期)?/)?.[1] || "";
        const legacyIssueInput = root.querySelector("#purchaseIssue");
        if (legacyIssue && legacyIssueInput) legacyIssueInput.value = legacyIssue;
        const legacyRows = legacyText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        let legacyCandidate = null;
        for (let index = 0; index < legacyRows.length && !legacyCandidate; index += 1) {
          const direct = parseTicketCandidates(lottery, legacyRows[index]);
          if (direct.status === "ok" && direct.candidates.length === 1) legacyCandidate = direct.candidates[0];
          if (!legacyCandidate && legacyRows[index + 1]) {
            const paired = parseTicketCandidates(lottery, legacyRows[index] + " + " + legacyRows[index + 1]);
            if (paired.status === "ok" && paired.candidates.length === 1) legacyCandidate = paired.candidates[0];
          }
        }
        const legacyNumberInput = lineList.querySelector("[data-number]");
        if (legacyCandidate && legacyNumberInput) legacyNumberInput.value = legacyCandidate.value;
        scanStatus.textContent = "大乐透暂时保留原有识别与手动确认流程；本次自动录入优化先覆盖双色球。";
        return;
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("读取照片失败"));
        reader.readAsDataURL(file);
      });
      const image = String(dataUrl).split(",")[1] || "";
      const decoded = await createImageBitmap(file);
      const maxSide = 2400;
      const scale = Math.min(1, maxSide / Math.max(decoded.width, decoded.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(decoded.width * scale));
      canvas.height = Math.max(1, Math.round(decoded.height * scale));
      canvas.getContext("2d").drawImage(decoded, 0, 0, canvas.width, canvas.height);
      decoded.close?.();
      const compressed = canvas.toDataURL("image/jpeg", 0.92).split(",")[1] || image;
      const result = await window.Capacitor.Plugins.TicketScanner.recognize({ image: compressed });
      const recognized = String(result?.text || "").trim();
      if (!recognized) throw new Error("没有识别到清晰文字，请调整光线和拍摄角度后重试。");
      scanOcrText.hidden = false;
      scanOcrText.replaceChildren(
        element("strong", "", "双色球票面识别原文"),
        element("pre", "", recognized)
      );
      const parsed = parseSsqPrintedTicket(recognized);
      if (!parsed.ok) {
        scanStatus.textContent = parsed.message + " 未创建购买记录。";
        return;
      }
      const records = readRecords();
      if (!Array.isArray(records)) {
        throw new Error("本机购买记录读取失败，已停止保存以保护原数据。");
      }
      const recordId = "purchase-scan-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
      const scanRecord = {
        id: recordId,
        lottery: "ssq",
        issue: parsed.fields.issue,
        date: localDateValue(),
        source: "实体票拍照核奖",
        scanOnly: true,
        status: "待核奖",
        lines: [{ number: parsed.fields.number, multiplier: 1, amount: 0, additional: false }],
        createdAt: new Date().toISOString(),
      };
      records.push(scanRecord);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
      } catch (_) {
        throw new Error("扫描核奖记录保存失败，请检查本机存储空间。");
      }
      // The OCR source text is only a temporary review aid. Once the parsed
      // ticket has been safely transferred into Purchase Center, close it.
      scanOcrText.hidden = true;
      scanOcrText.replaceChildren();
      scanStatus.textContent = "已识别号码和期号，正在查询双来源开奖数据……";
      activeFilter = "全部记录";
      root.querySelectorAll("[data-purchase-filter]").forEach((button) => {
        const active = button.dataset.purchaseFilter === activeFilter;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      render();
      await checkRecord(recordId);
      render();
      const saved = readRecords()?.find((item) => item.id === recordId);
      const checkResult = saved?.lines?.[0]?.checkResult;
      if (checkResult?.status === "checked") {
        scanStatus.textContent = checkResult.level > 0
          ? "核奖完成：发现中奖结果，详情已保存到购买记录。"
          : "核奖完成：本注未中奖，结果已保存到购买记录。";
      } else {
        scanStatus.textContent = "号码已保存到购买记录，但本次暂未取得可靠开奖数据；可稍后重新核奖。";
      }
    } catch (error) {
      scanStatus.textContent = "扫描识别失败：" + (error?.message || "请重试或改用手动录入。");
    } finally {
      scanButton.disabled = false;
      scanFile.value = "";
    }
  });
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

  window.addEventListener("lottery-assistant:purchase-records-updated", (event) => {
    if (event.detail?.lottery !== lottery) return;
    activeFilter = "全部记录";
    root.querySelectorAll("[data-purchase-filter]").forEach((button) => {
      const active = button.dataset.purchaseFilter === activeFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    render();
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
      const parsed = parseTicketCandidates(lottery, number);
      if (parsed.status !== "ok") {
        notice.textContent = parsed.status === "ambiguous"
          ? "这注号码存在多种有效拆分，请先点击“智能识别”并确认正确候选。"
          : "号码数量、范围或重复号码不符合规则，请先使用“智能识别”检查。";
        return;
      }
      lines.push({
        number: parsed.candidates[0].value,
        multiplier,
        amount,
        additional: row.querySelector("[data-additional]")?.checked === true,
      });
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

  window.addEventListener("lottery-assistant:open-purchase-entry", (event) => {
    const detail = event.detail || {};
    if (detail.lottery !== lottery) return;
    showForm("实体彩票");
    lineList.replaceChildren();
    addEntryLine();
    const numberInput = lineList.querySelector("[data-number]");
    if (numberInput) numberInput.value = String(detail.number || "");
    notice.textContent = "";
    checkNotice.textContent = "";
  });

  renderTopCheckBanner();
  addEntryLine();
  render();

  // On app/page open, fetch each pending issue once and reuse the verified draw
  // for every purchase record attached to that issue. Failed issues retain all
  // previous results while other issues continue to be checked.
  void (async () => {
    const pending = readRecords();
    if (!Array.isArray(pending)) return;
    const result = await checkPendingPurchaseRecords(
      pending,
      lottery,
      (_requestedLottery, issue) => getVerifiedDrawForIssue(issue),
      checkRecord,
      ({ issue, error }) => {
        checkNotice.textContent = `第 ${issue} 期自动核奖暂时无法完成：${error?.message || "网络或接口异常"}。原核奖结果已保留。`;
      },
    );
    if (result.recordsChecked || result.failedIssues) render();
  })();
}

export { setupPurchaseCenter };
