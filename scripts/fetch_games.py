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
MAX_PAGES = 150
JST = timezone(timedelta(hours=9))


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


HARDS = {"1_HAC": 1, "05_BEE": 2}
PKG_SFORMS = {"HAC_DOWNLOADABLE": 1, "HAC_CARD": 1, "BEE_DOWNLOADABLE": 2, "BEE_CARD": 2}
IMG_CDN = "https://img-eshop.cdn.nintendo.net/i/{}.jpg"


def hardware(it):
    return HARDS.get(s(it.get("hard")), 0)


def is_package(it):
    """sform_n が「パッケージ版」「パッケージ版／ダウンロード版」などならパッケージあり。"""
    if "パッケージ" in s(it.get("sform_n")):
        return True
    return s(it.get("sform")) in PKG_SFORMS


def norm_date(v):
    t = s(v).strip()
    m = re.match(r"(\d{4})[./\-年](\d{1,2})[./\-月](\d{1,2})", t)
    if m and m.group(1) != "1900":
        return f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    return ""


def image(it):
    for k in ("iurl", "siurl"):
        v = s(it.get(k)).strip()
        if not v:
            continue
        if v.startswith("//"):
            return "https:" + v
        if v.startswith("http"):
            return v
        if re.fullmatch(r"[0-9a-f]{32,64}", v):
            return IMG_CDN.format(v)
    return ""


def to_game(it, hw):
    gid = s(it.get("id")).strip()
    url = s(it.get("url")).strip()
    nsuid = s(it.get("nsuid")).strip()
    if not url and nsuid:
        url = f"https://store-jp.nintendo.com/item/software/D{nsuid}"
    if url.startswith("/"):
        url = "https://www.nintendo.com" + url
    return {
        "id": gid,
        "title": re.sub(r"\s+", " ", s(it.get("title")).replace("\u3000", " ")).strip(),
        "kana": s(it.get("titlek")).strip(),
        "hw": hw,
        "date": norm_date(it.get("sdate")),
        "maker": s(it.get("maker")).strip(),
        "genre": s(it.get("genre")).strip(),
        "img": image(it),
        "url": url,
    }


def paginate(params, label):
    got, page, total = [], 1, 0
    while page <= MAX_PAGES:
        items, total = items_of(get({**params, "limit": LIMIT, "page": page}))
        got += items
        if not items or len(got) >= total:
            break
        page += 1
        time.sleep(1.0)
    print(f"{label}: {len(got)} / {total}")
    return got, total


def fetch_all():
    """機種ごとに取得。パッケージ版の絞り込み指定が効けばそれを使い、効かなければ全件から選ぶ。"""
    raw, tried = [], []
    for hard in HARDS:
        base = {"opt_sshow": 1, "opt_hard[]": hard, "sort": "sodate desc"}
        sforms = [k for k, v in PKG_SFORMS.items() if v == HARDS[hard]]
        filtered = {**base, "opt_sform[]": sforms}
        ok = False
        try:
            head, total = items_of(get({**filtered, "limit": 50, "page": 1}))
            share = sum(is_package(x) for x in head) / len(head) if head else 0
            ok = bool(head) and share >= 0.9
            tried.append({"hard": hard, "sform_filter_total": total, "package_share": round(share, 2)})
        except Exception as e:  # noqa: BLE001
            tried.append({"hard": hard, "sform_filter_error": str(e)})
        time.sleep(1.0)
        got, total = paginate(filtered if ok else base, f"{hard} ({'sform filter' if ok else 'all'})")
        tried.append({"hard": hard, "mode": "sform" if ok else "all", "count": len(got), "total": total})
        raw += got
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
    # 同じ機種・同じタイトルの重複（公式データ内の紹介用エントリ「_2」「-2」など）は1件にまとめる
    pkg.sort(key=lambda g: (bool(re.search(r"[_-]\d+$", g["id"])), not g["img"].startswith(IMG_CDN[:30])))
    uniq, seen_t = [], set()
    for g in pkg:
        k = (g["hw"], re.sub(r"\s+", "", g["title"]))
        if k in seen_t:
            continue
        seen_t.add(k)
        uniq.append(g)
    pkg = uniq
    # パッケージ判定が一件も効かない場合は、空にしないよう全件を使う（debug.json で要調整）
    use = pkg if pkg else [g for g, _ in cands]

    old = {}
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            old = {g["id"]: g for g in json.load(f).get("items", [])}
    today = datetime.now(JST).strftime("%Y-%m-%d")
    first_run = not old
    keep = {g["id"] for g in use}
    titles = {(g["hw"], re.sub(r"\s+", "", g["title"])) for g in use}
    # 今回まとめた重複エントリは過去データからも消す
    merged = {k: v for k, v in old.items()
              if k in keep or (v.get("hw"), re.sub(r"\s+", "", v.get("title", ""))) not in titles}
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
