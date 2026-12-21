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
- `data.json` = The Stat Sheet (672 PL players, season totals, MWs).
- Score = weighted sum of per-90 stats, each scaled by its own 95th percentile (capped at 1.5×), shown out of 10.
- Flip price compares weights in real units (weight ÷ scale), so "a tackle at 0.10× a goal" is a true exchange rate.
- Receipts live in the URL hash (`#r=...`), no backend. Handle and your takes are saved in localStorage.

## Not built yet
Graveyard, Sandbox CSV, weekly table (parked until grading is real).

## Weekly snapshots (for Oracle/Scout grading)
`scripts/build_data.py` also writes `snapshots/<season>/gwNN.json` (cumulative totals after a fully finished matchweek,
columns-plus-rows format, never overwritten) and `index.json`. A grading window = later snapshot minus earlier one.
A GitHub Action (`.github/workflows/weekly-data.yml`) runs it every Monday and commits; you can also run it from the Actions tab.

## Grading (Oracle + Scout)
`grading.js` (`Grade.grade(dials, receipt, snapshots)`) grades a locked formula's Top 10 over the next 4 MWs vs the median player in the same position (outcome: G+A per 90 by default), next to a plain G+A per 90 baseline. Scout = Top-10 picks outside the baseline's Top 30. Under 3 graded weeks or 8 graded players (Scout: 3 graded Hidden Picks) shows "Too early"; results show "7 of 10". Any window touching a `"backfilled": true` snapshot, or data that predates lock-in, is stamped HINDSIGHT and never counted. Test: `node tests/grading.test.js`.

## Accounts and saved takes (optional, free)

Takes can be saved on a free Supabase project so Receipts get short `#t=` links that work on any device.
1. Create a free project at supabase.com.
2. In the SQL Editor, run `supabase/setup.sql` once.
3. Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**.
4. Put the Project URL and publishable key into `config.js`.

With `config.js` empty, the site works as before (takes on the device and in `#r=` links). Locked takes are insert-only:
row-level security has no update or delete policies, and the server stamps the handle and lock-in time.

## Home, Hot takes, Undo and Archive
Run `supabase/home.sql` once (after `setup.sql` and `duels.sql`). It adds `take_archives` and `take_shares` (row-level security on, no updates) and `undo_take()`, the only way a take can ever be removed: owner only, within 5 minutes, before sharing or a counter. Drafts live on the device (localStorage). Home reads the round's next fixture from `data.json` (`fx`), written by `scripts/build_data.py`.
