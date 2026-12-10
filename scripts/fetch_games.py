#!/usr/bin/env python3
"""任天堂公式サイトのソフト検索データから、Switch / Switch 2 のパッケージ版ソフト一覧を作る。

GitHub Actions から週1回実行される。標準ライブラリだけで動く。
- 既存の data/games.json とマージし、取得できなくなったソフトも残す
- 新しく見つかったソフトには added（追加日）を付ける（ページで「新着」表示）
- 取得データの形を確認するため data/debug.json に統計とサンプルを書き出す
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "games.json")
DEBUG = os.path.join(ROOT, "data", "debug.json")
API = "https://search.nintendo.jp/nintendo_soft/search.json"
UA = "switch-soft-collection/1.0 (personal collection tracker; weekly)"
LIMIT = 300
MAX_PAGES = 80
JST = timezone(timedelta(hours=9))

PKG_PATTERNS = [
    re.compile(r"HAC-?P-?[A-Z0-9]{4,5}", re.I),
    re.compile(r"BEE-?P-?[A-Z0-9]{4,5}", re.I),
    re.compile(r"PKG|パッケージ|package", re.I),
]


def get(params):
    url = API + "?" + urllib.parse.urlencode(params, doseq=True)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def items_of(data):
    """レスポンスの形が多少違っても items と総数を取り出す。"""
    res = data.get("result", data) if isinstance(data, dict) else {}
    items = res.get("items") or data.get("items") or []
    total = res.get("total") or data.get("total") or res.get("count") or 0
    return items, int(total or 0)


def s(v):
    if isinstance(v, list):
        return " ".join(s(x) for x in v)
    return "" if v is None else str(v)


def hardware(it):
    text = " ".join(s(it.get(k)) for k in ("hard", "hards", "hw", "platform", "icode", "id"))
    if re.search(r"BEE|switch\s*2|switch2", text, re.I):
        return 2
    if re.search(r"HAC|switch", text, re.I):
        return 1
    return 0


def is_package(it):
    for k, v in it.items():
        if k in ("title", "text", "desc", "description", "copyright"):
            continue
        t = s(v)
        if any(p.search(t) for p in PKG_PATTERNS):
            return True
    return False


def norm_date(v):
    t = s(v).strip()
    m = re.match(r"(\d{4})[./\-年](\d{1,2})[./\-月](\d{1,2})", t)
    if m:
        return f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})T", t)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    return ""


def first(it, keys):
    for k in keys:
        v = it.get(k)
        if v:
            return s(v).strip()
    return ""


def to_game(it, hw):
    gid = first(it, ("id", "icode", "nsuid", "code"))
    title = first(it, ("title", "name", "formal_name"))
    img = first(it, ("iurl", "img", "image", "imageUrl", "thumbnail", "screenshot_img_url"))
    if img and img.startswith("//"):
        img = "https:" + img
    if img and not img.startswith("http"):
        img = ""
    url = first(it, ("url", "link"))
    nsuid = first(it, ("nsuid",))
    if not url and nsuid:
        url = f"https://store-jp.nintendo.com/item/software/D{nsuid}"
    if url.startswith("/"):
        url = "https://www.nintendo.com" + url
    return {
        "id": gid,
        "title": title,
        "hw": hw,
        "date": norm_date(first(it, ("pdate", "sdate", "release_date", "releaseDate", "dsdate"))),
        "maker": first(it, ("maker", "pmaker", "publisher")),
        "genre": first(it, ("genre", "genres")),
        "img": img,
        "url": url,
    }


def fetch_all():
    """機種フィルターを試し、うまくいかなければ全件から Switch 系を選ぶ。"""
    raw, tried = [], []
    for hard in (["1_HAC"], ["1_BEE", "2_BEE", "BEE"]):
        for h in hard:
            got, page = [], 1
            while page <= MAX_PAGES:
                params = {"opt_sshow": 1, "opt_hard[]": h, "limit": LIMIT, "page": page, "sort": "sodate desc"}
                try:
                    items, total = items_of(get(params))
                except Exception as e:  # noqa: BLE001
                    print(f"[warn] hard={h} page={page}: {e}", file=sys.stderr)
                    break
                got += items
                if not items or len(got) >= total:
                    break
                page += 1
                time.sleep(1.0)
            tried.append({"hard": h, "count": len(got)})
            print(f"hard={h}: {len(got)} items")
            raw += got
            if got:
                break  # 同じ機種の別コードは試さない
    if not raw:
        print("[info] 機種フィルターで取得できなかったので全件取得します")
        page = 1
        while page <= MAX_PAGES:
            items, total = items_of(get({"opt_sshow": 1, "limit": LIMIT, "page": page}))
            raw += items
            if not items or len(raw) >= total:
                break
            page += 1
            time.sleep(1.0)
        tried.append({"hard": "(all)", "count": len(raw)})
    return raw, tried


def main():
    raw, tried = fetch_all()
    seen, cands = set(), []
    for it in raw:
        if not isinstance(it, dict):
            continue
        hw = hardware(it)
        if not hw:
            continue
        g = to_game(it, hw)
        if not g["id"] or not g["title"] or g["id"] in seen:
            continue
        seen.add(g["id"])
        cands.append((g, is_package(it)))

    pkg = [g for g, p in cands if p]
    # パッケージ判定が一件も効かない場合は、空にしないよう全件を使う（debug.json で要調整）
    use = pkg if pkg else [g for g, _ in cands]

    old = {}
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            old = {g["id"]: g for g in json.load(f).get("items", [])}
    today = datetime.now(JST).strftime("%Y-%m-%d")
    first_run = not old
    merged = dict(old)
    new_count = 0
    for g in use:
        prev = old.get(g["id"])
        g["added"] = prev.get("added", "") if prev else ("" if first_run else today)
        if not prev:
            new_count += 1
        merged[g["id"]] = {**(prev or {}), **{k: v for k, v in g.items() if v or k == "added"}}

    if not merged:
        print("[error] 1件も取得できませんでした。既存データは変更しません。", file=sys.stderr)
        sys.exit(1)

    items = sorted(merged.values(), key=lambda g: g.get("date", ""), reverse=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"updated": datetime.now(JST).isoformat(timespec="seconds"), "count": len(items), "items": items},
                  f, ensure_ascii=False, indent=0)

    keys = {}
    for it in raw[:500]:
        if isinstance(it, dict):
            for k in it:
                keys[k] = keys.get(k, 0) + 1
    with open(DEBUG, "w", encoding="utf-8") as f:
        json.dump({
            "run": datetime.now(JST).isoformat(timespec="seconds"),
            "tried": tried, "raw": len(raw), "switch_items": len(cands),
            "package_detected": len(pkg), "used": len(use), "new": new_count, "total": len(items),
            "keys": keys, "samples": [it for it in raw[:6]],
        }, f, ensure_ascii=False, indent=1)
    print(f"raw={len(raw)} switch={len(cands)} package={len(pkg)} new={new_count} total={len(items)}")


if __name__ == "__main__":
    main()
