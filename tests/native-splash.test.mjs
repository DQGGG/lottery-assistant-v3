import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Capacitor config enables the branded native Android splash screen", async () => {
  const [config, packageJson, script, workflow] = await Promise.all([
    readFile(new URL("../capacitor.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../tools/configure_android_splash.mjs", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/android-capacitor-test.yml", import.meta.url), "utf8"),
  ]);

  const pkg = JSON.parse(packageJson);
  assert.match(config, /SplashScreen:\s*\{/);
  assert.match(config, /androidSplashResourceName:\s*'splash'/);
  assert.match(config, /androidScaleType:\s*'CENTER_CROP'/);
  assert.equal(pkg.dependencies["@capacitor/splash-screen"], "^8.0.0");
  assert.match(script, /assets\/native\/splash\.jpg/);
  assert.match(script, /res\/drawable/);
  assert.match(script, /copyFileSync/);
  assert.match(workflow, /Configure native splash screen/);
});
