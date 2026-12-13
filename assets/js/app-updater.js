(() => {
  "use strict";

  const RELEASE_API = "https://api.github.com/repos/DQGGG/lottery-assistant-v3/releases/latest";
  const RELEASE_PAGE = "https://github.com/DQGGG/lottery-assistant-v3/releases";
  const button = document.getElementById("btnCheckUpdate");
  if (!button) return;

  let dialog;
  let busy = false;
  let pollTimer = null;
  let pendingRelease = null;

  function getPlugin() {
    return window.Capacitor?.Plugins?.AppUpdater || null;
  }

  function parseVersion(value) {
    const match = String(value || "").match(/^v?(\d+)\.(\d+)\.(\d+)/i);
    return match ? match.slice(1).map(Number) : null;
  }

  function compareVersions(a, b) {
    const left = parseVersion(a);
    const right = parseVersion(b);
    if (!left || !right) throw new Error("版本号格式无法识别");
    for (let i = 0; i < 3; i += 1) {
      if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
    }
    return 0;
  }

  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.className = "app-update-dialog";
    dialog.innerHTML = `
      <div class="app-update-panel">
        <div class="app-update-heading">
          <div>
            <div class="app-update-kicker">LOTTERY ASSISTANT</div>
            <h2>检查更新</h2>
          </div>
          <button type="button" class="app-update-close" aria-label="关闭">×</button>
        </div>
        <div class="app-update-status" aria-live="polite"></div>
        <div class="app-update-versions"></div>
        <section class="app-update-notes-section"><h3 class="app-update-notes-title">本次版本更新内容</h3><div class="app-update-notes" aria-live="polite"></div></section>
        <div class="app-update-progress" hidden><div class="app-update-progress-fill"></div></div>
        <div class="app-update-actions">
          <button type="button" class="app-update-secondary">关闭</button>
          <button type="button" class="app-update-primary" hidden></button>
        </div>
      </div>`;
    document.body.appendChild(dialog);
    const close = () => dialog.close();
    dialog.querySelector(".app-update-close").addEventListener("click", close);
    dialog.querySelector(".app-update-secondary").addEventListener("click", close);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });
    return dialog;
  }

  function showDialog() {
    const el = ensureDialog();
    if (!el.open) el.showModal();
    return el;
  }

  function setStatus(message) {
    showDialog().querySelector(".app-update-status").textContent = message;
  }

  function setPrimary(label, handler) {
    const action = showDialog().querySelector(".app-update-primary");
    action.textContent = label;
    action.hidden = false;
    action.onclick = handler;
  }

  function clearPrimary() {
    const action = showDialog().querySelector(".app-update-primary");
    action.hidden = true;
    action.onclick = null;
  }

  function setProgress(percent) {
    const wrap = showDialog().querySelector(".app-update-progress");
    const fill = wrap.querySelector(".app-update-progress-fill");
    wrap.hidden = false;
    fill.style.width = Math.max(0, Math.min(100, percent || 0)) + "%";
  }

  function clearProgress() {
    showDialog().querySelector(".app-update-progress").hidden = true;
  }

  function showVersions(current, latest) {
    const target = showDialog().querySelector(".app-update-versions");
    target.replaceChildren();
    for (const [label, value] of [["当前版本", current], ["最新版本", latest]]) {
      const row = document.createElement("div");
      row.className = "app-update-version-row";
      const name = document.createElement("span");
      name.textContent = label;
      const version = document.createElement("strong");
      version.textContent = value;
      row.append(name, version);
      target.appendChild(row);
    }
  }

  function showNotes(notes) {
    const target = showDialog().querySelector(".app-update-notes");
    const normalized = String(notes || "").trim();
    target.textContent = normalized
      ? normalized.slice(0, 2400).replace(/^#{1,6}\\s+/gm, "").replace(/^[-*]\\s+/gm, "• ").replace(/\\r/g, "")
      : "本次发布暂未提供详细更新说明。可打开正式版发布页查看完整内容。";
  }

  async function fetchLatestRelease() {
    const response = await fetch(RELEASE_API, {
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" }
    });
    if (!response.ok) throw new Error(response.status === 404 ? "暂时没有可用的正式版发布记录" : "获取正式版信息失败（HTTP " + response.status + "）");
    const release = await response.json();
    if (release.draft || release.prerelease) throw new Error("最新发布不是正式稳定版");
    const version = String(release.tag_name || "").replace(/^v/, "");
    if (!parseVersion(version)) throw new Error("正式版版本号格式无效");
    const expectedName = "lottery-assistant-" + version + ".apk";
    const asset = (release.assets || []).find((item) => item.name === expectedName && item.browser_download_url);
    return { version, notes: release.body || "", asset, page: release.html_url || RELEASE_PAGE };
  }

  async function checkForUpdate() {
    const plugin = getPlugin();
    if (!plugin) {
      setStatus("当前环境不支持应用内安装。请在彩票助手原生 Android App 中使用此功能。");
      setPrimary("打开正式版下载页", () => window.open(RELEASE_PAGE, "_blank", "noopener"));
      return;
    }

    setStatus("正在读取当前版本并查询正式版…");
    clearPrimary();
    clearProgress();
    const [app, release] = await Promise.all([plugin.getAppInfo(), fetchLatestRelease()]);
    const current = app.versionName || "未知";
    showVersions(current, release.version);
    pendingRelease = release;

    if (compareVersions(release.version, current) <= 0) {
      setStatus("当前已是最新版本，无需更新。");
      showNotes("你安装的版本已经是正式版最新版本。");
      return;
    }

    if (!release.asset) {
      setStatus("发现新版本，但发布页暂未找到对应 APK 文件。");
      showNotes(release.notes);
      setPrimary("查看正式版发布页", () => window.open(release.page, "_blank", "noopener"));
      return;
    }

    setStatus("发现新版本，可以下载并安装。");
    showNotes(release.notes);
    setPrimary("下载并安装", startDownload);
  }

  async function handlePrimaryAction() {
    if (pendingRelease?.requiresPermission) {
      const result = await getPlugin().installDownloaded();
      if (result.requiresPermission) {
        setStatus("请先在系统设置中允许“安装未知应用”，返回本页面后再次点击“继续安装”。");
        setPrimary("继续安装", handlePrimaryAction);
      } else {
        setStatus("已打开 Android 安装程序，请按系统提示完成升级。");
        clearPrimary();
      }
    }
  }

  async function startDownload() {
    if (!pendingRelease || !pendingRelease.asset) return;
    const plugin = getPlugin();
    clearPrimary();
    setStatus("正在准备下载 " + pendingRelease.version + "…");
    try {
      const existing = await plugin.getDownloadStatus();
      if (existing.version === pendingRelease.version && existing.status === "successful") {
        await finishInstall(plugin);
        return;
      }
      if (!(existing.version === pendingRelease.version && ["pending", "running", "paused"].includes(existing.status))) {
        await plugin.downloadUpdate({
          url: pendingRelease.asset.browser_download_url,
          filename: pendingRelease.asset.name,
          version: pendingRelease.version
        });
      }
      await pollDownload(plugin, pendingRelease.version);
    } catch (error) {
      setStatus("更新失败：" + (error?.message || error));
      setPrimary("重试下载", startDownload);
    }
  }

  async function pollDownload(plugin, version) {
    if (pollTimer) clearInterval(pollTimer);
    let finished = false;
    const poll = async () => {
      try {
        const state = await plugin.getDownloadStatus();
        if (state.version !== version) return;
        if (state.status === "none") throw new Error("找不到更新下载任务，请重新下载");
        if (state.status === "successful") {
          finished = true;
          clearInterval(pollTimer);
          pollTimer = null;
          await finishInstall(plugin);
        } else if (state.status === "failed") {
          clearInterval(pollTimer);
          pollTimer = null;
          throw new Error("APK 下载失败，原因代码：" + state.reason);
        } else {
          const percent = state.progress || 0;
          setProgress(percent);
          setStatus("正在下载正式版 " + version + "… " + percent + "%");
        }
      } catch (error) {
        clearInterval(pollTimer);
        pollTimer = null;
        setStatus("下载中断：" + (error?.message || error));
        setPrimary("重新下载", startDownload);
      }
    };
    await poll();
    if (!finished && pollTimer === null) pollTimer = setInterval(poll, 900);
  }

  async function finishInstall(plugin) {
    clearProgress();
    setStatus("下载完成，正在准备 Android 安装程序…");
    const result = await plugin.installDownloaded();
    if (result.requiresPermission) {
      pendingRelease.requiresPermission = true;
      setStatus("Android 要求先授权“安装未知应用”。请在系统设置中允许本应用安装 APK，返回后点击“继续安装”。");
      setPrimary("继续安装", handlePrimaryAction);
    } else {
      setStatus("已打开系统安装界面，请确认安装以完成升级。");
      clearPrimary();
    }
  }

  button.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    button.disabled = true;
    button.textContent = "检查中…";
    try {
      await checkForUpdate();
    } catch (error) {
      setStatus("检查更新失败：" + (error?.message || error));
      setPrimary("重试检查", checkForUpdate);
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = "检查更新";
    }
  });
})();
