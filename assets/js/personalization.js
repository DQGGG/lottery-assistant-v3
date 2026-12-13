const STORAGE_KEY = "lottery-assistant-personalization-v1";
const DEFAULT_TAB_ORDER = ["overview", "trend", "insight", "distribution", "lstm", "rational", "generator", "purchase-center", "backtest", "prize", "chase", "tools", "science", "data"];

function readPreferences() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return {
      hiddenTabs: Array.isArray(value.hiddenTabs) ? value.hiddenTabs : [],
      order: Array.isArray(value.order) ? value.order : [],
    };
  } catch (_) {
    return { hiddenTabs: [], order: [] };
  }
}

function getTabs() {
  return [...document.querySelectorAll(".tabs [data-tab]")];
}

function readHomeCardPreferences() {
  const lottery = document.body.dataset.lottery || "ssq";
  const key = `lottery-assistant-home-layout-v1-${lottery}`;
  try {
    const value = JSON.parse(localStorage.getItem(key) || "{}");
    return { hidden: Array.isArray(value.hidden) ? value.hidden : [], order: Array.isArray(value.order) ? value.order : [] };
  } catch (_) { return { hidden: [], order: [] }; }
}

function applyHomeCardPreferences(preferences) {
  const container = document.querySelector("#heroDashboardCards");
  if (!container) return;
  const cards = [...document.querySelectorAll("[data-home-card]")];
  const byId = new Map(cards.map(card => [card.dataset.homeCard, card]));
  const ordered = [
    ...preferences.order.map(id => byId.get(id)).filter(Boolean),
    ...cards.filter(card => !preferences.order.includes(card.dataset.homeCard)),
  ];
  ordered.forEach(card => {
    container.append(card);
    card.hidden = preferences.hidden.includes(card.dataset.homeCard);
  });
}

function readOverviewPreferences() {
  const lottery = document.body.dataset.lottery || "ssq";
  const key = `lottery-assistant-overview-layout-v1-${lottery}`;
  try {
    const value = JSON.parse(localStorage.getItem(key) || "{}");
    return { hidden: Array.isArray(value.hidden) ? value.hidden : [], order: Array.isArray(value.order) ? value.order : [] };
  } catch (_) { return { hidden: [], order: [] }; }
}

function applyOverviewPreferences(preferences) {
  const grid = document.querySelector("#panel-overview .panel-grid");
  if (!grid) return;
  const cards = [...grid.querySelectorAll(":scope > [data-overview-card]")];
  const byId = new Map(cards.map(card => [card.dataset.overviewCard, card]));
  const ordered = [
    ...preferences.order.map(id => byId.get(id)).filter(Boolean),
    ...cards.filter(card => !preferences.order.includes(card.dataset.overviewCard)),
  ];
  ordered.forEach(card => {
    grid.append(card);
    card.hidden = preferences.hidden.includes(card.dataset.overviewCard);
  });
}

function applyPreferences(preferences) {
  const tabs = getTabs();
  const nav = document.querySelector(".tabs");
  if (!nav || !tabs.length) return;
  const byId = new Map(tabs.map((tab) => [tab.dataset.tab, tab]));
  const ordered = [
    ...preferences.order.map((id) => byId.get(id)).filter(Boolean),
    ...tabs.filter((tab) => !preferences.order.includes(tab.dataset.tab)),
  ];
  ordered.forEach((tab) => nav.append(tab));

  for (const tab of ordered) {
    const id = tab.dataset.tab;
    const hidden = id !== "overview" && preferences.hiddenTabs.includes(id);
    tab.hidden = hidden;
    const panel = document.querySelector(`[data-panel="${id}"]`);
    if (panel) {
      panel.hidden = hidden;
      panel.classList.toggle("is-personalization-hidden", hidden);
    }
  }

  applyHomeCardPreferences(readHomeCardPreferences());
  applyOverviewPreferences(readOverviewPreferences());

  const active = document.querySelector(".tabs [data-tab].is-active");
  if (active?.hidden) {
    const fallback = document.querySelector('.tabs [data-tab="overview"]');
    fallback?.click();
  }
}

function buildDialog() {
  const dialog = document.createElement("dialog");
  dialog.className = "personalization-dialog";
  dialog.id = "personalizationDialog";
  dialog.innerHTML = `
    <div class="personalization-panel">
      <div class="app-update-heading">
        <div>
          <div class="app-update-kicker">APP PERSONALIZATION</div>
          <h2>个性化设置</h2>
        </div>
        <button class="app-update-close" type="button" data-close aria-label="关闭">×</button>
      </div>
      <p class="personalization-intro">调整功能导航的显示和排列顺序。设置只保存在这台设备上，不会修改开奖或购买记录。</p>
      <div class="personalization-section">
        <div class="personalization-section-title">功能入口与排列</div>
        <div class="personalization-list" data-list></div>
      </div>
      <div class="personalization-section">
        <div class="personalization-section-title">常驻画面卡片显示与排列</div>
        <p class="personalization-intro">按卡片左上角标题识别，可隐藏、调整顺序；设置按双色球和大乐透分别保存。</p>
        <div class="personalization-list" data-home-list></div>
      </div>
      <div class="personalization-section">
        <div class="personalization-section-title">概览卡片显示与排列</div>
        <p class="personalization-intro">可隐藏不常用卡片，也可拖动或使用箭头调整顺序。每个彩种单独保存。</p>
        <div class="personalization-list" data-overview-list></div>
      </div>
      <div class="personalization-actions">
        <button type="button" class="btn ghost" data-reset>恢复默认</button>
        <a class="btn ghost" href="https://github.com/DQGGG/lottery-assistant-v3" target="_blank" rel="noopener">GitHub 仓库</a>
        <button type="button" class="btn primary" data-save>保存设置</button>
      </div>
    </div>`;
  document.body.append(dialog);
  return dialog;
}

