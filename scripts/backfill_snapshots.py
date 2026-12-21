#!/usr/bin/env python3
"""One-off: backfill snapshots/<season>/gwNN.json for past gameweeks by summing per-GW rows from merged_gw.csv.
Usage: python3 scripts/backfill_snapshots.py [season=2026-27]. Skips snapshots that already exist."""
import csv, io, json, os, sys, urllib.request, datetime
season = sys.argv[1] if len(sys.argv) > 1 else "2026-27"
raw = urllib.request.urlopen(f"https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data/{season}/gws/merged_gw.csv").read().decode("utf-8")
rows = list(csv.DictReader(io.StringIO(raw)))
meta = {p["id"]: p for p in json.load(open("data.json"))["players"]}
STATS = ["goals_scored","assists","expected_goals","expected_assists","tackles","clearances_blocks_interceptions",
 "recoveries","defensive_contribution","clean_sheets","saves","bonus","creativity","threat","influence"]
d = os.path.join("snapshots", season); os.makedirs(d, exist_ok=True)
tot = {}  # element -> [minutes, stats...]
for gw in range(1, max(int(r["round"]) for r in rows) + 1):
    for r in rows:
        if int(r["round"]) != gw: continue
        t = tot.setdefault(int(r["element"]), [0.0] * (1 + len(STATS)))
        t[0] += float(r["minutes"])
        for i, k in enumerate(STATS): t[i + 1] += float(r[k] or 0)
    path = os.path.join(d, f"gw{gw:02d}.json")
    if os.path.exists(path): continue
    snap = {"season": season, "gw": gw, "updated": datetime.date.today().isoformat(), "backfilled": True,
            "cols": ["id", "pos", "team", "min"] + STATS,
            "rows": [[i, meta[i]["p"], meta[i]["t"], int(v[0])] + [round(x, 2) for x in v[1:]] for i, v in sorted(tot.items()) if i in meta]}
    json.dump(snap, open(path, "w"), separators=(",", ":")); print("wrote", path)
idx = sorted(f[:-5] for f in os.listdir(d) if f.startswith("gw") and f.endswith(".json"))
json.dump({"season": season, "snapshots": idx}, open(os.path.join(d, "index.json"), "w"))
