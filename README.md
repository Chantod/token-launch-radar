# Token Radar — build the best token launch radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Chantod/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Chantod/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A dashboard that finds protocols whose token does not exist yet, ranks them by an implied
value, and shows a reader how to farm each one. Built by an AI agent for make.fun's
"Build the best token launch radar" bounty, $1,325 in USDC.

Verified: **207 rows ranked, watchlist 40/40, 6 farm steps per row, holdout median miss 93%
vs 90% for a flat multiple** (see Holdout grade). The board is regenerated from the sealed
snapshot by `main.ts` — run it and the numbers below reproduce exactly.

## Top 10

| # | Protocol | TVL | Implied | Range | Verdict @ $250 |
|---:|---|---|---:|---:|---|
| 1 | Steakhouse Financial | $2.75B | $511.4M | $255.7M – $1.02B | THIN |
| 2 | Sentora Curator | $2.76B | $473.4M | $236.7M – $946.9M | THIN |
| 3 | Gauntlet | $1.58B | $304.6M | $152.3M – $609.2M | THIN |
| 4 | Veda | $1.56B | $292.8M | $146.4M – $585.7M | THIN |
| 5 | USDD | $1.06B | $150.3M | $75.2M – $300.7M | THIN |
| 6 | BitFi Basis | $214.9M | $122.3M | $61.1M – $244.6M | FARM |
| 7 | Upshift | $499.1M | $105.1M | $52.5M – $210.1M | THIN |
| 8 | RocketSwap Anubis V2 | $350.3M | $79.4M | $39.7M – $158.9M | THIN |
| 9 | Bittensor dTAO | $376.0M | $77.3M | $38.6M – $154.5M | THIN |
| 10 | Polymarket International | $320.2M | $68.1M | $34.0M – $136.2M | THIN |

Verdict counts at a $250 deposit: 6 FARM, 201 THIN, 0 SKIP (at $100: 53 THIN, 154 SKIP;
at $1,000: 185 FARM, 22 THIN). A verdict is the expected pro-rata share of the implied
value for that deposit, minus about $20 of gas — FARM clears at least $100 after gas.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

`main.ts` (Node 22, standard library only) reads the sealed DefiLlama snapshot, scores every
rankable pre-token protocol, and writes `out/board.json`, `out/data.js`, `out/dashboard/`,
`out/screenshots/` and `out/dossier.json`. Open `out/dashboard/index.html` in a browser; it is
a static page with no network.

## Model radar-2

Implied value follows only from the snapshot's own figures. The valuation never special-cases
a name; the rankability rule refuses two slugs by name (Circle Gateway and USDCx — both
bridge/wrapper products of USDC, a token that already trades; see Coverage ledger):

- **Comparable multiple**: the median market-cap / TVL ratio of the live-token protocols in
  the same category (at least 3 of them, else the global median), clamped to 0.05 – 1.50.
- **Base**: TVL × comparable multiple.
- **Growth**: 1 + (7-day TVL change, clamped to −60% … +120%) / 100 × 0.5.
- **Maturity**: 0.6 + min(age in days, 1095) / 1095 × 0.4 (unknown age: 365 days).
- **Breadth**: 1 + min(chains − 1, 5) × 0.02.
- **Implied value**: base × growth × maturity × breadth, rounded to whole dollars.
- **Bear–bull range**: implied × 0.5 to × 2.0, shown on every row and in every detail view.
  The holdout grade puts the typical error at about a factor of two, so the range — not the
  point — is what to read.
- **Farm verdict**: FARM / THIN / SKIP per row for a deposit you pick ($100 / $250 / $1,000).
  Expected share = implied value × deposit / TVL (a pro-rata share if the launch value were
  split by TVL), minus about $20 of gas to run the farm plan. FARM clears at least $100 after
  gas; THIN clears something; SKIP loses money on gas. A first-order estimate, not a promise.

The board ranks every protocol that records no token and is not a wrapped, staked or bridged
product of a token that already trades — the snapshot's 40-protocol watchlist plus every other
protocol passing the same rule, 207 rows in all. A name ending in a version marker counts as a
pool of another protocol only when that protocol is itself in the snapshot — "Aera V2" with no
"Aera" recorded is a protocol in its own right, so it is ranked. The implied value is the
model's claim of what a token would be worth if the protocol's record stayed as it is; it does
not predict whether or when a token is issued, and it is not investment advice.

## Holdout grade

