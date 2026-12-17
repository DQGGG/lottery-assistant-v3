import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../assets/js/app-updater.js", import.meta.url), "utf8");
const manifest = JSON.parse(await readFile(new URL("../latest-release.json", import.meta.url), "utf8"));

test("update checker does not show a dialog when the installed version is current", () => {
  const branch = source.indexOf("if (compareVersions(release.version, current) <= 0)");
  const nextUpdateAssignment = source.indexOf("pendingRelease = release;", branch);
  assert.notEqual(branch, -1);
  assert.ok(nextUpdateAssignment > branch);
  const noUpdateBranch = source.slice(branch, nextUpdateAssignment);
  assert.match(noUpdateBranch, /showLatestFeedback\(\)/);
  assert.doesNotMatch(noUpdateBranch, /showDialog\(\)/);
});

test("new version details are shown in Chinese without a repository or release-page link", () => {
  assert.match(source, /一、购买中心自动核奖优化/);
  assert.match(source, /二、LSTM 预测记录与结算优化/);
  assert.match(source, /三、稳定性验证/);
  assert.doesNotMatch(source, /github\.com\/DQGGG\/lottery-assistant-v3/);
  assert.doesNotMatch(source, /window\.open\(/);
  assert.doesNotMatch(source, /打开正式版下载页|查看正式版发布页/);
});

test("the update dialog is opened automatically after a newer release is confirmed", () => {
  const branch = source.indexOf("pendingRelease = release;");
  const show = source.indexOf("showDialog();", branch);
  const versions = source.indexOf("showVersions(current, release.version);", branch);
  assert.ok(branch >= 0 && show > branch && versions > show);
  assert.match(source, /setPrimary\("下载并安装", startDownload\)/);
});


test("release checker prefers the public static manifest before the rate-limited GitHub API", () => {
  assert.match(source, /raw\.githubusercontent\.com\/DQGGG\/lottery-assistant-v3\/main\/latest-release\.json/);
  assert.match(source, /fetch\(RELEASE_MANIFEST/);
  assert.ok(source.indexOf("fetch(RELEASE_MANIFEST") < source.indexOf("fetch(RELEASE_API"));
  assert.match(source, /静态更新清单也暂不可用/);
});

test("public latest release manifest points to the current signed APK asset", () => {
  assert.match(manifest.tag_name, /^v\d+\.\d+\.\d+$/);
  assert.equal(manifest.version, manifest.tag_name.slice(1));
  assert.ok(manifest.assets.some(asset => asset.name === `lottery-assistant-${manifest.version}.apk` && asset.browser_download_url));
});
