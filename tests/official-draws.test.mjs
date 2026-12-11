import test from "node:test";
import assert from "node:assert/strict";
import { fetchOfficialDraw } from "../assets/js/official-draws.js";

test("双色球：从同源官方数据文件读取号码和奖级金额", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  let requestedOptions;
  globalThis.fetch = async (url, options) => {
    requestedUrl = String(url);
    requestedOptions = options;
    return {
      ok: true,
      json: async () => ({
        meta: { fullHistory: true },
        draws: [{
          lottery: "ssq",
          issue: "2026123",
          date: "2026-12-10",
          front: [1, 2, 3, 4, 5, 6],
          back: [7],
          prizes: [{ level: 1, amount: 5000000, winners: 1 }],
          source: "中国福利彩票官网",
          sourceUrl: "https://www.cwl.gov.cn/",
        }],
      }),
    };
  };
  try {
    const draw = await fetchOfficialDraw("ssq", "2026123");
    assert.equal(requestedUrl, "./data/official-draws.json");
    assert.equal(requestedOptions.cache, "no-store");
    assert.deepEqual(draw.front, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(draw.back, [7]);
    assert.equal(draw.prizes[0].level, 1);
    assert.equal(draw.prizes[0].amount, 5000000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("大乐透：从同源官方数据文件读取奖级数据", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      draws: [{
        lottery: "dlt",
        issue: "26123",
        front: [1, 2, 3, 4, 5],
        back: [6, 7],
        prizes: [{ label: "一等奖", amount: 5000000, winners: 1 }],
      }],
    }),
  });
  try {
    const draw = await fetchOfficialDraw("dlt", "26123");
    assert.deepEqual(draw.front, [1, 2, 3, 4, 5]);
    assert.deepEqual(draw.back, [6, 7]);
    assert.equal(draw.prizes[0].label, "一等奖");
    assert.equal(draw.source, "中国体育彩票官方接口");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("未找到尚未同步或无匹配期号时返回 null", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ draws: [] }) });
  try {
    assert.equal(await fetchOfficialDraw("ssq", "2099999"), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("大乐透来源暂不可用时不误报为期号不存在", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      meta: { sourceStatus: { ssq: "ok", dlt: "暂不可用，保留已有记录并在下次调度重试" } },
      draws: [],
    }),
  });
  try {
    await assert.rejects(
      fetchOfficialDraw("dlt", "26142"),
      /大乐透官方数据源暂不可用/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("官方数据文件异常时给出明确错误", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  try {
    await assert.rejects(fetchOfficialDraw("ssq", "2026123"), /HTTP 503/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
