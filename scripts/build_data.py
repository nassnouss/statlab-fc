#!/usr/bin/env python3
"""Build data.json (The Stat Sheet) + matchweek snapshots from the official FPL API (free, hobby use).
The vaastav CSV mirror lagged weeks behind, so totals are summed from per-matchweek /event/N/live/ data instead.
Usage: python3 scripts/build_data.py [season=2026-27]   (run weekly; fills any missing finished matchweeks)"""
import json, os, sys, time, urllib.request, datetime
from concurrent.futures import ThreadPoolExecutor
season = sys.argv[1] if len(sys.argv) > 1 else "2026-27"
API = "https://fantasy.premierleague.com/api/"
def get(path):
    for i in range(4):
        try:
            req = urllib.request.Request(API + path, headers={"User-Agent": "statlab-fc/1.0"})
            return json.load(urllib.request.urlopen(req, timeout=60))
        except Exception as e:
            if i == 3: raise
            time.sleep(2 * (i + 1))
boot = get("bootstrap-static/")
players, teams = boot["elements"], boot["teams"]
# last fully finished matchweek (the API's own "finished" flag); the in-progress matchweek is never snapshotted
fin = [e["id"] for e in boot["events"] if e["finished"]]
last_gw = max(fin) if fin else 0
# kit colours: [main, text-on-main-is-dark?]
KIT = {"ARS":"#E2332F","AVL":"#7B1E3A","BOU":"#D4202B","BRE":"#E4392B","BHA":"#2B6FD6","CHE":"#1E4FBF","COV":"#6FB6E8","CRY":"#1B4EA3",
"EVE":"#2A5BC0","FUL":"#E8E8E8","HUL":"#F2A900","IPS":"#2C6FD1","LEE":"#F3E13C","LIV":"#D4202B","MCI":"#7DB8E8","MUN":"#D52B1E",
"NEW":"#E8E8E8","NFO":"#C8102E","TOT":"#E6EAF2","SUN":"#E4202E"}
tm = {int(t["id"]): {"s": t["short_name"], "n": t["name"], "c": KIT.get(t["short_name"], "#888888")} for t in teams}
STATS = ["goals_scored","assists","expected_goals","expected_assists","tackles","clearances_blocks_interceptions",
 "recoveries","defensive_contribution","clean_sheets","saves","bonus","creativity","threat","influence"]
# cumulative season totals as of the end of each finished matchweek, summed from per-matchweek live data
tot, cum = {}, {}
for gw in range(1, last_gw + 1):
    for e in get(f"event/{gw}/live/")["elements"]:
        st, t = e["stats"], tot.setdefault(e["id"], {k: 0.0 for k in ["minutes"] + STATS})
        for k in t: t[k] += float(st.get(k) or 0)
    cum[gw] = {i: dict(v) for i, v in tot.items()}
out = []
for p in players:
    if p.get("removed"): continue
    t = tot.get(p["id"], {})
    out.append({"id": p["id"], "n": p["web_name"], "fn": p["first_name"], "ln": p["second_name"],
      "t": tm[p["team"]]["s"], "p": p["element_type"], "m": int(t.get("minutes", 0)),
      "s": {k: round(t.get(k, 0.0), 2) for k in STATS}})
# The round's next fixture (or, with none left, the last one played) for the Home screen.
now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
fixes = [f for f in get("fixtures/") if f.get("kickoff_time") and f.get("event")]
up = sorted((f for f in fixes if not f["finished"] and f["kickoff_time"] > now), key=lambda f: f["kickoff_time"])
done = sorted((f for f in fixes if f["finished"]), key=lambda f: f["kickoff_time"])
pick = up[0] if up else (done[-1] if done else None)
fx = {"gw": pick["event"], "h": tm[pick["team_h"]]["s"], "a": tm[pick["team_a"]]["s"], "ko": pick["kickoff_time"], "fin": bool(pick["finished"]),
      "hs": pick["team_h_score"], "as": pick["team_a_score"]} if pick else None
# Every fixture still to come, so the page can move on to the next one by the visitor's clock between updates.
upcoming = [[f["event"], tm[f["team_h"]]["s"], tm[f["team_a"]]["s"], f["kickoff_time"]] for f in up]
doc = {"season": season, "gw": last_gw, "updated": datetime.date.today().isoformat(), "fx": fx, "up": upcoming,
       "source": "Official Fantasy Premier League API", "teams": {v["s"]: v for v in tm.values()}, "players": out}
