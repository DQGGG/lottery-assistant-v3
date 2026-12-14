import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Android displays branded artwork with a unified blue system transition", async () => {
  const [config, packageJson, script, workflow, artwork, ssqHtml, dltHtml] = await Promise.all([
    readFile(new URL("../capacitor.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../tools/configure_android_splash.mjs", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/android-capacitor-test.yml", import.meta.url), "utf8"),
    readFile(new URL("../assets/native/splash-small.jpg.base64", import.meta.url), "utf8"),
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    readFile(new URL("../dlt.html", import.meta.url), "utf8"),
  ]);
  const pkg = JSON.parse(packageJson);
  assert.ok(config.includes("SplashScreen: {"));
  assert.ok(config.includes("androidSplashResourceName: 'splash'"));
  assert.ok(config.includes("androidScaleType: 'CENTER_INSIDE'"));
  assert.equal(pkg.dependencies["@capacitor/splash-screen"], "^8.0.0");
  assert.ok(script.includes("assets/native/splash-small.jpg.base64"));
  assert.ok(script.includes("fs.rmSync(defaultPng, { force: true })"));
  assert.ok(script.includes('Buffer.from(encoded, "base64")'));
  assert.ok(script.includes("MainActivity.java"));
  assert.ok(script.includes("onPostCreate"));
  assert.ok(script.includes("R.drawable.splash"));
  assert.ok(script.includes("showBrandedSplashOverlay"));
  assert.ok(script.includes("splash.postDelayed(dismiss, 1200L)"));
  assert.ok(script.includes("ImageView.ScaleType.FIT_CENTER"));
  assert.ok(script.includes("SYSTEM_UI_FLAG_IMMERSIVE_STICKY"));
  assert.ok(script.includes("SYSTEM_UI_FLAG_FULLSCREEN"));
  assert.ok(script.includes("SYSTEM_UI_FLAG_HIDE_NAVIGATION"));
  assert.ok(!script.includes("splash.setOnClickListener"));
  assert.ok(script.includes("splash_transparent.xml"));
  assert.ok(script.includes("windowSplashScreenBackground"));
  assert.ok(script.includes("#0757D8"));
  assert.ok(script.includes("windowSplashScreenAnimatedIcon"));
  assert.ok(script.includes("postSplashScreenTheme"));
  assert.ok(workflow.includes("Configure branded native splash screen"));
  assert.ok(artwork.trim().length > 20000);
  assert.ok(!ssqHtml.includes("native-splash.js"));
  assert.ok(!dltHtml.includes("native-splash.js"));
  assert.ok(config.includes("launchShowDuration: 0"));
});
