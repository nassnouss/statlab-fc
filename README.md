# StatLab FC v1 (core loop)

Static site, no build step, $0 hosting. Who's better → The Flip → Lock it in → Receipt (image + link).

## Run locally
    python3 -m http.server 8000     # then open http://localhost:8000

## Deploy free
Push this folder to a GitHub repo, then either enable GitHub Pages (root) or connect it to Cloudflare Pages
(no build command, output dir `/`).

## Weekly Stat Sheet update
    python3 scripts/build_data.py 2026-27   # pulls vaastav/Fantasy-Premier-League CSVs, writes data.json
Commit `data.json`. Receipts store their own Top 5, so old links keep working.

## How it works
- `data.json` = The Stat Sheet (672 PL players, season totals, 10 GWs).
- Score = weighted sum of per-90 stats, each scaled by its own 95th percentile (capped at 1.5×), shown out of 10.
- Flip price compares weights in real units (weight ÷ scale), so "a tackle at 0.10× a goal" is a true exchange rate.
- Receipts live in the URL hash (`#r=...`), no backend. Handle and your takes are saved in localStorage.

## Not built yet
Oracle/Scout grading, accounts, Duels, Graveyard, Sandbox CSV, per-GW snapshots (needed for grading).