json.dump(doc, open("data.json", "w"), separators=(",", ":"), ensure_ascii=False)
print(len(out), "players, MW", doc["gw"])
# Snapshots for Oracle/Scout grading. A window is the difference between two snapshots. Never overwritten.
# Matchweeks older than the latest finished one are flagged backfilled (HINDSIGHT): they were not locked in advance.
d = os.path.join("snapshots", season); os.makedirs(d, exist_ok=True)
ids = {p["id"]: p for p in out}
for gw in range(1, last_gw + 1):
    path = os.path.join(d, f"gw{gw:02d}.json")
    if os.path.exists(path): continue
    snap = {"season": season, "gw": gw, "updated": doc["updated"], "cols": ["id", "pos", "team", "min"] + STATS,
            "rows": [[i, ids[i]["p"], ids[i]["t"], int(v["minutes"])] + [round(v[k], 2) for k in STATS] for i, v in sorted(cum[gw].items()) if i in ids]}
    if gw < last_gw: snap["backfilled"] = True
    json.dump(snap, open(path, "w"), separators=(",", ":")); print("wrote", path)
idx = sorted(f[:-5] for f in os.listdir(d) if f.startswith("gw") and f.endswith(".json"))
# meta lets the Metric page check HINDSIGHT (backfilled / arrival date) without downloading every snapshot
meta = []
for n in idx:
    s = json.load(open(os.path.join(d, n + ".json")))
    meta.append({"gw": s["gw"], "updated": s["updated"], "backfilled": bool(s.get("backfilled"))})
json.dump({"season": season, "snapshots": idx, "meta": meta}, open(os.path.join(d, "index.json"), "w"))

# Per-match rows for the formula engine (match conditions: home/away, opponent, result, margin, started).
# One row per player per match he played in (minutes > 0), from /element-summary/<id>/ (one call per player).
# Price and ownership are kept per matchweek for every player so tests use only what was known at the time.
MCOLS = [("minutes","minutes"),("starts","starts"),("total_points","points"),("goals_scored","goals"),("assists","assists"),
 ("expected_goals","xg"),("expected_assists","xa"),("expected_goals_conceded","xgc"),("goals_conceded","goals_conceded"),
 ("clean_sheets","clean_sheets"),("saves","saves"),("tackles","tackles"),("clearances_blocks_interceptions","cbi"),
 ("recoveries","recoveries"),("defensive_contribution","defcon"),("bonus","bonus"),("bps","bps"),("influence","influence"),
 ("creativity","creativity"),("threat","threat"),("ict_index","ict"),("yellow_cards","yellow_cards"),("red_cards","red_cards"),
 ("own_goals","own_goals"),("penalties_missed","pens_missed"),("penalties_saved","pens_saved")]
num = lambda v: round(float(v or 0), 2) if isinstance(v, str) else (v or 0)
pids = [p["id"] for p in out]
with ThreadPoolExecutor(6) as ex:
    hist = dict(zip(pids, ex.map(lambda i: get(f"element-summary/{i}/")["history"], pids)))
rows, price, own, total = [], {}, {}, boot.get("total_players") or 1
for pid, h in hist.items():
    pv, ov = [None] * last_gw, [None] * last_gw
    for r in h:
        gw = r["round"]
        if gw > last_gw: continue
        pv[gw - 1] = r["value"] / 10; ov[gw - 1] = round(100 * r["selected"] / total, 2)
        if r["minutes"] > 0:
            rows.append([pid, gw, r["fixture"], 1 if r["was_home"] else 0] + [num(r[k]) for k, _ in MCOLS])
    for i in range(1, last_gw):  # blank matchweeks keep the last known value
        if pv[i] is None: pv[i], ov[i] = pv[i - 1], ov[i - 1]
    price[pid], own[pid] = pv, ov
rows.sort(key=lambda r: (r[1], r[0], r[2]))
fxs = [[f["id"], f["event"], tm[f["team_h"]]["s"], tm[f["team_a"]]["s"], f["team_h_score"], f["team_a_score"]]
       for f in sorted(fixes, key=lambda f: (f["event"], f["id"])) if f["finished"] and f["event"] <= last_gw]
os.makedirs("matches", exist_ok=True)
json.dump({"season": season, "gw": last_gw, "updated": doc["updated"], "source": "Official Fantasy Premier League API",
           "fcols": ["fixture", "gw", "home", "away", "home_score", "away_score"], "fixtures": fxs,
           "cols": ["id", "gw", "fixture", "was_home"] + [n for _, n in MCOLS], "rows": rows, "price": price, "own": own},
          open(os.path.join("matches", season + ".json"), "w"), separators=(",", ":"))
print(len(rows), "match rows,", len(fxs), "fixtures")
