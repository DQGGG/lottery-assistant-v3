import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Capacitor config enables the branded native Android splash screen", async () => {
  const [config, packageJson, script, workflow, artwork, startup, ssqHtml, dltHtml] = await Promise.all([
    readFile(new URL("../capacitor.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../tools/configure_android_splash.mjs", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/android-capacitor-test.yml", import.meta.url), "utf8"),
    readFile(new URL("../assets/native/splash-small.jpg.base64", import.meta.url), "utf8"),
    readFile(new URL("../assets/js/native-splash.js", import.meta.url), "utf8"),
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    readFile(new URL("../dlt.html", import.meta.url), "utf8"),
  ]);

  const pkg = JSON.parse(packageJson);
  assert.ok(config.includes("SplashScreen: {"));
  assert.ok(config.includes("androidSplashResourceName: 'splash'"));
  assert.ok(config.includes("androidScaleType: 'CENTER_CROP'"));
  assert.equal(pkg.dependencies["@capacitor/splash-screen"], "^8.0.0");
  assert.ok(script.includes("assets/native/splash-small.jpg.base64"));
  assert.ok(script.includes("android/app/src/main/res/drawable"));
  assert.ok(script.includes("splash.png"));
  assert.ok(script.includes("fs.rmSync(defaultPng, { force: true })"));
  assert.ok(script.includes('Buffer.from(encoded, "base64")'));
  assert.ok(script.includes("image[0] !== 0xff"));
  assert.ok(workflow.includes("Configure branded native splash screen"));
  assert.ok(artwork.trim().length > 20000, "branded splash artwork is present");
  assert.ok(startup.includes("window.Capacitor?.Plugins?.SplashScreen"));
  assert.ok(startup.includes("showDuration: 1600"));
  assert.ok(ssqHtml.includes("./assets/js/native-splash.js"));
  assert.ok(dltHtml.includes("./assets/js/native-splash.js"));
  assert.ok(config.includes("launchShowDuration: 500"));
});
