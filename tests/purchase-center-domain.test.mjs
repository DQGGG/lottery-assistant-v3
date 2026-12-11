import test from "node:test";
import assert from "node:assert/strict";
import { parseTicketCandidates } from "../assets/js/purchase-center-domain.js";

test("双色球：识别带分区符的号码并补齐前导零", () => {
  const result = parseTicketCandidates("ssq", "1 2 8 12 18 31 + 8");
  assert.equal(result.status, "ok");
  assert.equal(result.candidates[0].value, "01 02 08 12 18 31 + 08");
});

test("大乐透：识别空格和逗号混合输入", () => {
  const result = parseTicketCandidates("dlt", "3, 11 18，22 31 + 4 9");
  assert.equal(result.status, "ok");
  assert.equal(result.candidates[0].value, "03 11 18 22 31 + 04 09");
});

test("连续数字串只有唯一有效拆分时才自动识别", () => {
  const result = parseTicketCandidates("ssq", "01020304050607");
  assert.equal(result.status, "ok");
  assert.equal(result.candidates[0].value, "01 02 03 04 05 06 + 07");
});

test("连续数字串存在多个有效拆分时返回候选，不擅自选择", () => {
  const result = parseTicketCandidates("ssq", "05429319136");
  assert.equal(result.status, "ambiguous");
  assert.equal(result.candidates.length, 2);
});

test("拒绝超范围、重复或数量错误的号码", () => {
  assert.equal(parseTicketCandidates("ssq", "01 02 03 04 05 06 + 17").status, "invalid");
  assert.equal(parseTicketCandidates("dlt", "01 02 03 04 04 + 01 02").status, "invalid");
  assert.equal(parseTicketCandidates("ssq", "01 02 03 04 05 + 06").status, "invalid");
});
