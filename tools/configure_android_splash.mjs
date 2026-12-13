import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "assets/native/splash.jpg");
const drawableDir = path.join(root, "android/app/src/main/res/drawable");
const destination = path.join(drawableDir, "splash.jpg");

if (!fs.existsSync(source)) {
  throw new Error("找不到品牌启动图：" + source);
}
if (!fs.existsSync(path.join(root, "android/app/src/main/AndroidManifest.xml"))) {
  throw new Error("找不到 Android 原生工程；请先运行 npx cap add android。");
}

fs.mkdirSync(drawableDir, { recursive: true });
fs.copyFileSync(source, destination);

const stat = fs.statSync(destination);
if (stat.size < 10000) {
  throw new Error("启动图资源异常：文件尺寸过小。");
}

console.log("Configured branded Android splash image: " + destination);
console.log("Image bytes: " + stat.size);
