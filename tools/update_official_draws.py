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
        status_forcelist=(429, 500, 502, 503, 504, 567),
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
        "officialUrl": "https://www.cwl.gov.cn/",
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
        "officialUrl": "https://www.lottery.gov.cn/",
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


def parse_ssq_text_line(line: str) -> dict:
    fields = line.strip().split()
    if not fields:
        return None
    if len(fields) < 29:
        raise ValueError("乐彩网双色球记录字段不足：" + line[:100])
    issue, draw_date = fields[0], fields[1]
    if not re.fullmatch(r"\d{7}", issue):
        raise ValueError("乐彩网双色球期号无效：" + issue)
    reds = sorted(int(value) for value in fields[2:8])
    blue = int(fields[8])
    if len(set(reds)) != 6 or any(n < 1 or n > 33 for n in reds) or not 1 <= blue <= 16:
        raise ValueError("乐彩网双色球号码无效：" + issue)
    prizes = []
    # 早期历史行整组奖级统计均为 0，表示源文件未收录奖级数据，不把它误记为零奖金。
    prize_pairs = [(parse_money(fields[15 + level * 2]), parse_money(fields[16 + level * 2])) for level in range(1, 7)]
    missing_prize_stats = all(winners == 0 and amount == 0 for winners, amount in prize_pairs)
    for level, (winners, amount) in enumerate(prize_pairs, start=1):
        prizes.append({"level": level, "amount": None if missing_prize_stats else amount, "winners": None if missing_prize_stats else winners})
    return {
        "lottery": "ssq", "issue": issue, "date": draw_date,
        "front": reds, "back": [blue], "prizes": prizes,
        "source": "乐彩网第三方数据",
        "sourceUrl": "https://data.17500.cn/ssq_asc.txt",
        "officialUrl": "https://www.cwl.gov.cn/",
    }


def fetch_ssq_third_party(session: requests.Session) -> list[dict]:
    response = session.get(
        "https://data.17500.cn/ssq_asc.txt",
        headers={"Referer": "https://ssq.17500.cn/"}, timeout=45
    )
    response.raise_for_status()
    response.encoding = "utf-8"
    output = [parse_ssq_text_line(line) for line in response.text.splitlines() if line.strip()]
    output = [item for item in output if item is not None]
    if not output:
        raise RuntimeError("乐彩网双色球历史文件为空")
    issues = [item["issue"] for item in output]
    if len(issues) != len(set(issues)):
        raise RuntimeError("乐彩网双色球历史文件存在重复期号，停止写入")
    if len(output) < 1000:
        raise RuntimeError("乐彩网双色球历史记录数量异常，拒绝覆盖现有数据")
    return output


def fetch_ssq(session: requests.Session, full_history: bool) -> list[dict]:
    # 先尝试中国福彩网公开接口；官方源失败时才回退到乐彩网公开历史文本。
    page_size = 100 if full_history else 30
    max_pages = 100 if full_history else 1
    output = []
    seen_pages = set()
    try:
        for page_no in range(1, max_pages + 1):
            payload = request_json(
                session, SSQ_API,
                params={"name": "ssq", "pageNo": str(page_no),
                        "pageSize": str(page_size), "systemType": "PC"},
                referer=SSQ_PAGE,
            )
            rows = payload.get("result")
            if not isinstance(rows, list):
                raise RuntimeError("福彩官网接口未返回 result 列表")
            if not rows:
                break
            signature = tuple(str(row.get("code") or "") for row in rows)
            if signature in seen_pages:
                raise RuntimeError("福彩官网分页重复，停止写入以避免误判为完整历史")
            seen_pages.add(signature)
            output.extend(parse_ssq_item(row) for row in rows)
            if len(rows) < page_size:
                break
            time.sleep(0.15)
        else:
            raise RuntimeError("福彩官网分页超过安全上限，未确认完整历史")
        if not output:
            raise RuntimeError("福彩官网未返回任何双色球开奖记录")
        if full_history and len(output) < 1000:
            raise RuntimeError("福彩官网返回的双色球历史记录不足，改用第三方完整历史备用源")
        issues = [item["issue"] for item in output]
        if len(issues) != len(set(issues)):
            raise RuntimeError("福彩官网双色球记录存在重复期号，停止写入")
        return output
    except Exception as official_error:
        print("WARNING: 双色球官方接口不可用，尝试乐彩网第三方备用数据：" + str(official_error), file=sys.stderr)
        try:
            return fetch_ssq_third_party(session)
        except Exception as fallback_error:
            raise RuntimeError(
                "双色球官方接口和第三方备用源均不可用；官方错误：" +
                str(official_error) + "；备用源错误：" + str(fallback_error)
            ) from fallback_error

