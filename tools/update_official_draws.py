#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fetch official SSQ/DLT draw results and prize tiers into a same-origin JSON file."""

from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import time
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

OUTPUT = Path("data/official-draws.json")
SSQ_PAGE = "https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/"
SSQ_API = "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice"
DLT_API = "https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry"
SSQ_SOURCE = "中国福利彩票官网"
DLT_SOURCE = "中国体育彩票官方接口"
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)


def make_session() -> requests.Session:
    session = requests.Session()
    retry = Retry(
        total=3,
        connect=3,
        read=3,
        backoff_factor=1,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=frozenset(["GET"]),
    )
    adapter = HTTPAdapter(max_retries=retry)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    session.headers.update({
        "User-Agent": USER_AGENT,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    })
    return session


def parse_money(value):
    if value is None:
        return None
    raw = str(value).strip()
    if raw in ("", "_", "-", "*", "—"):
        return None
    raw = raw.replace(",", "").replace("￥", "").replace("¥", "").replace("元", "").strip()
    try:
        amount = Decimal(raw)
    except InvalidOperation:
        return None
    if not amount.is_finite() or amount < 0:
        return None
    return int(amount) if amount == amount.to_integral_value() else float(amount)


def parse_ssq_item(item: dict) -> dict:
    issue = str(item.get("code") or "").strip()
    reds = sorted(int(value) for value in re.split(r"[,，\s]+", str(item.get("red") or "")) if value)
    blue = int(item.get("blue") or 0)
    if not re.fullmatch(r"\d{7}", issue):
        raise ValueError("双色球期号无效：" + repr(issue))
    if len(reds) != 6 or len(set(reds)) != 6 or any(n < 1 or n > 33 for n in reds):
        raise ValueError("双色球红球无效：" + issue)
    if blue < 1 or blue > 16:
        raise ValueError("双色球蓝球无效：" + issue)
    raw_prizes = item.get("prizegrades")
    if raw_prizes is not None and not isinstance(raw_prizes, list):
        raise ValueError("双色球奖级字段格式异常：" + issue)
    prizes = []
    for prize in raw_prizes or []:
        try:
            level = int(prize.get("type"))
        except (TypeError, ValueError):
            continue
        if 1 <= level <= 6:
            prizes.append({
                "level": level,
                "amount": parse_money(prize.get("typemoney")),
                "winners": parse_money(prize.get("typenum")),
            })
    return {
        "lottery": "ssq",
        "issue": issue,
        "date": item.get("date") or None,
        "front": reds,
        "back": [blue],
        "prizes": prizes,
        "source": SSQ_SOURCE,
        "sourceUrl": "https://www.cwl.gov.cn/",
    }


def parse_dlt_item(item: dict) -> dict:
    issue = str(item.get("lotteryDrawNum") or item.get("issue") or "").strip()
    result = str(item.get("lotteryUnsortDrawresult") or item.get("lotteryDrawResult") or "").strip()
    values = [int(value) for value in re.split(r"[\s,，+]+", result) if value]
    if not re.fullmatch(r"\d{5,6}", issue):
        raise ValueError("大乐透期号无效：" + repr(issue))
    if len(values) != 7:
        raise ValueError("大乐透开奖号码格式异常：" + issue)
    front = sorted(values[:5])
    back = sorted(values[5:])
    if len(set(front)) != 5 or any(n < 1 or n > 35 for n in front):
        raise ValueError("大乐透前区号码无效：" + issue)
    if len(set(back)) != 2 or any(n < 1 or n > 12 for n in back):
        raise ValueError("大乐透后区号码无效：" + issue)
    raw_prizes = item.get("prizeLevelList")
    if raw_prizes is not None and not isinstance(raw_prizes, list):
        raise ValueError("大乐透奖级字段格式异常：" + issue)
    prizes = []
    for prize in raw_prizes or []:
        label = str(prize.get("prizeLevel") or "").strip()
        if not label:
            continue
        prizes.append({
            "label": label,
            "amount": parse_money(prize.get("stakeAmountFormat") or prize.get("stakeAmount")),
            "winners": parse_money(prize.get("stakeCount")),
        })
    return {
        "lottery": "dlt",
        "issue": issue,
        "date": item.get("lotteryDrawTime") or item.get("lotterySaleEndtime") or None,
        "front": front,
        "back": back,
        "prizes": prizes,
        "source": DLT_SOURCE,
        "sourceUrl": "https://www.lottery.gov.cn/",
    }


def request_json(session: requests.Session, url: str, *, params=None, referer=None) -> dict:
    headers = {"Referer": referer} if referer else None
    response = session.get(url, params=params, headers=headers, timeout=30)
    response.raise_for_status()
    try:
        payload = response.json()
    except ValueError as exc:
        preview = response.text[:160].replace("\n", " ")
        raise RuntimeError("官方接口未返回 JSON：" + preview) from exc
    if not isinstance(payload, dict):
        raise RuntimeError("官方接口返回的数据结构不是对象")
    return payload


