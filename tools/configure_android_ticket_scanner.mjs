import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const javaDir = path.join(root, "android/app/src/main/java/com/dqggg/lotteryassistant/mobile");
const mainActivityPath = path.join(javaDir, "MainActivity.java");
const pluginPath = path.join(javaDir, "TicketScannerPlugin.java");
const gradlePath = path.join(root, "android/app/build.gradle");

for (const file of [mainActivityPath, gradlePath]) {
  if (!fs.existsSync(file)) throw new Error("找不到 Capacitor Android 文件：" + file);
}
fs.mkdirSync(javaDir, { recursive: true });

const pluginSource = `package com.dqggg.lotteryassistant.mobile;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;

@CapacitorPlugin(name = "TicketScanner")
public class TicketScannerPlugin extends Plugin {
    @PluginMethod
    public void recognize(PluginCall call) {
        String encoded = call.getString("image");
        if (encoded == null || encoded.isEmpty()) {
            call.reject("没有收到彩票照片");
            return;
        }
        try {
            byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bitmap == null) {
                call.reject("无法读取照片，请重新拍摄");
                return;
            }
            InputImage image = InputImage.fromBitmap(bitmap, 0);
            TextRecognizer recognizer = TextRecognition.getClient(
                new ChineseTextRecognizerOptions.Builder().build()
            );
            recognizer.process(image)
                .addOnSuccessListener(result -> {
                    JSObject response = new JSObject();
                    response.put("text", result.getText());
                    response.put("blockCount", result.getTextBlocks().size());
                    call.resolve(response);
                    recognizer.close();
                    bitmap.recycle();
                })
                .addOnFailureListener(error -> {
                    recognizer.close();
                    bitmap.recycle();
                    call.reject("彩票文字识别失败", error);
                });
        } catch (Exception error) {
            call.reject("处理彩票照片失败", error);
        }
    }
}
`;
fs.writeFileSync(pluginPath, pluginSource);

let activity = fs.readFileSync(mainActivityPath, "utf8");
if (!activity.includes("registerPlugin(TicketScannerPlugin.class)")) {
  const updaterRegistration = "registerPlugin(AppUpdaterPlugin.class);";
  if (activity.includes(updaterRegistration)) {
    activity = activity.replace(updaterRegistration, updaterRegistration + "\n        registerPlugin(TicketScannerPlugin.class);");
  } else {
    const superCall = "super.onCreate(savedInstanceState);";
    if (!activity.includes(superCall)) throw new Error("无法定位 MainActivity 插件注册位置。");
    activity = activity.replace(superCall, "registerPlugin(TicketScannerPlugin.class);\n        " + superCall);
  }
  fs.writeFileSync(mainActivityPath, activity);
}

let gradle = fs.readFileSync(gradlePath, "utf8");
const dependency = "implementation 'com.google.mlkit:text-recognition-chinese:16.0.1'";
if (!gradle.includes("text-recognition-chinese")) {
  const marker = "dependencies {";
  if (!gradle.includes(marker)) throw new Error("无法定位 Android dependencies 区块。");
  gradle = gradle.replace(marker, marker + "\n    " + dependency);
  fs.writeFileSync(gradlePath, gradle);
}
console.log("Configured on-device Chinese ML Kit ticket OCR plugin.");
