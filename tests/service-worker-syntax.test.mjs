import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const swPath = fileURLToPath(new URL("../sw.js", import.meta.url));

test("service worker is valid JavaScript and key app-shell modules remain listed", async () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, ["--check", swPath], { stdio: "pipe" }));
  const source = await readFile(swPath, "utf8");
  assert.match(source, /\.\/assets\/js\/app-updater\.js/);
  assert.match(source, /\.\/assets\/js\/app-data-migration\.js/);
  assert.doesNotMatch(source, /,\\\\n\\s+"\.\/assets\/js\/app-updater\.js"/);
});
