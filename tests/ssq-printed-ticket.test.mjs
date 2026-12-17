import test from "node:test";
import assert from "node:assert/strict";
import { parseSsqPrintedTicket } from "../assets/js/ssq-printed-ticket.js";

const sample = `玩法：双色球-单式
A. 4 7 20 21 27 28-15 (1)
开奖期:2026143 26-12-13
销售期:2026143-207 26-12-13 18:59:48
合计2元`;

test("识别用户提供的双色球单式票：号码、期号、注数、倍数和金额", () => {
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

test("缺少开奖期号或金额时不允许自动入账", () => {
  assert.equal(parseSsqPrintedTicket(sample.replace("开奖期:2026143", "开奖期:")).ok, false);
  assert.equal(parseSsqPrintedTicket(sample.replace("合计2元", "合计元")).ok, false);
});

test("金额不能与单式注数和倍数对应时拒绝自动入账", () => {
  assert.equal(parseSsqPrintedTicket(sample.replace("合计2元", "合计3元")).ok, false);
});

test("多行号码或非单注票面不自动套用单式规则", () => {
  const twoRows = sample.replace("A. 4 7 20 21 27 28-15 (1)", "A. 4 7 20 21 27 28-15 (1)\nB. 1 2 3 4 5 6-7 (1)");
  assert.equal(parseSsqPrintedTicket(twoRows).ok, false);
});
