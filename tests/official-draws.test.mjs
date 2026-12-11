import test from "node:test";
import assert from "node:assert/strict";
import { fetchOfficialDraw } from "../assets/js/official-draws.js";

test("双色球：按期号读取福彩官网号码和奖级金额", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return {
      ok: true,
      json: async () => ({
        result: [{
          code: "2026123",
          date: "2026-12-10",
          red: "01,02,03,04,05,06",
          blue: "07",
          prizegrades: [{ type: "1", typenum: "1", typemoney: "5,000,000" }],
        }],
      }),
    };
  };
  try {
    const draw = await fetchOfficialDraw("ssq", "2026123");
    assert.equal(new URL(requestedUrl).searchParams.get("issueStart"), "2026123");
    assert.deepEqual(draw.front, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(draw.back, [7]);
    assert.equal(draw.prizes[0].level, 1);
    assert.equal(draw.prizes[0].amount, 5000000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("大乐透：按期号读取体彩官网号码和奖级金额", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      value: {
        list: [{
          lotteryDrawNum: "26123",
          lotteryDrawTime: "2026-12-10",
          lotteryUnsortDrawresult: "01 02 03 04 05 06 07",
          prizeLevelList: [{
            prizeLevel: "一等奖",
            stakeCount: "1",
            stakeAmount: "5,000,000",
            stakeAmountFormat: "5000000",
          }],
        }],
      },
    }),
  });
  try {
    const draw = await fetchOfficialDraw("dlt", "26123");
    assert.deepEqual(draw.front, [1, 2, 3, 4, 5]);
    assert.deepEqual(draw.back, [6, 7]);
    assert.equal(draw.prizes[0].label, "一等奖");
    assert.equal(draw.prizes[0].amount, 5000000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("未找到尚未开奖或无匹配期号时返回 null", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ result: [] }),
  });
  try {
    assert.equal(await fetchOfficialDraw("ssq", "2099999"), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
