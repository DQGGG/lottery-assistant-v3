import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const encodedSource = path.join(root, "assets/native/splash-small.jpg.base64");
const drawableDir = path.join(root, "android/app/src/main/res/drawable");
const destination = path.join(drawableDir, "splash.jpg");
const defaultPng = path.join(drawableDir, "splash.png");

if (!fs.existsSync(encodedSource)) {
  throw new Error("找不到品牌启动图资源：" + encodedSource);
}
if (!fs.existsSync(path.join(root, "android/app/src/main/AndroidManifest.xml"))) {
  throw new Error("找不到 Android 原生工程；请先运行 npx cap add android。");
}

const encoded = fs.readFileSync(encodedSource, "utf8").replace(/\s+/g, "");
const image = Buffer.from(encoded, "base64");
if (image.length < 10000 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
  throw new Error("启动图 JPEG 数据校验失败。");
}

fs.mkdirSync(drawableDir, { recursive: true });
// Capacitor creates a default drawable/splash.png. Remove it before installing
// splash.jpg so Android resource merging sees exactly one resource named "splash".
fs.rmSync(defaultPng, { force: true });
fs.writeFileSync(destination, image);

const stat = fs.statSync(destination);
console.log("Configured branded Android splash image: " + destination);
console.log("Image bytes: " + stat.size);
