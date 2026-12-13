const STORAGE_PREFIX = "lottery-assistant-overview-layout-v1";

function getCards() {
  const grid = document.querySelector('[data-panel="overview"] > .panel-grid');
  if (!grid) return [];
  return [...grid.children].filter((node) => node.classList.contains("card")).map((card, index) => {
    const label = card.querySelector(".card-title")?.textContent?.replace(/\s+/g, " ").trim() || ("概览卡片 " + (index + 1));
    const id = "card-" + label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
    card.dataset.overviewCard = id;
    return { id, card, label };
  });
}

function readLayout(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "{}");
    return { hidden: Array.isArray(value.hidden) ? value.hidden : [], order: Array.isArray(value.order) ? value.order : [] };
  } catch (_) {
    return { hidden: [], order: [] };
  }
}

export function setupOverviewLayout() {
  const header = document.querySelector('[data-panel="overview"] .panel-header');
  if (!header || header.querySelector("[data-overview-layout-trigger]")) return;
  const lottery = document.body.dataset.lottery === "dlt" ? "dlt" : "ssq";
  const key = STORAGE_PREFIX + "-" + lottery;
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "btn ghost overview-layout-trigger";
  trigger.textContent = "卡片布局";
  trigger.dataset.overviewLayoutTrigger = "true";
  trigger.setAttribute("aria-label", "设置概览卡片显示和顺序");
  header.append(trigger);

  function applyLayout() {
    const cards = getCards();
    const saved = readLayout(key);
    const byId = new Map(cards.map((item) => [item.id, item]));
    const ordered = [...saved.order.map((id) => byId.get(id)).filter(Boolean), ...cards.filter((item) => !saved.order.includes(item.id))];
    ordered.forEach(({ id, card }) => {
      card.hidden = saved.hidden.includes(id);
      card.classList.toggle("is-overview-card-hidden", card.hidden);
      card.parentElement.append(card);
    });
  }

  trigger.addEventListener("click", () => {
    const cards = getCards();
    let dialog = document.getElementById("overviewLayoutDialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "overviewLayoutDialog";
      dialog.className = "app-update-dialog overview-layout-dialog";
      dialog.innerHTML = '<div class="app-update-panel"><div class="app-update-heading"><div><div class="app-update-kicker">OVERVIEW LAYOUT</div><h2>概览卡片布局</h2></div><button class="app-update-close" type="button" data-close aria-label="关闭">×</button></div><p class="fine muted">可隐藏不需要的卡片，也可以调整显示顺序。只影响当前彩种和本机显示，不会停止统计或删除数据。</p><div class="overview-layout-list" data-list></div><div class="app-update-actions"><button class="app-update-secondary" type="button" data-reset>恢复默认</button><button class="app-update-secondary" type="button" data-close>取消</button><button class="app-update-primary" type="button" data-save>保存设置</button></div></div>';
      document.body.append(dialog);
    }
    const initial = readLayout(key);
    const byId = new Map(cards.map((item) => [item.id, item]));
    let order = [...initial.order.filter((id) => byId.has(id)), ...cards.map((item) => item.id).filter((id) => !initial.order.includes(id))];
    let hidden = [...initial.hidden];
    const list = dialog.querySelector("[data-list]");
    const draw = () => {
      list.replaceChildren();
      order.forEach((id, index) => {
        const item = byId.get(id);
        if (!item) return;
        const row = document.createElement("div");
        row.className = "overview-layout-item";
        const label = document.createElement("label");
        label.className = "personalization-toggle";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = !hidden.includes(id);
        checkbox.addEventListener("change", () => {
          hidden = checkbox.checked ? hidden.filter((value) => value !== id) : [...hidden, id];
        });
        const name = document.createElement("span");
        name.textContent = item.label;
        label.append(checkbox, name);
        const controls = document.createElement("div");
        controls.className = "personalization-move";
        [[-1, "↑", "上移"], [1, "↓", "下移"]].forEach(([direction, symbol, caption]) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "btn ghost";
          button.textContent = symbol;
          button.disabled = index + direction < 0 || index + direction >= order.length;
          button.setAttribute("aria-label", caption + name.textContent);
          button.addEventListener("click", () => {
            const target = index + direction;
            [order[index], order[target]] = [order[target], order[index]];
            draw();
          });
          controls.append(button);
        });
        row.append(label, controls);
        list.append(row);
      });
    };
    const close = () => { if (dialog.open) dialog.close(); else dialog.removeAttribute("open"); };
    dialog.querySelectorAll("[data-close]").forEach((button) => { button.onclick = close; });
    dialog.querySelector("[data-reset]").onclick = () => {
      hidden = [];
      order = cards.map((item) => item.id);
      draw();
    };
    dialog.querySelector("[data-save]").onclick = () => {
      localStorage.setItem(key, JSON.stringify({ hidden, order }));
      applyLayout();
      close();
    };
    draw();
    if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
  });
  applyLayout();
}
