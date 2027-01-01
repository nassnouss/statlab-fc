# StatLab FC v1 (core loop)

Static site, no build step, $0 hosting. Who's better → The Flip → Lock it in → Receipt (image + link).

## Run locally
    python3 -m http.server 8000     # then open http://localhost:8000

## Deploy free
Push this folder to a GitHub repo, then either enable GitHub Pages (root) or connect it to Cloudflare Pages
(no build command, output dir `/`).

## Daily Stat Sheet update
    python3 scripts/build_data.py 2026-27   # pulls vaastav/Fantasy-Premier-League CSVs, writes data.json
Commit `data.json`. Receipts store their own Top 5, so old links keep working.

## How it works
- `data.json` = The Stat Sheet (672 PL players, season totals, MWs).
- Score = weighted sum of per-90 stats, each scaled by its own 95th percentile (capped at 1.5×), shown out of 10.
- Flip price compares weights in real units (weight ÷ scale), so "a tackle at 0.10× a goal" is a true exchange rate.
- Receipts live in the URL hash (`#r=...`), no backend. Handle and your takes are saved in localStorage.

## Guess First (the front page)
`guess.js` shows a football saying, takes a True or False guess, then reveals the answer. Answers and how each was checked live in its
`HUNCHES` list; they come from past FPL seasons and are updated by hand. Progress is saved on the device. Everything else sits behind More (`#home`).
Fan votes need `supabase/hunches.sql`, run once after `setup.sql`. Without it the game works and simply shows no vote line.
Test: `node tests/guess.test.js`.

## Settle a debate
`debate.js` draws a new pair on every visit to Home and on every tap of NEW PAIR. Both players share a position, are regular starters at
different clubs, and are close in style (per-90 xG, xA, creativity, tackles, recoveries, blocks), so full-backs meet full-backs and wingers
meet wingers. Each leads on at least one opening dial, so the order can flip. The last 60 pairs are remembered on the device and don't come
straight back. Test: `node tests/debate.test.js`.

## Not built yet
Graveyard, Sandbox CSV, weekly table (parked until grading is real).

## Matchweek snapshots (for Oracle/Scout grading)
`scripts/build_data.py` also writes `snapshots/<season>/gwNN.json` (cumulative totals after a fully finished matchweek,
columns-plus-rows format, never overwritten) and `index.json`. A grading window = later snapshot minus earlier one.
A GitHub Action (`.github/workflows/weekly-data.yml`) runs it every day and commits; you can also run it from the Actions tab.

## Grading (Oracle + Scout)
`grading.js` (`Grade.grade(dials, receipt, snapshots)`) grades a locked formula's Top 10 over the next 4 MWs vs the median player in the same position (outcome: G+A per 90 by default), next to a plain G+A per 90 baseline that picks as many players from each position as the formula did. Scout = Top-10 picks outside the baseline's Top 30. Under 3 graded weeks or 8 graded players (Scout: 3 graded Hidden Picks) shows "Too early"; results show "7 of 10". Any window touching a `"backfilled": true` snapshot, or data that predates lock-in, is stamped HINDSIGHT and never counted. Test: `node tests/grading.test.js`.

## Accounts and saved takes (optional, free)

Takes can be saved on a free Supabase project so Receipts get short `#t=` links that work on any device.
1. Create a free project at supabase.com.
2. In the SQL Editor, run `supabase/setup.sql` once.
3. Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**.
4. Put the Project URL and publishable key into `config.js`.

With `config.js` empty, the site works as before (takes on the device and in `#r=` links). Locked takes are insert-only:
row-level security has no update or delete policies, and the server stamps the handle and lock-in time.

## Home, Hot takes, Undo and Archive
Run `supabase/home.sql` once (after `setup.sql` and `duels.sql`). It adds `take_archives` and `take_shares` (row-level security on, no updates) and `undo_take()`, the only way a take can ever be removed: owner only, within 5 minutes, before sharing or a counter. Drafts live on the device (localStorage). Home picks the next fixture by the clock from `up` in `data.json` (every fixture still to come; `fx` is the fallback), written by `scripts/build_data.py`.

## The metric lab (SPEC v0.3 step 3, FPL data only)
- `matches/<season>.json`: one row per player per match he played (minutes, starts, points, goals, assists, xG, xA, tackles, cbi,
  recoveries, defcon, saves, BPS, ICT…, plus home/away and the fixture's score), price and ownership per Matchweek, and finished fixtures.
  Written daily by `scripts/build_data.py` from the official FPL API. `snapshots/<season>/index.json` now carries each snapshot's
  `backfilled` flag and arrival date (`meta`) so the Metric page can apply HINDSIGHT without downloading every snapshot.
- `formula.js`: the formula language. Hand-written tokenizer, parser and evaluator; no `eval`, unknown words are rejected.
  Stats are totals over the player's matches; `per90 / per_start / per_match / per_million` are rates over the same matches;
  `… where away and vs top_half` narrows the matches; `share(matches where goals + assists >= 1)` = how often; `last(5, …)` = form.
- `metrics.js`: the five tests. Predicts (Top 10 frozen every Matchweek, each pick graded over the next 4 vs the position median,
  next to plain xG+xA per 90, which picks as many players from each position as the metric did), Stable (rank correlation between 4-week blocks), Finds (hidden picks: outside xGI's Top 30, under 5% owned),
  Original? (closest of 6 panel stats; 90%+ = Twin) and Sane? (one-club Top 10, backup keeper at #1, everyone scores the same).
  Eight house metrics are defined there, published MW15 (21 Dec 2026): their counted record starts with picks graded after MW19.
- Pages: `#metrics` (list + Try your own), `#m=<id>` (a house metric), `#f=<…>` (a draft from Try your own; never counts).
- Tests: `node tests/formula.test.js && node tests/metrics.test.js && node tests/grading.test.js`.

## Publishing and leaderboards (needs `supabase/publish.sql`, run once after setup, duels and home)
- Publish a metric from its page under your handle. Name, claim, formula, positions and target are locked; the server stamps the author and time. Published metrics can't be edited or deleted (no update/delete policy, no grants, and a trigger).
- Fork with credit: a fork points at its parent (`fork_of`, or `fork_house` for a StatLab built-in) and must change something. Re-publishing someone else's exact formula without forking is refused.
- Only data that arrives on a day after publishing counts toward the record; everything earlier is HINDSIGHT. Leaderboards (`Metric.boards`) rank only counted records that cleared Too early, except Most adopted and Newest.
- Tests: `node tests/publish.test.js`.
