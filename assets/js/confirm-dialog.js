(() => {
  "use strict";
  window.showAppConfirm = function ({ title = "请确认", message = "确定继续吗？", confirmText = "确认", cancelText = "取消" } = {}) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "app-update-dialog app-confirm-dialog";
      dialog.innerHTML = `
        <div class="app-update-panel">
          <div class="app-update-heading">
            <div><div class="app-update-kicker">LOTTERY ASSISTANT</div><h2></h2></div>
            <button type="button" class="app-update-close" aria-label="关闭">×</button>
          </div>
          <p class="app-confirm-message"></p>
          <div class="app-update-actions">
            <button type="button" class="app-confirm-cancel"></button>
            <button type="button" class="app-update-primary app-confirm-accept"></button>
          </div>
        </div>`;
      dialog.querySelector("h2").textContent = title;
      dialog.querySelector(".app-confirm-message").textContent = message;
      dialog.querySelector(".app-confirm-cancel").textContent = cancelText;
      dialog.querySelector(".app-confirm-accept").textContent = confirmText;
      document.body.append(dialog);
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (dialog.open) dialog.close();
        dialog.remove();
        resolve(value);
      };
      dialog.querySelector(".app-confirm-close")?.addEventListener("click", () => finish(false));
      dialog.querySelector(".app-update-close").addEventListener("click", () => finish(false));
      dialog.querySelector(".app-confirm-cancel").addEventListener("click", () => finish(false));
      dialog.querySelector(".app-confirm-accept").addEventListener("click", () => finish(true));
      dialog.addEventListener("click", (event) => { if (event.target === dialog) finish(false); });
      dialog.addEventListener("cancel", () => finish(false));
      if (typeof dialog.showModal === "function") dialog.showModal();
      else { dialog.setAttribute("open", ""); }
    });
  };
  window.showAppAlert = function ({ title = "提示", message = "", confirmText = "我知道了" } = {}) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "app-update-dialog app-confirm-dialog";
      dialog.innerHTML = `
        <div class="app-update-panel">
          <div class="app-update-heading">
            <div><div class="app-update-kicker">LOTTERY ASSISTANT</div><h2></h2></div>
            <button type="button" class="app-update-close" aria-label="关闭">×</button>
          </div>
          <p class="app-confirm-message"></p>
          <div class="app-update-actions">
            <button type="button" class="app-update-primary app-confirm-accept"></button>
          </div>
        </div>`;
      dialog.querySelector("h2").textContent = title;
      dialog.querySelector(".app-confirm-message").textContent = message;
      dialog.querySelector(".app-confirm-accept").textContent = confirmText;
      document.body.append(dialog);
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (dialog.open) dialog.close();
        dialog.remove();
        resolve();
      };
      dialog.querySelector(".app-confirm-accept").addEventListener("click", finish);
      dialog.querySelector(".app-update-close").addEventListener("click", finish);
      dialog.addEventListener("click", (event) => { if (event.target === dialog) finish(); });
      dialog.addEventListener("cancel", finish);
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    });
  };
})();