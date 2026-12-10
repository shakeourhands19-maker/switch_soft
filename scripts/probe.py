#!/usr/bin/env python3
"""取得データの形を調べるための一時スクリプト（調査が済んだら削除する）。"""
import json, os, sys, time, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fetch_games as f

out = {}
def items(params):
    try:
        return f.items_of(f.get(params))
    except Exception as e:
        return [], f"error {e}"

for q in ["マリオカート ワールド", "ドンキーコング バナンザ", "あつまれ どうぶつの森", "スプラトゥーン3"]:
    it, total = items({"q": q, "opt_sshow": 1, "limit": 10, "page": 1})
    out["q:" + q] = {"total": total, "items": it[:4]}
    time.sleep(1)

it, total = items({"opt_sshow": 1, "limit": 1, "page": 1})
out["all_total"] = total
it, total = items({"opt_sshow": 1, "opt_hard[]": "1_HAC", "limit": 1, "page": 1})
out["hac_total"] = total

cnt = {k: collections.Counter() for k in ["hard", "sform", "sform_n", "ssitu", "cdp", "cont", "pmode", "sodate", "upgrade"]}
img = collections.Counter()
for page in range(1, 6):
    its, _ = items({"opt_sshow": 1, "limit": 300, "page": page, "sort": "sodate desc"})
    for x in its:
        for k in cnt:
            v = x.get(k)
            cnt[k][json.dumps(v, ensure_ascii=False)[:40]] += 1
        img["iurl" if x.get("iurl") else "no_iurl"] += 1
        img["siurl" if x.get("siurl") else "no_siurl"] += 1
    time.sleep(1)
out["counts"] = {k: c.most_common(25) for k, c in cnt.items()}
out["img"] = dict(img)
with open(os.path.join(f.ROOT, "data", "probe.json"), "w", encoding="utf-8") as fp:
    json.dump(out, fp, ensure_ascii=False, indent=1)
print("probe done")
