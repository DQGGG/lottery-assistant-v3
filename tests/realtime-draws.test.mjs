import test from "node:test";
import assert from "node:assert/strict";
import { validateDraw, fromTextLine, mergeConfirmedDraws, verifyDrawForIssue, parseSsqPrizes, parseDltPrizes } from "../assets/js/realtime-draws.js";

test("validates SSQ/DLT ranges and counts", () => {
  assert.equal(validateDraw({issue:"2026143",date:"2026-12-13",front:[7,15,17,21,27,30],back:[14]},"ssq").front.length,6);
  assert.throws(()=>validateDraw({issue:"2026143",date:"2026-12-13",front:[7,15,17,21,27,34],back:[14]},"ssq"));
  assert.equal(validateDraw({issue:"26143",date:"2026-12-13",front:[1,2,3,4,5],back:[6,7]},"dlt").back.length,2);
});
test("merges only two-source matching latest issue", () => {
  const a={issue:"2026143",date:"2026-12-13",front:[7,15,17,21,27,30],back:[14]};
  const b={...a,source:"official"};
  const result=mergeConfirmedDraws([], [{name:"official",rows:[a]},{name:"mirror",rows:[b]}],"ssq");
  assert.equal(result.draws.length,1);
  assert.equal(result.latest.verified,true);
  assert.throws(()=>mergeConfirmedDraws([], [{name:"official",rows:[a]}],"ssq"),/只有一个来源/);
  assert.throws(()=>mergeConfirmedDraws([], [{name:"official",rows:[a]},{name:"mirror",rows:[{...b,back:[13]}]}],"ssq"),/号码不一致/);
});

test("rejects truncated third-party text rows", () => {
  assert.throws(() => fromTextLine("2026143 2026-12-13 7 15 17 21 27 30 14", "ssq"), /字段不足/);
  assert.throws(() => fromTextLine("26143 2026-12-13 1 2 3 4 5 6 7", "dlt"), /字段不足/);
});

test("purchase check requires matching live draws from both sources for the requested issue", () => {
  const draw = {issue:"2026142",date:"2026-12-11",front:[1,2,3,4,5,6],back:[7]};
  const sources = [{name:"official",rows:[draw]},{name:"mirror",rows:[{...draw}]}];
  const confirmed = verifyDrawForIssue(sources,"ssq","2026142");
  assert.equal(confirmed.verified,true);
  assert.equal(confirmed.issue,"2026142");
  assert.throws(()=>verifyDrawForIssue([{name:"official",rows:[draw]},{name:"mirror",rows:[]}],"ssq","2026142"),/缺少来源记录/);
  assert.throws(()=>verifyDrawForIssue([{name:"official",rows:[draw]},{name:"mirror",rows:[{...draw,back:[8]}]}],"ssq","2026142"),/开奖号码不一致/);
});

test("official prize parsers accept published amounts and reject missing amounts", () => {
  const ssq = parseSsqPrizes({ prizegrades: [
    { type: "1", typemoney: "5,000,000", typenum: "1" },
    { type: "2", typemoney: "100000", typenum: "20" },
    { type: "9", typemoney: "999", typenum: "1" },
  ] });
  assert.deepEqual(ssq, [
    { level: 1, amount: 5000000, winners: 1 },
    { level: 2, amount: 100000, winners: 20 },
  ]);
  const dlt = parseDltPrizes({ prizeLevelList: [
    { prizeLevel: "一等奖", stakeAmountFormat: "10,000,000元", stakeCount: "2" },
    { prizeLevel: "二等奖", stakeAmountFormat: "", stakeCount: "0" },
  ] });
  assert.deepEqual(dlt, [
    { label: "一等奖", amount: 10000000, winners: 2 },
    { label: "二等奖", amount: null, winners: 0 },
  ]);
});