def fetch_ssq(session: requests.Session, full_history: bool) -> list[dict]:
    # 直接请求福彩官网公开 JSON 接口，不先访问开奖 HTML 页面；
    # 有些云端运行环境访问页面会被拒绝，但 API 本身可能允许公开查询。
    batch_size = 100 if full_history else 30
    max_pages = 100 if full_history else 1
    output = []
    seen_pages = set()
    issue_start = ""
    for _page_no in range(1, max_pages + 1):
        params = {
            "name": "ssq",
            "issueCount": str(batch_size),
        }
        if issue_start:
            params["issueStart"] = issue_start
        payload = request_json(
            session,
            SSQ_API,
            params=params,
            referer="https://www.cwl.gov.cn/",
        )
        rows = payload.get("result")
        if not isinstance(rows, list):
            raise RuntimeError("福彩官网接口未返回 result 列表：" + str(payload.get("message")))
        if not rows:
            break
        signature = tuple(str(row.get("code") or "") for row in rows)
        if signature in seen_pages:
            raise RuntimeError("福彩官网分页重复，停止写入以避免误判为完整历史")
        seen_pages.add(signature)
        output.extend(parse_ssq_item(row) for row in rows)
        if len(rows) < batch_size:
            break
        next_start = str(rows[-1].get("code") or "")
        if not next_start or next_start == issue_start:
            raise RuntimeError("福彩官网分页游标无效，停止写入以避免遗漏")
        issue_start = next_start
        time.sleep(0.3)
    else:
        raise RuntimeError("福彩官网分页超过安全上限，未确认完整历史")
    if not output:
        raise RuntimeError("福彩官网未返回任何双色球开奖记录")
    return output

def fetch_dlt(session: requests.Session, full_history: bool) -> list[dict]:
    page_size = 100 if full_history else 30
    max_pages = 100 if full_history else 1
    output = []
    seen_pages = set()
    for page_no in range(1, max_pages + 1):
        payload = request_json(
            session,
            DLT_API,
            params={
                "gameNo": "85",
                "provinceId": "0",
                "pageSize": str(page_size),
                "isVerify": "1",
                "pageNo": str(page_no),
            },
            referer="https://www.lottery.gov.cn/",
        )
        value = payload.get("value") or {}
        rows = value.get("list") if isinstance(value, dict) else None
        if not isinstance(rows, list):
            raise RuntimeError("体彩官网接口未返回 value.list 列表")
        if not rows:
            break
        signature = tuple(str(row.get("lotteryDrawNum") or "") for row in rows)
        if signature in seen_pages:
            raise RuntimeError("体彩官网分页重复，停止写入以避免误判为完整历史")
        seen_pages.add(signature)
        output.extend(parse_dlt_item(row) for row in rows)
        if len(rows) < page_size:
            break
        time.sleep(0.15)
    else:
        raise RuntimeError("体彩官网分页超过安全上限，未确认完整历史")
    if not output:
        raise RuntimeError("体彩官网未返回任何大乐透开奖记录")
    return output


def load_existing(path: Path) -> dict:
    if not path.exists():
        return {"meta": {}, "draws": []}
    document = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(document, dict) or not isinstance(document.get("draws"), list):
        raise ValueError("现有 official-draws.json 格式异常，已停止覆盖")
    document.setdefault("meta", {})
    return document


def atomic_write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", delete=False, dir=str(path.parent),
        prefix=path.name + ".", suffix=".tmp"
    ) as handle:
        handle.write(content)
        temporary = Path(handle.name)
    os.replace(temporary, path)


def run(path: Path = OUTPUT) -> int:
    existing = load_existing(path)
    full_history = not bool(existing.get("meta", {}).get("fullHistory"))
    print("首次完整采集官方历史数据" if full_history else "增量检查最近 30 期官方数据")
    session = make_session()
    ssq = fetch_ssq(session, full_history)
    dlt = fetch_dlt(session, full_history)
    fresh = ssq + dlt

    by_key = {}
    for draw in existing["draws"]:
        if isinstance(draw, dict) and draw.get("lottery") and draw.get("issue"):
            by_key[(str(draw["lottery"]), str(draw["issue"]))] = draw
    for draw in fresh:
        by_key[(draw["lottery"], draw["issue"])] = draw

    merged = sorted(
        by_key.values(),
        key=lambda draw: (str(draw["lottery"]), str(draw["issue"])),
    )
    old_draws = existing["draws"]
    if merged == old_draws and existing.get("meta", {}).get("fullHistory") == full_history:
        print("no_update: official records unchanged (" + str(len(merged)) + " records)")
        return 0

    coverage = {}
    for lottery in ("ssq", "dlt"):
        issues = [str(item["issue"]) for item in merged if item.get("lottery") == lottery]
        coverage[lottery] = {
            "count": len(issues),
            "fromIssue": min(issues) if issues else None,
            "toIssue": max(issues) if issues else None,
        }

    document = {
        "meta": {
            "source": "中国福利彩票官网 + 中国体育彩票官方接口",
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "fullHistory": True,
            "coverage": coverage,
        },
        "draws": merged,
    }
    atomic_write(path, json.dumps(document, ensure_ascii=False, separators=(",", ":")))
    print("updated: " + str(len(merged)) + " official records; SSQ=" + str(len(ssq)) + ", DLT=" + str(len(dlt)))
    print("coverage: " + json.dumps(coverage, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(run())
    except Exception as exc:
        print("official_data_update_failed: " + str(exc), file=sys.stderr)
        sys.exit(1)