def parse_dlt_text_line(line: str) -> dict:
    fields = line.strip().split()
    if not fields:
        return None
    if len(fields) < 32:
        raise ValueError("乐彩网大乐透记录字段不足：" + line[:100])
    issue, draw_date = fields[0], fields[1]
    if not re.fullmatch(r"\d{5,6}", issue):
        raise ValueError("乐彩网大乐透期号无效：" + issue)
    front = sorted(int(value) for value in fields[2:7])
    back = sorted(int(value) for value in fields[7:9])
    if len(set(front)) != 5 or any(n < 1 or n > 35 for n in front):
        raise ValueError("乐彩网大乐透前区号码无效：" + issue)
    if len(set(back)) != 2 or any(n < 1 or n > 12 for n in back):
        raise ValueError("乐彩网大乐透后区号码无效：" + issue)
    # 26014 期起执行七奖级新规则；此前历史记录按九奖级旧规则解析。
    tier_count = 7 if int(issue) >= 26014 else 9
    labels = ["一等奖", "二等奖", "三等奖", "四等奖", "五等奖", "六等奖", "七等奖", "八等奖", "九等奖"]
    if len(fields) < 18 + tier_count * 2:
        raise ValueError("乐彩网大乐透奖级字段不足：" + issue)
    prizes = []
    for index, label in enumerate(labels[:tier_count]):
        winners = parse_money(fields[18 + index * 2])
        amount = parse_money(fields[19 + index * 2])
        prizes.append({"label": label, "amount": amount, "winners": winners})
    return {
        "lottery": "dlt", "issue": issue, "date": draw_date,
        "front": front, "back": back, "prizes": prizes,
        "source": "乐彩网第三方数据",
        "sourceUrl": "https://data.17500.cn/dlt_asc.txt",
        "officialUrl": "https://www.lottery.gov.cn/",
    }


def fetch_dlt_third_party(session: requests.Session) -> list[dict]:
    response = session.get(
        "https://data.17500.cn/dlt_asc.txt",
        headers={"Referer": "https://www.17500.cn/"}, timeout=45
    )
    response.raise_for_status()
    response.encoding = "utf-8"
    output = [parse_dlt_text_line(line) for line in response.text.splitlines() if line.strip()]
    output = [item for item in output if item is not None]
    if not output:
        raise RuntimeError("乐彩网大乐透历史文件为空")
    issues = [item["issue"] for item in output]
    if len(issues) != len(set(issues)):
        raise RuntimeError("乐彩网大乐透历史文件存在重复期号，停止写入")
    if len(output) < 1000:
        raise RuntimeError("乐彩网大乐透历史记录数量异常，拒绝覆盖现有数据")
    return output


