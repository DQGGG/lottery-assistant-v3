import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const encodedSource = path.join(root, "assets/native/splash-small.jpg.base64");
const drawableDir = path.join(root, "android/app/src/main/res/drawable");
const destination = path.join(drawableDir, "splash.jpg");
const defaultPng = path.join(drawableDir, "splash.png");
const mainActivityPath = path.join(root, "android/app/src/main/java/com/dqggg/lotteryassistant/mobile/MainActivity.java");

if (!fs.existsSync(encodedSource)) throw new Error("找不到品牌启动图资源：" + encodedSource);
if (!fs.existsSync(path.join(root, "android/app/src/main/AndroidManifest.xml"))) {
  throw new Error("找不到 Android 原生工程；请先运行 npx cap add android。");
}
if (!fs.existsSync(mainActivityPath)) throw new Error("找不到 MainActivity.java；无法安装原生品牌启动画面。");

const encoded = fs.readFileSync(encodedSource, "utf8").replace(/\s+/g, "");
const image = Buffer.from(encoded, "base64");
if (image.length < 10000 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
  throw new Error("启动图 JPEG 数据校验失败。");
}

fs.mkdirSync(drawableDir, { recursive: true });
fs.rmSync(defaultPng, { force: true });
fs.writeFileSync(destination, image);

// Android 12+ system splash is icon-constrained. Use a native ImageView overlay
// after Activity content creation; do not rely on a JavaScript plugin global.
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
    "        final android.view.ViewGroup root = findViewById(android.R.id.content);",
    "        if (root == null) return;",
    "        final android.widget.ImageView splash = new android.widget.ImageView(this);",
    "        splash.setImageResource(R.drawable.splash);",
    "        splash.setScaleType(android.widget.ImageView.ScaleType.CENTER_CROP);",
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
    "                .withEndAction(() -> root.removeView(splash)).start();",
    "        };",
    "        splash.setOnClickListener(view -> dismiss.run());",
    "        splash.postDelayed(dismiss, 1600L);",
    "    }",
    ""
  ].join("\n");
  mainActivity = mainActivity.slice(0, classClose) + nativeSplashCode + mainActivity.slice(classClose);
  fs.writeFileSync(mainActivityPath, mainActivity);
}

console.log("Configured branded Android splash image: " + destination);
console.log("Image bytes: " + fs.statSync(destination).size);
console.log("Configured native full-screen splash overlay in MainActivity.java.");
