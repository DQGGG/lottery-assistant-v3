#!/usr/bin/env python3
# -*- coding: utf-8 -*-

"""同步官方/备用开奖汇总文件中的最新记录到历史分析数据集。

500.com 历史页面偶尔滞后时，以独立开奖更新工作流生成的
data/official-draws.json 作为补充来源。仅同步最新 N 期，不删除旧记录。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Allow both `python -m tools.sync_official_draws` and direct script execution.
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import update_dlt, update_ssq
OFFICIAL = ROOT / "data" / "official-draws.json"


def load_document(path: Path) -> dict:
    if not path.exists():
        raise FileNotFoundError(f"开奖汇总文件不存在：{path}")
    return json.loads(path.read_text(encoding="utf-8-sig"))


def map_draw(item: dict) -> dict:
    lottery = item.get("lottery")
    issue = str(item.get("issue") or "")
    date = item.get("date")
    front = item.get("front")
    back = item.get("back")
    if not issue.isdigit() or not isinstance(front, list) or not isinstance(back, list):
        raise ValueError(f"开奖记录结构异常：{lottery} {issue}")
    if lottery == "ssq":
        mapped = {
            "issue": issue,
            "year": int(issue[:4]),
            "date": date,
            "reds": sorted(int(x) for x in front),
            "blue": int(back[0]) if len(back) == 1 else None,
        }
        update_ssq.validate_draw(mapped)
        return mapped
    if lottery == "dlt":
        mapped = {
            "issue": issue,
            "year": update_dlt.issue_year(issue),
            "date": date,
            "front": sorted(int(x) for x in front),
            "back": sorted(int(x) for x in back),
        }
        update_dlt.validate_draw(mapped)
        return mapped
    raise ValueError(f"未知彩种：{lottery}")


def sync_one(payload: dict, lottery: str, count: int, data_path: Path) -> dict:
    meta = payload.get("meta") or {}
    status = (meta.get("sourceStatus") or {}).get(lottery)
    # Fail closed: only explicitly verified source states may update history.
    # Missing/unknown status must never let stale or unverified summary data overwrite records.
    if status not in ("ok", "ok-third-party"):
        print(f"{lottery}: 开奖来源状态未确认（{status!r}），跳过同步")
        return {"lottery": lottery, "status": "skipped-unavailable", "changed": False}

    rows = [x for x in payload.get("draws", []) if x.get("lottery") == lottery]
    rows.sort(key=lambda x: str(x.get("issue") or ""))
    rows = rows[-count:] if count > 0 else rows
    mapped = [map_draw(x) for x in rows]
    if not mapped:
        print(f"{lottery}: 汇总文件没有可同步记录")
        return {"lottery": lottery, "status": "skipped-empty", "changed": False}

    if data_path.exists():
        existing = json.loads(data_path.read_text(encoding="utf-8-sig"))
    else:
        existing = {"meta": {}, "draws": []}
    existing.setdefault("meta", {})
    existing.setdefault("draws", [])
    merge = update_ssq.merge_draws if lottery == "ssq" else update_dlt.merge_draws
    merged, added = merge(existing.get("draws", []), mapped)
    changed = merged != existing.get("draws", [])
    if not changed:
        print(f"{lottery}: no_update (latest={mapped[-1]['issue']})")
        return {"lottery": lottery, "status": "unchanged", "changed": False}

    existing["draws"] = merged
    latest_source = rows[-1].get("source") or "official-draws.json"
    writer = update_ssq.write_outputs if lottery == "ssq" else update_dlt.write_outputs
    writer(data_path, existing, f"{latest_source}（同步自 official-draws.json）")
    print(f"{lottery}: synced {len(mapped)} records; added {len(added)}; latest={mapped[-1]['issue']}")
    return {"lottery": lottery, "status": "updated", "changed": True, "added": len(added), "latest": mapped[-1]["issue"]}


def run(official_path: Path = OFFICIAL, ssq_path: Path = ROOT / "data" / "draws.json",
        dlt_path: Path = ROOT / "data" / "dlt-draws.json", count: int = 30) -> int:
    payload = load_document(official_path)
    results = [
        sync_one(payload, "ssq", count, ssq_path),
        sync_one(payload, "dlt", count, dlt_path),
    ]
    if all(result["status"] == "skipped-empty" for result in results):
        print("ERROR: 没有可同步的开奖记录", file=sys.stderr)
        return 2
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--official", type=Path, default=OFFICIAL)
    parser.add_argument("--ssq", type=Path, default=ROOT / "data" / "draws.json")
    parser.add_argument("--dlt", type=Path, default=ROOT / "data" / "dlt-draws.json")
    parser.add_argument("--count", type=int, default=30)
    args = parser.parse_args()
    return run(args.official, args.ssq, args.dlt, args.count)


if __name__ == "__main__":
    raise SystemExit(main())
