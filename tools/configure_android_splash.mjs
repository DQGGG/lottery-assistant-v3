import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sourceImage = path.join(root, "assets/native/splash-original.jpg");
const drawableDir = path.join(root, "android/app/src/main/res/drawable");
const destination = path.join(drawableDir, "splash.jpg");
const transparentIconPath = path.join(drawableDir, "splash_transparent.xml");
const defaultPng = path.join(drawableDir, "splash.png");
const mainActivityPath = path.join(root, "android/app/src/main/java/com/dqggg/lotteryassistant/mobile/MainActivity.java");
const stylesPath = path.join(root, "android/app/src/main/res/values/styles.xml");

if (!fs.existsSync(sourceImage)) throw new Error("找不到用户提供的品牌启动图资源：" + sourceImage);
if (!fs.existsSync(path.join(root, "android/app/src/main/AndroidManifest.xml"))) {
  throw new Error("找不到 Android 原生工程；请先运行 npx cap add android。");
}
if (!fs.existsSync(mainActivityPath)) throw new Error("找不到 MainActivity.java；无法安装原生品牌启动画面。");
if (!fs.existsSync(stylesPath)) throw new Error("找不到 Android styles.xml；无法统一系统启动过渡画面。");

const image = fs.readFileSync(sourceImage);
if (image.length < 10000 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
  throw new Error("启动图 JPEG 数据校验失败。");
}

fs.mkdirSync(drawableDir, { recursive: true });
fs.rmSync(defaultPng, { force: true });
// Capacitor's generated Android project also includes density/orientation-specific
// drawable splash.png files. Remove every legacy copy so none can flash before
// the native branded ImageView overlay appears.
for (const entry of fs.readdirSync(path.join(root, "android/app/src/main/res"), { withFileTypes: true })) {
  if (!entry.isDirectory() || !entry.name.startsWith("drawable")) continue;
  const legacySplash = path.join(root, "android/app/src/main/res", entry.name, "splash.png");
  fs.rmSync(legacySplash, { force: true });
}
fs.writeFileSync(destination, image);

// Android 12+ always shows an OS-owned launch transition. Keep that transition
// blue and use a transparent animated icon so the app icon does not flash first.
const transparentIcon = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="1dp"
    android:height="1dp"
    android:viewportWidth="1"
    android:viewportHeight="1">
    <path
        android:fillColor="#00000000"
        android:pathData="M0,0h1v1h-1z" />
