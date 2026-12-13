import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const javaDir = path.join(root, "android/app/src/main/java/com/dqggg/lotteryassistant/mobile");
const mainActivityPath = path.join(javaDir, "MainActivity.java");
const pluginPath = path.join(javaDir, "AppUpdaterPlugin.java");
const manifestPath = path.join(root, "android/app/src/main/AndroidManifest.xml");
const xmlDir = path.join(root, "android/app/src/main/res/xml");
const pathsPath = path.join(xmlDir, "app_updater_paths.xml");

for (const file of [mainActivityPath, manifestPath]) {
  if (!fs.existsSync(file)) throw new Error("找不到 Capacitor Android 文件：" + file);
}
fs.mkdirSync(javaDir, { recursive: true });
fs.mkdirSync(xmlDir, { recursive: true });

const pluginSource = `package com.dqggg.lotteryassistant.mobile;

import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Context;
import android.os.Build;
import android.provider.MediaStore;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.security.MessageDigest;
import java.util.Locale;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final String PREFS = "app_updater";
    private static final String KEY_DOWNLOAD_ID = "download_id";
    private static final String KEY_FILENAME = "filename";
    private static final String KEY_VERSION = "version";

    @PluginMethod
    public void saveBackup(PluginCall call) {
        String filename = call.getString("filename");
        String content = call.getString("content");
        if (filename == null || !filename.matches("lottery-assistant-backup-[0-9T-]+\\\\.json")) {
            call.reject("备份文件名无效");
            return;
        }
        if (content == null || content.isEmpty()) {
            call.reject("备份内容为空");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("当前 Android 版本不支持安全写入公共下载目录，请使用系统浏览器导出。");
            return;
        }
        android.net.Uri uri = null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
            values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/彩票助手");
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("Android 未能创建下载文件。");
            try (OutputStream output = getContext().getContentResolver().openOutputStream(uri)) {
                if (output == null) throw new IllegalStateException("无法打开备份文件。");
                output.write(content.getBytes(StandardCharsets.UTF_8));
                output.flush();
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.Downloads.IS_PENDING, 0);
            getContext().getContentResolver().update(uri, ready, null, null);
            JSObject result = new JSObject();
            result.put("saved", true);
            result.put("filename", filename);
            result.put("location", "Download/彩票助手/" + filename);
            call.resolve(result);
        } catch (Exception error) {
            if (uri != null) getContext().getContentResolver().delete(uri, null, null);
            call.reject("保存迁移备份到 Download 文件夹失败", error);
        }
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("versionName", info.versionName == null ? "0.0.0" : info.versionName);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                result.put("versionCode", info.getLongVersionCode());
            } else {
                result.put("versionCode", info.versionCode);
            }
            call.resolve(result);
        } catch (Exception error) {
            call.reject("读取当前安装版本失败", error);
        }
    }

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        String url = call.getString("url");
        String filename = call.getString("filename");
        String version = call.getString("version");
        if (url == null || !url.startsWith("https://github.com/DQGGG/lottery-assistant-v3/releases/download/")) {
            call.reject("只允许下载彩票助手正式版 Releases 中的 APK");
            return;
        }
        if (filename == null || !filename.matches("lottery-assistant-[0-9]+\\\\.[0-9]+\\\\.[0-9]+\\\\.apk")) {
            call.reject("APK 文件名无效");
            return;
        }
        if (version == null || !version.matches("[0-9]+\\\\.[0-9]+\\\\.[0-9]+")) {
            call.reject("版本号无效");
            return;
        }
        try {
            DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("彩票助手 " + version);
            request.setDescription("正在下载正式版更新包");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            request.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_DOWNLOADS, filename);
            long id = manager.enqueue(request);
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putLong(KEY_DOWNLOAD_ID, id)
                .putString(KEY_FILENAME, filename)
                .putString(KEY_VERSION, version)
                .apply();
            JSObject result = new JSObject();
            result.put("downloadId", id);
            result.put("version", version);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("无法开始下载更新包", error);
        }
    }

    @PluginMethod
    public void getDownloadStatus(PluginCall call) {
        long id = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(KEY_DOWNLOAD_ID, -1);
        String version = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_VERSION, "");
        JSObject result = new JSObject();
        result.put("version", version);
        if (id < 0) {
            result.put("status", "none");
            call.resolve(result);
            return;
        }
        DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Query query = new DownloadManager.Query().setFilterById(id);
        try (Cursor cursor = manager.query(query)) {
            if (cursor == null || !cursor.moveToFirst()) {
                result.put("status", "none");
                call.resolve(result);
                return;
            }
            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            int bytes = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
            int total = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
            int reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
            String label = "pending";
            if (status == DownloadManager.STATUS_RUNNING) label = "running";
            else if (status == DownloadManager.STATUS_PAUSED) label = "paused";
            else if (status == DownloadManager.STATUS_SUCCESSFUL) label = "successful";
            else if (status == DownloadManager.STATUS_FAILED) label = "failed";
            result.put("status", label);
            result.put("bytes", bytes);
            result.put("total", total);
            result.put("reason", reason);
            result.put("progress", total > 0 ? Math.min(100, (int) ((bytes * 100L) / total)) : 0);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("读取下载状态失败", error);
        }
    }

    @PluginMethod
    public void installDownloaded(PluginCall call) {
        try {
            android.content.SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String filename = prefs.getString(KEY_FILENAME, null);
            if (filename == null) {
                call.reject("没有找到已下载的更新包");
                return;
            }
            File apk = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), filename);
            if (!apk.isFile() || apk.length() == 0) {
                call.reject("更新包尚未下载完成");
                return;
            }

            // Verify package identity, monotonic versionCode, and the already-approved release signing certificate.
            PackageManager packageManager = getContext().getPackageManager();
            int archiveFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            PackageInfo archiveInfo = packageManager.getPackageArchiveInfo(apk.getAbsolutePath(), archiveFlags);
            if (archiveInfo == null || !"com.dqggg.lotteryassistant.mobile".equals(archiveInfo.packageName)) {
                call.reject("更新包的应用身份不匹配，已阻止安装");
                return;
            }
            PackageInfo installedInfo = packageManager.getPackageInfo(getContext().getPackageName(), 0);
            long downloadedVersionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? archiveInfo.getLongVersionCode() : archiveInfo.versionCode;
            long installedVersionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? installedInfo.getLongVersionCode() : installedInfo.versionCode;
            if (downloadedVersionCode <= installedVersionCode) {
                call.reject("更新包版本号没有高于当前安装版本，已阻止降级");
                return;
            }
            Signature[] signatures = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? archiveInfo.signingInfo.getApkContentsSigners() : archiveInfo.signatures;
            boolean approvedCertificate = false;
            if (signatures != null) {
                for (Signature signature : signatures) {
                    byte[] digest = MessageDigest.getInstance("SHA-256").digest(signature.toByteArray());
                    StringBuilder fingerprint = new StringBuilder();
                    for (byte value : digest) fingerprint.append(String.format(Locale.US, "%02x", value & 0xff));
                    if ("34565c3bc04c2367a62c8cbfedb85f1fe02f216b4d9a8aa430eeb24d8c1bcb72".equals(fingerprint.toString())) {
                        approvedCertificate = true;
                        break;
                    }
                }
            }
            if (!approvedCertificate) {
                call.reject("APK 签名与彩票助手正式版签名不一致，已阻止安装");
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(settings);
                JSObject result = new JSObject();
                result.put("requiresPermission", true);
                call.resolve(result);
                return;
            }
            Uri contentUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                apk
            );
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(contentUri, "application/vnd.android.package-archive");
            install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getContext().startActivity(install);
            JSObject result = new JSObject();
            result.put("started", true);
            result.put("requiresPermission", false);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("无法启动 Android 安装程序", error);
        }
    }
}
`;