def fetch_dlt(session: requests.Session, full_history: bool) -> list[dict]:
    page_size = 100 if full_history else 30
    max_pages = 100 if full_history else 1
    output = []
    seen_pages = set()
    try:
        for page_no in range(1, max_pages + 1):
            payload = request_json(
                session, DLT_API,
                params={"gameNo": "85", "provinceId": "0", "pageSize": str(page_size),
                        "isVerify": "1", "pageNo": str(page_no)},
                referer="https://m.lottery.gov.cn/",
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
    except Exception as official_error:
        print("WARNING: 大乐透官方接口不可用，尝试乐彩网第三方备用数据：" + str(official_error), file=sys.stderr)
        try:
            return fetch_dlt_third_party(session)
        except Exception as fallback_error:
            raise RuntimeError("大乐透官方接口和第三方备用源均不可用；官方错误：" + str(official_error) + "；备用源错误：" + str(fallback_error)) from fallback_error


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
    print("尝试完整历史采集" if full_history else "增量检查最近 30 期数据")
    session = make_session()

    # 两个彩种独立采集：任一彩种的主源和备用源同时失败，也不阻断另一彩种更新。
    ssq_error = None
    try:
        ssq = fetch_ssq(session, full_history)
    except Exception as exc:
        ssq = []
        ssq_error = str(exc)
        print("WARNING: 双色球数据源暂不可用，保留现有双色球数据：" + ssq_error, file=sys.stderr)

    dlt_error = None
    try:
        dlt = fetch_dlt(session, full_history)
    except Exception as exc:
        dlt = []
        dlt_error = str(exc)
        print("WARNING: 大乐透数据源暂不可用，保留现有大乐透数据：" + dlt_error, file=sys.stderr)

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
    completed_full_history = bool(existing.get("meta", {}).get("fullHistory")) or bool(
        full_history and len(ssq) >= 1000 and len(dlt) >= 1000 and ssq_error is None and dlt_error is None
    )
    coverage = {}
    for lottery in ("ssq", "dlt"):
        issues = [str(item["issue"]) for item in merged if item.get("lottery") == lottery]
        coverage[lottery] = {
            "count": len(issues),
            "fromIssue": min(issues) if issues else None,
            "toIssue": max(issues) if issues else None,
        }

    ssq_source = ssq[-1].get("source") if ssq else None
    dlt_source = dlt[-1].get("source") if dlt else None
    unavailable_status = "暂不可用，保留已有记录并在下次调度重试"

    def resolve_source_status(source: str | None, error: str | None) -> str:
        if error is not None or source is None:
            return unavailable_status
        return "ok-third-party" if source == "乐彩网第三方数据" else "ok"

    ssq_status = resolve_source_status(ssq_source, ssq_error)
    dlt_status = resolve_source_status(dlt_source, dlt_error)
    next_source_status = {"ssq": ssq_status, "dlt": dlt_status}
    old_meta = existing.get("meta", {})
    if (
        merged == existing["draws"]
        and old_meta.get("fullHistory") == completed_full_history
        and old_meta.get("sourceStatus") == next_source_status
    ):
        print("no_update: source records unchanged (" + str(len(merged)) + " records)")
        return 1 if ssq_error or dlt_error else 0

    document = {
        "meta": {
            "source": "双色球：" + ("中国福利彩票官网" if ssq_status == "ok" else "乐彩网第三方备用数据" if ssq_status == "ok-third-party" else "数据源暂不可用") + "；大乐透：" + ("中国体育彩票官方接口" if dlt_status == "ok" else "乐彩网第三方备用数据" if dlt_status == "ok-third-party" else "数据源暂不可用"),
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "fullHistory": completed_full_history,
            "sourceNotice": "双色球优先使用中国福利彩票官网，官方源不可用时使用乐彩网第三方备用数据；大乐透优先使用中国体育彩票官方接口，官方源不可用时使用乐彩网第三方备用数据。第三方数据仅供参考，最终以对应彩票官方公告为准。",
            "sourceStatus": next_source_status,
            "coverage": coverage,
        },
        "draws": merged,
    }
    serialized = json.dumps(document, ensure_ascii=False, separators=(",", ":"))
    if path.exists() and path.read_text(encoding="utf-8-sig") == serialized:
        print("no_update: source records unchanged (" + str(len(merged)) + " records)")
        return 1 if ssq_error or dlt_error else 0
    atomic_write(path, serialized)
    print("updated: " + str(len(merged)) + " draw records; SSQ=" + str(len(ssq)) + ", DLT=" + str(len(dlt)))
    print("coverage: " + json.dumps(coverage, ensure_ascii=False))
    if ssq_error or dlt_error:
        failed = []
        if ssq_error:
            failed.append("双色球")
        if dlt_error:
            failed.append("大乐透")
        print("partial_success: " + "、".join(failed) + "数据源暂不可用；已保留已有记录并将在下次调度重试")
        return 1
    return 0

if __name__ == "__main__":
    try:
        sys.exit(run())
    except Exception as exc:
        print("official_data_update_failed: " + str(exc), file=sys.stderr)
        sys.exit(1)
