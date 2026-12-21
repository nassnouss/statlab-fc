#!/usr/bin/env python3
"""Build data.json (The Stat Sheet) from the vaastav/Fantasy-Premier-League CSV mirror.
Usage: python3 scripts/build_data.py [season=2026-27]   (run weekly)"""
import csv, io, json, os, sys, urllib.request, datetime
season = sys.argv[1] if len(sys.argv) > 1 else "2026-27"
B = f"https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data/{season}/"
def get(f):
    return list(csv.DictReader(io.StringIO(urllib.request.urlopen(B + f).read().decode("utf-8"))))
players, teams, fixtures = get("players_raw.csv"), get("teams.csv"), get("fixtures.csv")
# last fully finished gameweek (every fixture of that event finished); partial GWs are not snapshotted
by_gw = {}
for f in fixtures:
    if f["event"]: by_gw.setdefault(int(f["event"]), []).append(f["finished"] == "True")
done = [g for g, fs in sorted(by_gw.items()) if all(fs)]
last_gw = max(done) if done else 0
# kit colours: [main, text-on-main-is-dark?]
KIT = {"ARS":"#E2332F","AVL":"#7B1E3A","BOU":"#D4202B","BRE":"#E4392B","BHA":"#2B6FD6","CHE":"#1E4FBF","COV":"#6FB6E8","CRY":"#1B4EA3",
"EVE":"#2A5BC0","FUL":"#E8E8E8","HUL":"#F2A900","IPS":"#2C6FD1","LEE":"#F3E13C","LIV":"#D4202B","MCI":"#7DB8E8","MUN":"#D52B1E",
"NEW":"#E8E8E8","NFO":"#C8102E","TOT":"#E6EAF2","SUN":"#E4202E"}
tm = {int(t["id"]): {"s": t["short_name"], "n": t["name"], "c": KIT.get(t["short_name"], "#888888")} for t in teams}
STATS = ["goals_scored","assists","expected_goals","expected_assists","tackles","clearances_blocks_interceptions",
 "recoveries","defensive_contribution","clean_sheets","saves","bonus","creativity","threat","influence"]
out = []
for p in players:
    m = int(p["minutes"])
    if p.get("removed") == "True": continue
    out.append({"id": int(p["id"]), "n": p["web_name"], "fn": p["first_name"], "ln": p["second_name"],
      "t": tm[int(p["team"])]["s"], "p": int(p["element_type"]), "m": m,
      "s": {k: float(p[k]) for k in STATS}})
maxm = max(p["m"] for p in out)
doc = {"season": season, "gw": last_gw, "updated": datetime.date.today().isoformat(),
       "source": "Fantasy Premier League via vaastav/Fantasy-Premier-League", "teams": {v["s"]: v for v in tm.values()}, "players": out}
json.dump(doc, open("data.json", "w"), separators=(",", ":"), ensure_ascii=False)
print(len(out), "players, GW", doc["gw"])
# Weekly snapshot for Oracle/Scout grading: cumulative season totals as of the end of GW n.
# A grading window is the difference between two snapshots. Written once per GW, never overwritten.
if last_gw:
    d = os.path.join("snapshots", season); os.makedirs(d, exist_ok=True)
    path = os.path.join(d, f"gw{last_gw:02d}.json")
    if os.path.exists(path):
        print("snapshot exists, skipped:", path)
    else:
        snap = {"season": season, "gw": last_gw, "updated": doc["updated"], "cols": ["id", "pos", "team", "min"] + STATS,
                "rows": [[p["id"], p["p"], p["t"], p["m"]] + [p["s"][k] for k in STATS] for p in out]}
        json.dump(snap, open(path, "w"), separators=(",", ":"))
        idx = sorted(f[:-5] for f in os.listdir(d) if f.startswith("gw") and f.endswith(".json"))
        json.dump({"season": season, "snapshots": idx}, open(os.path.join(d, "index.json"), "w"))
        print("wrote", path)
