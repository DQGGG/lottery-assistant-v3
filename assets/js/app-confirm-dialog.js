const DIALOG_ID = "appConfirmDialog";

export function showAppConfirm({ title = "请确认操作", message = "", confirmLabel = "确认", cancelLabel = "取消", danger = true } = {}) {
  return new Promise((resolve) => {
    let dialog = document.getElementById(DIALOG_ID);
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = DIALOG_ID;
      dialog.className = "app-update-dialog app-confirm-dialog";
      dialog.innerHTML = '<div class="app-update-panel"><div class="app-update-heading"><div><div class="app-update-kicker">PLEASE CONFIRM</div><h2 data-title></h2></div><button class="app-update-close" type="button" data-cancel aria-label="关闭">×</button></div><p class="app-confirm-message" data-message></p><div class="app-update-actions"><button type="button" class="app-update-secondary" data-cancel></button><button type="button" class="app-update-primary" data-confirm></button></div></div>';
      document.body.append(dialog);
    }
    dialog.querySelector("[data-title]").textContent = title;
    dialog.querySelector("[data-message]").textContent = message;
    dialog.querySelector(".app-update-secondary").textContent = cancelLabel;
    const confirmButton = dialog.querySelector("[data-confirm]");
    confirmButton.textContent = confirmLabel;
    confirmButton.classList.toggle("is-danger", danger);
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      dialog.querySelectorAll("[data-cancel]").forEach((button) => button.removeEventListener("click", onCancel));
      confirmButton.removeEventListener("click", onConfirm);
      dialog.removeEventListener("close", onClose);
      if (dialog.open) dialog.close(); else dialog.removeAttribute("open");
      resolve(value);
    };
    const onCancel = () => finish(false);
    const onConfirm = () => finish(true);
    const onClose = () => finish(false);
    dialog.querySelectorAll("[data-cancel]").forEach((button) => button.addEventListener("click", onCancel));
    confirmButton.addEventListener("click", onConfirm);
    dialog.addEventListener("close", onClose);
    if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
  });
}
