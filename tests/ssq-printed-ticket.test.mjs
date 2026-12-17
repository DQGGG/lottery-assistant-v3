import test from "node:test";
import assert from "node:assert/strict";
import { parseSsqPrintedTicket } from "../assets/js/ssq-printed-ticket.js";

const sample = `玩法：双色球-单式
A. 4 7 20 21 27 28-15 (1)
开奖期:2026143 26-12-13
销售期:2026143-207 26-12-13 18:59:48
合计2元`;

const actualOcrSample = `双色球-单式
CHINA WELFARE LOTTERY
机号:32070845
2097-D8E0-5E33-2C3C-1FF0/57304110/94D46
A. 4 7 20 21 27 28-15 (11)
开奖期:2026143 26-12-13 .2元
销售期:2026143-207
26-12-13 18:59:48`;

test("识别标准双色球单式票", () => {
  const result = parseSsqPrintedTicket(sample);
  assert.equal(result.ok, true);
  assert.deepEqual(result.fields, {
    lottery: "ssq",
    issue: "2026143",
    number: "04 07 20 21 27 28 + 15",
    count: 1,
    multiplier: 1,
    amount: 2,
    purchaseDate: "2026-12-13",
  });
});

test("识别真实 ML Kit OCR 输出：金额与开奖期在同一行，注数出现重复字符", () => {
  const result = parseSsqPrintedTicket(actualOcrSample);
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.fields, {
    lottery: "ssq",
    issue: "2026143",
    number: "04 07 20 21 27 28 + 15",
    count: 1,
    multiplier: 1,
    amount: 2,
    purchaseDate: "2026-12-13",
  });
});

test("缺少开奖期号或金额时不允许自动入账", () => {
  assert.equal(parseSsqPrintedTicket(sample.replace("开奖期:2026143", "开奖期:")).ok, false);
  assert.equal(parseSsqPrintedTicket(sample.replace("合计2元", "合计元")).ok, false);
});

test("金额不能与单式注数和倍数对应时拒绝自动入账", () => {
  assert.equal(parseSsqPrintedTicket(sample.replace("合计2元", "合计3元")).ok, false);
});

test("金额不足以支持 OCR 读出的注数时，仅在重复字符候选唯一匹配时纠正", () => {
  const wrong = actualOcrSample.replace(".2元", "22元");
  const result = parseSsqPrintedTicket(wrong);
  assert.equal(result.ok, true);
  assert.equal(result.fields.count, 11);
  assert.equal(result.fields.multiplier, 1);
});

test("多行号码或无法唯一验证的票面不自动入账", () => {
  const twoRows = sample.replace("A. 4 7 20 21 27 28-15 (1)", "A. 4 7 20 21 27 28-15 (1)\nB. 1 2 3 4 5 6-7 (1)");
  assert.equal(parseSsqPrintedTicket(twoRows).ok, false);
});
