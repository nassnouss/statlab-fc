#!/usr/bin/env python3
"""Download the Understat CSV archive published by xGTables.

Source:  https://www.xgtables.io/understat-data/  (data (c) Understat, https://understat.com/)
Scope:   big five leagues, 2017/18 to 2025/26: fixtures, shots, appearances
         (player-match), players and standings CSVs for every league season.

Polite by design: one request at a time, a pause between requests, an
identifying User-Agent, and files already on disk are skipped, so you can stop
and re-run at any time. Standard library only (Python 3.8+).

Usage:
    python scripts/download_understat.py                  # saves to ./understat_data
    python scripts/download_understat.py --out D:\\data    # choose a folder
    python scripts/download_understat.py --with-details   # also the big details.zip files
    python scripts/download_understat.py --delay 3        # be even slower

The raw data is NOT committed to the repo (see .gitignore).
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = "https://www.xgtables.io/history/"
UA = "StatLabFC-personal-backtest/1.0 (polite single-threaded downloader)"
CSVS = ["fixtures.csv", "shots.csv", "appearances.csv", "standings.csv", "players.csv"]
LEAGUES = ["epl", "la-liga", "serie-a", "bundesliga", "ligue-1"]
YEARS = range(2017, 2026)


def fetch(url, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def build_jobs(with_details):
    """Prefer the site's own file list (index.json); fall back to known URL pattern."""
    files = CSVS + (["details.zip"] if with_details else [])
    jobs = []
    try:
        idx = json.loads(fetch(BASE + "index.json"))
        for s in idx["seasons"]:
            for name in files:
                rel = s.get("downloads", {}).get(name)
                if rel:
                    jobs.append((s["league"], s["season"], name, BASE + rel))
        if jobs:
            return jobs
    except Exception as e:
        print("Could not read index.json (%s); using standard URL pattern." % e)
    for lg in LEAGUES:
        for y in YEARS:
            for name in files:
                jobs.append((lg, y, name, "%s%s/%d/%s" % (BASE, lg, y, name)))
    return jobs


def download(url, dest, retries=3):
    tmp = dest + ".part"
    for attempt in range(1, retries + 1):
        try:
            data = fetch(url)
            with open(tmp, "wb") as f:
                f.write(data)
            os.replace(tmp, dest)  # only a complete file ever gets the real name
            return len(data)
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):  # not going to get better by retrying
                raise
            err = e
        except Exception as e:
            err = e
        if os.path.exists(tmp):
            os.remove(tmp)
        if attempt < retries:
            time.sleep(5 * attempt)
    raise err


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="understat_data", help="folder to save into (default: understat_data)")
    ap.add_argument("--delay", type=float, default=1.5, help="seconds to wait between requests (default 1.5)")
    ap.add_argument("--with-details", action="store_true", help="also download details.zip per season")
    a = ap.parse_args()

    jobs = build_jobs(a.with_details)
    print("%d files to check. Saving to: %s" % (len(jobs), os.path.abspath(a.out)))
    done = skipped = 0
    failed = []
    try:
        for i, (lg, season, name, url) in enumerate(jobs, 1):
            folder = os.path.join(a.out, lg, "%d-%02d" % (season, (season + 1) % 100))
            dest = os.path.join(folder, name)
            label = "[%d/%d] %s %d/%02d %s" % (i, len(jobs), lg, season, (season + 1) % 100, name)
            if os.path.exists(dest) and os.path.getsize(dest) > 0:
                skipped += 1
                continue
            os.makedirs(folder, exist_ok=True)
            try:
                n = download(url, dest)
                done += 1
                print("%s  downloaded (%d KB)" % (label, n // 1024))
            except Exception as e:
                failed.append(url)
                print("%s  FAILED: %s" % (label, e))
            time.sleep(a.delay)
    except KeyboardInterrupt:
        print("\nStopped. Run the same command again to carry on where you left off.")
    print("\nDone. Downloaded %d, already had %d, failed %d." % (done, skipped, len(failed)))
    for u in failed:
        print("  failed: " + u)
    if failed:
        print("Run the command again to retry the failed ones.")
    print("Data (c) Understat - https://understat.com/ - via xGTables. Personal/backtesting use; don't redistribute.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
