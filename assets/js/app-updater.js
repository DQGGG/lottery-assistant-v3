(() => {
  "use strict";

  const RELEASE_MANIFEST = "https://raw.githubusercontent.com/DQGGG/lottery-assistant-v3/main/latest-release.json";
  const RELEASE_API = "https://api.github.com/repos/DQGGG/lottery-assistant-v3/releases/latest";
  const button = document.getElementById("btnCheckUpdate");
  if (!button) return;

  let dialog;
  let busy = false;
  let pollTimer = null;
  let pendingRelease = null;
  let buttonFeedbackTimer = null;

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
            <div class="app-update-kicker">彩票助手 · 版本更新</div>
            <h2>发现新版本</h2>
          </div>
          <button type="button" class="app-update-close" aria-label="关闭">×</button>
        </div>
        <div class="app-update-status" aria-live="polite"></div>
        <div class="app-update-versions"></div>
        <div class="app-update-notes"></div>
        <div class="app-update-progress" hidden><div class="app-update-progress-fill"></div></div>
        <div class="app-update-actions">
          <button type="button" class="app-update-secondary">稍后更新</button>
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
    ensureDialog().querySelector(".app-update-status").textContent = message;
  }

  function setPrimary(label, handler) {
    const action = ensureDialog().querySelector(".app-update-primary");
    action.textContent = label;
    action.hidden = false;
    action.onclick = handler;
  }

  function clearPrimary() {
    const action = ensureDialog().querySelector(".app-update-primary");
    action.hidden = true;
    action.onclick = null;
  }

  function setProgress(percent) {
    const wrap = ensureDialog().querySelector(".app-update-progress");
    const fill = wrap.querySelector(".app-update-progress-fill");
    wrap.hidden = false;
    fill.style.width = Math.max(0, Math.min(100, percent || 0)) + "%";
  }

  function clearProgress() {
    ensureDialog().querySelector(".app-update-progress").hidden = true;
  }

  function showVersions(current, latest) {
    const target = ensureDialog().querySelector(".app-update-versions");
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

  function formatReleaseNotes(version, body) {
    // 已发布版本使用经过核对的中文说明，避免把 GitHub 自动生成的英文提交信息展示给用户。
    const knownNotes = {
      "3.0.52": [
        "一、版本更新页面优化",
        "• 更新详情改为完整中文说明，列出本次版本的主要功能调整、优化项目和修复内容。",
        "• 检测到正式版新版本后，自动弹出更新详情窗口，无需再次点击查看。",
        "• 如果当前已经是最新版本，不弹出窗口，只在检查更新按钮上短暂显示检查结果。",
        "• 移除更新页面中的仓库网站及发布页跳转入口，保留应用内下载安装流程。",
        "",
        "二、稳定性与兼容性",
        "• 保留原有 APK 下载进度、安装权限提示、签名校验和系统安装流程。",
        "• 增加更新页面行为回归测试，并刷新应用缓存版本。",
        "",
        "三、此前版本功能",
        "• 同时包含购买中心批量自动核奖和 LSTM 预测记录结算可靠性优化。"
      ].join("\\n"),
      "3.0.51": [
        "一、购买中心自动核奖优化",
        "• 按彩种和期号批量处理待核奖记录，同一期只获取并复用一次已验证的开奖数据，减少重复请求。",
        "• 某一期数据源暂时不可用时，不会中断其他期号的核奖；失败记录保持原样，不会被误改。",
        "",
        "二、LSTM 预测记录与结算优化",
        "• 按真实开奖历史顺序匹配预测后的下一期，兼容跨年、期号变化及旧版本历史记录。",
        "• 增加开奖号码完整性校验，避免异常或不完整的开奖数据造成错误结算。",
        "• 本地记录保存失败时，不再虚报结算成功。",
        "",
        "三、稳定性验证",
        "• 使用双色球、大乐透完整历史数据进行期号衔接和结算验证，并补充自动化回归测试。",
        "• 未更改 LSTM 选号算法及原有号码生成方式。"
      ].join("\n")
    };
    if (knownNotes[version]) return knownNotes[version];

    const source = String(body || "").trim();
    const chineseLines = source
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*[-*+]\s*/, "• ").trim())
      .filter((line) => line && !/^#+\s*(what'?s changed|full changelog)/i.test(line)
        && !/github\.com\/.+\/(pull|compare)\//i.test(line)
        && /[\u3400-\u9fff]/.test(line));
    if (chineseLines.length) {
      return ["本次更新内容", ...chineseLines].join("\n");
    }
    return [
      "本次版本包含功能优化与稳定性改进。",
      "详细中文更新说明将在后续版本发布时同步完善。"
    ].join("\n");
  }

  function normalizeRelease(release) {
    if (release.draft || release.prerelease) throw new Error("最新发布不是正式稳定版");
    const version = String(release.tag_name || release.version || "").replace(/^v/, "");
    if (!parseVersion(version)) throw new Error("正式版版本号格式无效");
    const expectedName = "lottery-assistant-" + version + ".apk";
    const asset = (release.assets || []).find((item) => item.name === expectedName && (item.browser_download_url || item.url));
    if (asset && !asset.browser_download_url && asset.url) asset.browser_download_url = asset.url;
    return { version, notes: formatReleaseNotes(version, release.body), asset };
  }

  async function fetchLatestRelease() {
    // 优先读取仓库公开静态清单，避开 GitHub REST API 未认证额度导致的 HTTP 403。
    let manifestError = null;
    try {
      const response = await fetch(RELEASE_MANIFEST + "?t=" + Date.now(), { cache: "no-store" });
      if (!response.ok) throw new Error("更新清单暂不可用（HTTP " + response.status + "）");
      return normalizeRelease(await response.json());
    } catch (error) {
      manifestError = error;
    }

    // 静态清单暂不可用时保留原 API 作为备用通道。
    const response = await fetch(RELEASE_API, {
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" }
    });
    if (!response.ok) {
      if (response.status === 404) throw new Error("暂时没有可用的正式版发布记录");
      if (response.status === 403) throw new Error("GitHub 暂时限制了更新查询，请稍后重试（静态更新清单也暂不可用）");
      throw new Error("获取正式版信息失败（HTTP " + response.status + "）");
    }
    try {
      return normalizeRelease(await response.json());
    } catch (error) {
      if (manifestError) throw error;
      throw error;
    }
  }

  function showLatestFeedback() {
    if (buttonFeedbackTimer) clearTimeout(buttonFeedbackTimer);
    button.textContent = "已是最新版本";
    buttonFeedbackTimer = setTimeout(() => {
      button.textContent = "检查更新";
      buttonFeedbackTimer = null;
    }, 2200);
  }

  async function checkForUpdate() {
    const plugin = getPlugin();
    if (!plugin) {
      showDialog();
      setStatus("当前环境不支持应用内安装，请在彩票助手原生 Android App 中检查更新。");
      clearPrimary();
      return;
    }

    const [app, release] = await Promise.all([plugin.getAppInfo(), fetchLatestRelease()]);
    const current = app.versionName || "未知";

    // 没有更新时只在按钮上短暂显示结果，不创建或打开弹窗。
    if (compareVersions(release.version, current) <= 0) {
      if (dialog?.open) dialog.close();
      showLatestFeedback();
      return;
    }

    pendingRelease = release;
    showDialog();
    showVersions(current, release.version);
    clearPrimary();
    clearProgress();

    if (!release.asset) {
      setStatus("发现新版本，但暂未获取到对应的安装包。请稍后再试。");
      showNotes(release.notes);
      return;
    }

    setStatus("发现新版本，更新详情如下。");
    showNotes(release.notes);
    setPrimary("下载并安装", startDownload);
  }

  function showNotes(notes) {
    const target = ensureDialog().querySelector(".app-update-notes");
    target.textContent = "本次更新内容\n" + (notes || "本次更新包含功能改进与问题修复。");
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
      showDialog();
      setStatus("检查更新失败：" + (error?.message || error));
      clearPrimary();
      setPrimary("重试检查", checkForUpdate);
    } finally {
      busy = false;
      button.disabled = false;
      if (button.textContent === "检查中…") button.textContent = "检查更新";
    }
  });
})();