</vector>
`;
fs.writeFileSync(transparentIconPath, transparentIcon);

let styles = fs.readFileSync(stylesPath, "utf8");
const launchStyle = /<style\s+name=["']AppTheme\.NoActionBarLaunch["'][^>]*>([\s\S]*?)<\/style>/;
const styleMatch = styles.match(launchStyle);
if (!styleMatch) throw new Error("styles.xml 中找不到 AppTheme.NoActionBarLaunch，未修改系统启动主题。");

function setStyleItem(body, name, value) {
  const bareName = name.replace(/^android:/, "");
  const item = new RegExp('([ \\t]*)<item\\s+name="(?:android:)?' + bareName + '"[^>]*>[\\s\\S]*?</item>', "m");
  const replacement = '        <item name="' + name + '">' + value + "</item>";
  return item.test(body) ? body.replace(item, replacement) : body.trimEnd() + "\n" + replacement + "\n    ";
}
let styleBody = styleMatch[1];
styleBody = setStyleItem(styleBody, "android:windowBackground", "#0757D8");
styleBody = setStyleItem(styleBody, "android:windowSplashScreenBackground", "#0757D8");
styleBody = setStyleItem(styleBody, "android:windowSplashScreenAnimatedIcon", "@drawable/splash_transparent");
styleBody = setStyleItem(styleBody, "postSplashScreenTheme", "@style/AppTheme.NoActionBar");
styles = styles.replace(launchStyle, styleMatch[0].replace(styleMatch[1], styleBody));
fs.writeFileSync(stylesPath, styles);

// Android 12+ limits the system-owned launch image to an icon. The full artwork
// is shown by a native ImageView overlay after Activity content creation.
let mainActivity = fs.readFileSync(mainActivityPath, "utf8");
if (!mainActivity.includes("showBrandedSplashOverlay")) {
  const classMatch = mainActivity.match(/public\s+class\s+MainActivity[^{]*\{/);
  if (!classMatch) throw new Error("无法识别 MainActivity 类结构，未写入品牌启动画面。");
  const classOpen = classMatch.index + classMatch[0].length - 1;
  const classClose = mainActivity.lastIndexOf("}");
  if (classClose <= classOpen) throw new Error("MainActivity 类结束位置无效。");
  if (/onPostCreate\s*\(/.test(mainActivity)) {
    throw new Error("MainActivity 已有 onPostCreate；请先人工合并启动画面逻辑，避免覆盖现有生命周期代码。");
  }

  const nativeSplashCode = [
    "",
    "    @Override",
    "    public void onPostCreate(android.os.Bundle savedInstanceState) {",
    "        super.onPostCreate(savedInstanceState);",
    "        showBrandedSplashOverlay();",
    "    }",
    "",
    "    private void showBrandedSplashOverlay() {",
    "        final android.view.View decor = getWindow().getDecorView();",
    "        final int originalSystemUiVisibility = decor.getSystemUiVisibility();",
    "        final int immersiveFlags = android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY",
    "            | android.view.View.SYSTEM_UI_FLAG_FULLSCREEN",
    "            | android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION",
    "            | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN",
    "            | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION",
    "            | android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE;",
    "        decor.setSystemUiVisibility(immersiveFlags);",
    "        getWindow().setStatusBarColor(android.graphics.Color.rgb(7, 87, 216));",
    "        getWindow().setNavigationBarColor(android.graphics.Color.rgb(7, 87, 216));",
    "        final android.view.ViewGroup root = findViewById(android.R.id.content);",
    "        if (root == null) { decor.setSystemUiVisibility(originalSystemUiVisibility); return; }",
    "        final android.widget.ImageView splash = new android.widget.ImageView(this);",
    "        splash.setImageResource(R.drawable.splash);",
    "        splash.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);",
    "        splash.setBackgroundColor(android.graphics.Color.rgb(7, 87, 216));",
    "        splash.setClickable(true);",
    "        splash.setFocusable(true);",
    "        root.addView(splash, new android.widget.FrameLayout.LayoutParams(",
    "            android.view.ViewGroup.LayoutParams.MATCH_PARENT,",
    "            android.view.ViewGroup.LayoutParams.MATCH_PARENT",
    "        ));",
    "        final Runnable dismiss = () -> {",
    "            if (splash.getParent() == null) return;",
    "            splash.animate().alpha(0f).setDuration(220L)",
    "                .withEndAction(() -> {",
    "                    root.removeView(splash);",
    "                    decor.setSystemUiVisibility(originalSystemUiVisibility);",
    "                }).start();",
    "        };",
    "        splash.postDelayed(dismiss, 1200L);",
    "    }",
    ""
  ].join("\n");
  mainActivity = mainActivity.slice(0, classClose) + nativeSplashCode + mainActivity.slice(classClose);
} else {
  mainActivity = mainActivity.replace(/splash\.postDelayed\(dismiss,\s*\d+L\)/, "splash.postDelayed(dismiss, 1200L)");
  mainActivity = mainActivity.replace(/splash\.setScaleType\(android\.widget\.ImageView\.ScaleType\.[A-Z_]+\)/, "splash.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER)");
}
fs.writeFileSync(mainActivityPath, mainActivity);

console.log("Configured user-provided branded Android splash image: " + destination);
console.log("Configured blue Android system launch transition and transparent system icon.");
console.log("Configured full-screen branded splash overlay: 1200ms + 220ms fade.");
