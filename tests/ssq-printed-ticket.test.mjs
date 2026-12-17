import test from "node:test";
import assert from "node:assert/strict";
import { parseSsqPrintedTicket } from "../assets/js/ssq-printed-ticket.js";

const actualOcrSample = `双色球-单式
CHINA WELFARE LOTTERY
机号:32070845
2097-D8E0-5E33-2C3C-1FF0/57304110/94D46
A. 4 7 20 21 27 28-15 (11)
开奖期:2026143 26-12-13 .2元
销售期:2026143-207
26-12-13 18:59:48`;

test("从手机真实 OCR 文本只提取双色球号码和开奖期号", () => {
  const result = parseSsqPrintedTicket(actualOcrSample);
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.fields, {
    lottery: "ssq",
    issue: "2026143",
    number: "04 07 20 21 27 28 + 15",
  });
});

test("不依赖金额、注数、倍数或购买日期", () => {
  const result = parseSsqPrintedTicket(`A. 4 7 20 21 27 28-15 (??)
开奖期:2026143`);
  assert.equal(result.ok, true, result.message);
});

test("缺少开奖期号或号码时拒绝识别", () => {
  assert.equal(parseSsqPrintedTicket("A. 4 7 20 21 27 28-15").ok, false);
  assert.equal(parseSsqPrintedTicket("开奖期:2026143").ok, false);
});

test("识别到多期号或多行号码时拒绝自动核奖", () => {
  assert.equal(parseSsqPrintedTicket(actualOcrSample + "\n开奖期:2026144").ok, false);
  assert.equal(parseSsqPrintedTicket(actualOcrSample + "\nB. 1 2 3 4 5 6-7 (1)").ok, false);
});
