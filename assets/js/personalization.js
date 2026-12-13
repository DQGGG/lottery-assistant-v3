const STORAGE_KEY = "lottery-assistant-personalization-v1";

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
  const labels = new Map(tabs.map((tab) => [tab.dataset.tab,
    tab.textContent.trim().replace(/\s+/g, " ") || tab.dataset.tab]));
  const ids = tabs.map((tab) => tab.dataset.tab);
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
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.querySelector("[data-reset]").onclick = () => {
    draft = { hiddenTabs: [], order: [] };
    orderedIds.splice(0, orderedIds.length, ...ids);
    draw();
  };
  dialog.querySelector("[data-save]").onclick = () => {
    const value = { hiddenTabs: draft.hiddenTabs, order: orderedIds };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      applyPreferences(value);
      dialog.close();
    } catch (_) {
      const intro = dialog.querySelector(".personalization-intro");
      intro.textContent = "保存失败：设备本地存储不可用。现有设置未更改。";
    }
  };
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}
