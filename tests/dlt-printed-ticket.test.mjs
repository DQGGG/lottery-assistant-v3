import test from "node:test";
import assert from "node:assert/strict";
import { parseDltPrintedTicket } from "../assets/js/dlt-printed-ticket.js";

const actualOcrSample = [
  "体彩网 超级大乐透",
  "第26145期 2026年12月19日开奖",
  "110320-321061-118414-468020 711757 t4yRBQ",
  "单式票 1倍 合计2元",
  "05 06 08 22 29 + 05 08",
  "26/12/19 14:03:26",
].join("\n");

test("从大乐透实体票 OCR 文本只提取期号和前后区号码", () => {
  const result = parseDltPrintedTicket(actualOcrSample);
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.fields, {
    lottery: "dlt",
    issue: "26145",
    number: "05 06 08 22 29 + 05 08",
  });
});

test("不依赖金额、倍数或购买时间", () => {
  assert.equal(parseDltPrintedTicket("第26145期\n05 06 08 22 29 + 05 08").ok, true);
});

test("缺少期号或号码时拒绝识别", () => {
  assert.equal(parseDltPrintedTicket("05 06 08 22 29 + 05 08").ok, false);
  assert.equal(parseDltPrintedTicket("第26145期").ok, false);
});

test("多期号或多行号码时拒绝自动核奖", () => {
  assert.equal(parseDltPrintedTicket(actualOcrSample + "\n第26146期").ok, false);
  assert.equal(parseDltPrintedTicket(actualOcrSample + "\n01 02 03 04 05 + 06 07").ok, false);
});