export function setupPersonalization() {
  const trigger = document.querySelector("#btnGithub");
  if (!trigger || trigger.dataset.personalizationReady === "true") return;
  trigger.dataset.personalizationReady = "true";
  trigger.addEventListener("click", () => {
    let dialog = document.querySelector("#personalizationDialog");
    if (!dialog) dialog = buildDialog();
    renderDialog(dialog, readPreferences());
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  });
  window.addEventListener("load", () => applyPreferences(readPreferences()), { once: true });
}

function renderDialog(dialog, initial) {
  const list = dialog.querySelector("[data-list]");
  let draft = {
    hiddenTabs: [...initial.hiddenTabs],
    order: [...initial.order],
  };
  const tabs = getTabs();
  const homeCards = [...document.querySelectorAll("[data-home-card]")];
  const homeList = dialog.querySelector("[data-home-list]");
  const homeInitial = readHomeCardPreferences();
  const homeIds = ["count", "range", "recent-issue", "countdown", "disclaimer", "latest-draw"].filter(id => homeCards.some(card => card.dataset.homeCard === id));
  const homeLabels = new Map(homeCards.map(card => {
    const title = card.querySelector(".label, .card-title")?.cloneNode(true);
    title?.querySelectorAll(".card-num").forEach(node => node.remove());
    return [card.dataset.homeCard, title?.textContent.replace(/\s+/g, " ").trim() || card.dataset.homeCard];
  }));
  const homeOrder = [...homeInitial.order.filter(id => homeIds.includes(id)), ...homeIds.filter(id => !homeInitial.order.includes(id))];
  let homeHidden = [...homeInitial.hidden];
  function drawHome() {
    homeList.replaceChildren();
    homeOrder.forEach((id, index) => {
      const row = document.createElement("div"); row.className = "personalization-item"; row.dataset.homeId = id;
      const label = document.createElement("label"); label.className = "personalization-toggle";
      const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = !homeHidden.includes(id);
      checkbox.addEventListener("change", () => { homeHidden = checkbox.checked ? homeHidden.filter(item => item !== id) : [...homeHidden, id]; });
      const name = document.createElement("span"); name.textContent = homeLabels.get(id) || id; label.append(checkbox, name);
      const controls = document.createElement("div"); controls.className = "personalization-move";
      for (const [direction, symbol, title] of [[-1, "↑", "上移"], [1, "↓", "下移"]]) {
        const button = document.createElement("button"); button.type = "button"; button.className = "btn ghost"; button.textContent = symbol; button.title = title;
        button.setAttribute("aria-label", title + (homeLabels.get(id) || id));
        button.disabled = (direction < 0 && index === 0) || (direction > 0 && index === homeOrder.length - 1);
        button.addEventListener("click", () => { const target = index + direction; [homeOrder[index], homeOrder[target]] = [homeOrder[target], homeOrder[index]]; drawHome(); });
        controls.append(button);
      }
      row.append(label, controls); homeList.append(row);
    });
  }
  drawHome();

  const overviewCards = [...document.querySelectorAll("#panel-overview .panel-grid > [data-overview-card]")];
  const labels = new Map(tabs.map((tab) => [tab.dataset.tab,
    tab.textContent.trim().replace(/\s+/g, " ") || tab.dataset.tab]));
  const ids = [...DEFAULT_TAB_ORDER.filter(id => tabs.some(tab => tab.dataset.tab === id)), ...tabs.map(tab => tab.dataset.tab).filter(id => !DEFAULT_TAB_ORDER.includes(id))];
  const orderedIds = [
    ...draft.order.filter((id) => ids.includes(id)),
    ...ids.filter((id) => !draft.order.includes(id)),
  ];

  function draw() {
    list.replaceChildren();
    orderedIds.forEach((id, index) => {
      const row = document.createElement("div");
      row.className = "personalization-item";
      const label = document.createElement("label");
      label.className = "personalization-toggle";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = id === "overview" || !draft.hiddenTabs.includes(id);
      checkbox.disabled = id === "overview";
      checkbox.addEventListener("change", () => {
        draft.hiddenTabs = checkbox.checked
          ? draft.hiddenTabs.filter((item) => item !== id)
          : [...draft.hiddenTabs, id];
      });
      const text = document.createElement("span");
      text.textContent = labels.get(id) || id;
      label.append(checkbox, text);
      const controls = document.createElement("div");
      controls.className = "personalization-move";
      for (const [direction, symbol, title] of [[-1, "↑", "上移"], [1, "↓", "下移"]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn ghost";
        button.textContent = symbol;
        button.title = title;
        button.setAttribute("aria-label", title + labels.get(id));
        button.disabled = (direction < 0 && index === 0) || (direction > 0 && index === orderedIds.length - 1);
        button.addEventListener("click", () => {
          const target = index + direction;
          [orderedIds[index], orderedIds[target]] = [orderedIds[target], orderedIds[index]];
          draw();
        });
        controls.append(button);
      }
      row.append(label, controls);
      list.append(row);
    });
  }

  draw();

  const overviewList = dialog.querySelector("[data-overview-list]");
  const overviewInitial = readOverviewPreferences();
  const overviewIds = ["all-primary", "all-secondary", "recent-window"].filter(id => overviewCards.some(card => card.dataset.overviewCard === id));
  const overviewLabels = new Map(overviewCards.map(card => [card.dataset.overviewCard, card.querySelector(".card-title")?.textContent.replace(/\s+/g, " ").trim() || card.dataset.overviewCard]));
  const overviewOrder = [
    ...overviewInitial.order.filter(id => overviewIds.includes(id)),
    ...overviewIds.filter(id => !overviewInitial.order.includes(id)),
  ];
  let overviewHidden = [...overviewInitial.hidden];
  let draggedOverviewId = null;

  function drawOverview() {
    overviewList.replaceChildren();
    overviewOrder.forEach((id, index) => {
      const row = document.createElement("div");
      row.className = "personalization-item";
      row.dataset.overviewId = id;
      row.draggable = true;
      row.addEventListener("dragstart", event => {
        draggedOverviewId = id;
        event.dataTransfer?.setData("text/plain", id);
      });
      row.addEventListener("dragover", event => event.preventDefault());
      row.addEventListener("drop", event => {
        event.preventDefault();
        const sourceId = draggedOverviewId || event.dataTransfer?.getData("text/plain");
        const source = overviewOrder.indexOf(sourceId);
        const target = overviewOrder.indexOf(id);
        if (source < 0 || target < 0 || source === target) return;
        const [moved] = overviewOrder.splice(source, 1);
        overviewOrder.splice(target, 0, moved);
        draggedOverviewId = null;
        drawOverview();
      });
      const label = document.createElement("label");
      label.className = "personalization-toggle";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = !overviewHidden.includes(id);
      checkbox.addEventListener("change", () => {
        overviewHidden = checkbox.checked
          ? overviewHidden.filter(item => item !== id)
          : [...overviewHidden, id];
      });
      const name = document.createElement("span");
      name.textContent = overviewLabels.get(id) || id;
      label.append(checkbox, name);
      const controls = document.createElement("div");
      controls.className = "personalization-move";
      for (const [direction, symbol, title] of [[-1, "↑", "上移"], [1, "↓", "下移"]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn ghost";
        button.textContent = symbol;
        button.title = title;
        button.setAttribute("aria-label", title + (overviewLabels.get(id) || id));
        button.disabled = (direction < 0 && index === 0) || (direction > 0 && index === overviewOrder.length - 1);
        button.addEventListener("click", () => {
          const target = index + direction;
          [overviewOrder[index], overviewOrder[target]] = [overviewOrder[target], overviewOrder[index]];
          drawOverview();
        });
        controls.append(button);
      }
      row.append(label, controls);
      overviewList.append(row);
    });
  }
  drawOverview();

  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.querySelector("[data-reset]").onclick = () => {
    draft = { hiddenTabs: [], order: [] };
    orderedIds.splice(0, orderedIds.length, ...ids);
    homeHidden = [];
    homeOrder.splice(0, homeOrder.length, ...homeIds);
    drawHome();
    overviewHidden = [];
    overviewOrder.splice(0, overviewOrder.length, ...overviewIds);
    draw();
    drawOverview();
  };
  dialog.querySelector("[data-save]").onclick = () => {
    const value = { hiddenTabs: draft.hiddenTabs, order: orderedIds };
    try {
      const lottery = document.body.dataset.lottery || "ssq";
      const homeKey = `lottery-assistant-home-layout-v1-${lottery}`;
      const overviewKey = `lottery-assistant-overview-layout-v1-${lottery}`;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      localStorage.setItem(homeKey, JSON.stringify({ hidden: homeHidden, order: homeOrder }));
      localStorage.setItem(overviewKey, JSON.stringify({ hidden: overviewHidden, order: overviewOrder }));
      applyPreferences(value);
      applyHomeCardPreferences({ hidden: homeHidden, order: homeOrder });
      dialog.close();
    } catch (_) {
      const intro = dialog.querySelector(".personalization-intro");
      intro.textContent = "保存失败：设备本地存储不可用。现有设置未更改。";
    }
  };
  dialog.onclick = (event) => {
    if (event.target === dialog) dialog.close();
  };
}
