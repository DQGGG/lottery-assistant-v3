import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("DLT generator save uses DLT-specific UI cleanup helpers", async () => {
  const source = await readFile(new URL("../assets/js/dlt-main.js", import.meta.url), "utf8");
  const start = source.indexOf("function onSaveDltTickets()");
  const end = source.indexOf("\nfunction ensureDltTicketIds", start);
  assert.notEqual(start, -1, "DLT generator save handler exists");
  assert.notEqual(end, -1, "DLT save handler boundary exists");

  const handler = source.slice(start, end);
  assert.match(handler, /localStorage\\.setItem\\(key, JSON\\.stringify\\(history\\)\\)/);
  assert.match(handler, /setDltGenDiagnostics\\("\\s*"\\)/);
  assert.match(handler, /renderDltSamplerDiagnostics\\(null\\)/);
  assert.doesNotMatch(handler, /\\bsetGenDiagnostics\\s*\\(/);
  assert.doesNotMatch(handler, /\\brenderSamplerDiagnostics\\s*\\(/);
});
