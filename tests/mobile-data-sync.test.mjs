import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseSsqHistory, parseDltHistory } from "../assets/js/mobile-data-sync.js";

test("SSQ mobile parser accepts the checked-in 500.com fixture", async () => {
  const html = await readFile(new URL("../tools/fixtures/500_history.html", import.meta.url), "utf8");
  const draws = parseSsqHistory(html);
  assert.equal(draws.length, 8);
  assert.ok(draws.every((draw) => /^\d{7}$/.test(draw.issue)));
  assert.ok(draws.every((draw) => draw.reds.length === 6 && new Set(draw.reds).size === 6));
  assert.ok(draws.every((draw) => draw.reds.every((n) => n >= 1 && n <= 33)));
  assert.ok(draws.every((draw) => draw.blue >= 1 && draw.blue <= 16));
});

test("DLT mobile parser accepts the checked-in 500.com fixture", async () => {
  const html = await readFile(new URL("../tools/fixtures/dlt_500_history.html", import.meta.url), "utf8");
  const draws = parseDltHistory(html);
  assert.equal(draws.length, 5);
  assert.ok(draws.every((draw) => /^\d{5}$/.test(draw.issue)));
  assert.ok(draws.every((draw) => draw.front.length === 5 && new Set(draw.front).size === 5));
  assert.ok(draws.every((draw) => draw.front.every((n) => n >= 1 && n <= 35)));
  assert.ok(draws.every((draw) => draw.back.length === 2 && new Set(draw.back).size === 2));
  assert.ok(draws.every((draw) => draw.back.every((n) => n >= 1 && n <= 12)));
});