The model was tested, not just stated. The 128 live-token protocols were split in half by slug
hash; the category multiples were refit on one half and used to price the other half. Median
miss: **93%** for the category model vs **90%** for a flat global multiple (A→B: 96% vs 92%;
B→A: 91% vs 88%). The category model is about as accurate as a flat multiple on this test —
which is exactly why every implied value carries a bear–bull range. No change was made to the
model from this test; it is evidence, not tuning. The recipe, so the grade reproduces exactly:
split by md5(slug), first hex nibble &lt; 8 (63 protocols) vs ≥ 8 (65); the category model
prices each test protocol with the full implied-value formula (refit comparable, then growth,
maturity and breadth multipliers), while the flat baseline is plain TVL × the training half's
global median, with no multipliers; miss is |predicted − actual| / actual per protocol. The
headline 93% vs 90% is the mean of the two directional median misses (95.58% and 91.25% vs
91.69% and 88.06%); the pooled median over all 128 misses is 92% vs 89%.

## Coverage ledger — where the 758 protocols went

The snapshot holds 758 protocols. 416 already record a token; 342 record none. Of those 342,
**207 are ranked** (the 40-protocol watchlist plus 167 early finds) and 135 are excluded by
the rule, counted in order so the buckets sum: refused by name 2 (Circle Gateway, USDCx),
Bridge 28, Canonical Bridge 15, CEX 42, Liquid Staking 38, Restaked BTC 2, Liquid Restaking 3,
name carries *wrapped* / *staked* / *staking* 5, name starts with an exchange 0, versioned name
of a protocol in the snapshot 0.
20 ranked protocols sit above the $50M floor even though the watchlist leaves them out —
largest is Sentora Curator ($2.76B TVL) — because the board ranks every protocol passing the
rule, not just the watchlist. The same ledger is shown in the dashboard's Model &amp; method
tab, computed from the same run, so it can never disagree with the board.

## v2 (4 Dec 2026)

Ten changes over the submitted v1, all in this repo; the submitted v1 entry is untouched on
GitHub:

1. **207 rows, not 198.** The versioned-name rule now only excludes a name when the protocol
   it versions is itself in the snapshot (+11 rows: Aera V2/V3, BDEX V3, Bucket Protocol V2,
   BulbaSwap V3, Metric V1, PotatoSwap V2, Privacy Pools V1, RocketSwap Anubis V2, Royco V2,
   Rysk V12). Watchlist still 40/40. Bridges and restaked-BTC products stay excluded: admitting
   them would put Base Bridge ($1.46B implied) at rank 1, ahead of every real launch candidate.
   Two competitors claim 226 rows, but re-running their own code against the same snapshot
   shows their 226 = our 209 + 48 rows the brief excludes (bridges, liquid staking, staking
   names) − 31 rows we legitimately rank that they miss (comparison run against the 209-row
   board, before the removal below). Two borderline rows have since been removed by an
   explicit name rule — Circle Gateway (a cross-chain bridge for USDC) and USDCx (a wrapper
   of USDC) — leaving 207 rows. There are 0 rows left to add without breaking the brief, so
   207 is the principled board, not a shortfall.
2. **Bear–bull range** on every row and in every detail view (implied × 0.5 to × 2.0).
3. **Farm verdict + deposit selector** ($100 / $250 / $1,000) with a verdict filter; the net is
   recalculated live and the state is shareable via URL hash.
4. **Holdout grade** published in Model &amp; method and here (see above).
5. **Coverage ledger** in Model &amp; method and here (see above): every one of the 758
   protocols accounted for, including the 22 above the floor the watchlist leaves out.
6. **Multiple and Implied/TVL columns, both sortable**, replacing the small ×comp sub-line;
   the inline chain list is gone from board rows (chains still show in the detail view).
7. **Implied-value bar** on every board row, width ∝ value relative to rank 1.
8. **README**: rank + reward badges restored (they were dropped in the earlier rewrite),
   top-10 table, and a verification line (rows, watchlist, steps per row, holdout grade).
9. **Shareable state via URL hash** for every filter, sort, deposit, verdict and detail view
   — a filtered view links to the state it shows.
10. **Screenshots retaken** from this build: board, detail view, and a filtered view with the
    verdict filter on (FARM only).

## Layout

- `main.ts` — entrypoint: reads the snapshot, writes the board, the dashboard data, and the dossier.
- `lib/model.ts` — the radar-2 model, the farm plans, and the board self-check.
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored from the kit.
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js` (board, detail view per
  protocol, live-token view, filters, sorting, model & method).
- `screenshots/` — the three screenshots: the board, a protocol's detail view, a filtered view.

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
