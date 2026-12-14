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
  assert.match(handler, /saveTicketHistoryBatch\(\{/);
  assert.match(handler, /source: "生成器推荐"/);
  assert.doesNotMatch(handler, /localStorage\.setItem/);
  assert.match(handler, /setDltGenDiagnostics\("\s*"\)/);
  assert.match(handler, /renderDltSamplerDiagnostics\(null\)/);
  assert.doesNotMatch(handler, /\bsetGenDiagnostics\s*\(/);
  assert.doesNotMatch(handler, /\brenderSamplerDiagnostics\s*\(/);
});

test("DLT save button follows the same generated-ticket lifecycle as SSQ", async () => {
  const source = await readFile(new URL("../assets/js/dlt-main.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../dlt.html", import.meta.url), "utf8");
  const legacyStart = source.indexOf("function runLegacyGenerator(");
  const advancedStart = source.indexOf("function runAdvancedGenerator(");
  const copyStart = source.indexOf("async function onCopyAll()");
  const generateStart = source.indexOf("function onGenerate()");
  const catchStart = source.indexOf("} catch (e) {", generateStart);
  const catchEnd = source.indexOf("\n  }", catchStart);

  assert.match(html, /<button id="btnSaveTickets"[^>]*disabled/);
  assert.match(source.slice(legacyStart, advancedStart), /#btnSaveTickets"\)\.disabled = result\.tickets\.length === 0/);
  assert.match(source.slice(advancedStart, copyStart), /#btnSaveTickets"\)\.disabled = result\.tickets\.length === 0/);
  assert.match(source.slice(catchStart, catchEnd), /saveBtn\.disabled = true/);
  assert.match(source.slice(source.indexOf("function onSaveDltTickets()"), source.indexOf("function ensureDltTicketIds")), /#btnSaveTickets"\)\.disabled = true/);
});