fs.writeFileSync(pluginPath, pluginSource);

let mainActivity = fs.readFileSync(mainActivityPath, "utf8");
if (!mainActivity.includes("registerPlugin(AppUpdaterPlugin.class)")) {
  if (/public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{\s*\}/.test(mainActivity)) {
    mainActivity = mainActivity.replace(
      /public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{\s*\}/,
      "public class MainActivity extends BridgeActivity {\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(AppUpdaterPlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n}"
    );
  } else {
    const classStart = mainActivity.indexOf("public class MainActivity");
    const brace = mainActivity.indexOf("{", classStart);
    if (classStart < 0 || brace < 0) throw new Error("无法识别 MainActivity 类结构，未写入插件注册。");
    const method = "\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(AppUpdaterPlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n";
    mainActivity = mainActivity.slice(0, brace + 1) + method + mainActivity.slice(brace + 1);
  }
  fs.writeFileSync(mainActivityPath, mainActivity);
}

let manifest = fs.readFileSync(manifestPath, "utf8");
if (!manifest.includes("android.permission.REQUEST_INSTALL_PACKAGES")) {
  manifest = manifest.replace("<application", '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n\n    <application');
}
if (!manifest.includes(".fileprovider")) {
  const provider = `
        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/app_updater_paths" />
        </provider>
`;
  manifest = manifest.replace("</application>", provider + "    </application>");
}
fs.writeFileSync(manifestPath, manifest);

fs.writeFileSync(pathsPath, `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-files-path name="app_update_downloads" path="Download/" />
</paths>
`);

console.log("Configured native AppUpdater plugin, APK FileProvider, and install permission.");
