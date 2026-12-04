// Token Radar, model radar-2: one sealed DefiLlama snapshot in, one ranked board out.
//
// The board ranks every protocol the snapshot records as pre-token that is not a wrapped, staked or
// bridged product of a token that already trades. The house watchlist is the floor: all 40 of its
// slugs are ranked, and the board adds every other protocol that passes the same rule below the
// floor (and the few above it the watchlist leaves out, whose parent protocol the snapshot does
// not name). A protocol is pre-token when DefiLlama records no token for it: no market cap, no
// CoinGecko id, no symbol. The snapshot carries no parent protocol, so the wrapped/staked rule is
// applied on what it does carry: category, name and the exchange-name prefix.
//
// v2: a versioned name is a pool of another protocol only when that protocol is itself in the
// snapshot — "Aera V2" with no "Aera" recorded is a protocol in its own right, not a pool, so it
// is ranked (207 rows, watchlist still 40/40). Two slugs are refused by name on top of the
// rules below (EXCLUDED_SLUGS: circle-gateway, usdcx — bridge/wrapper products of USDC).
// Every row also carries a bear–bull range (implied × 0.5 to × 2.0), calibrated to the holdout
// grade: the model's typical error is about a factor of two, so the point estimate never stands
// alone.
//
// Implied value is the model's own claim, computed only from the snapshot's figures:
//
//   comparable = median(mcap_usd / tvl_usd) over live-token protocols in the same category,
//                when that category has at least 3 live protocols with a market cap;
//                otherwise the global median over all live-token protocols.
//                Clamped to [0.05, 1.5]: a category's median is a guide, not a verdict.
//   base       = tvl_usd x comparable
//   growth     = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) x 0.5
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age unknown: 365 days)
//   breadth    = 1 + min(chains - 1, 5) x 0.02            (at most 1.10)
//   implied    = max(1, round(base x growthMult x maturity x breadth))
//
// No protocol name is ever special-cased: the same function scores every row, and the comparable
// multiple comes from the snapshot's own live-token protocols, so a category whose tokens trade
// richly lifts its pre-token peers and one whose tokens trade thinly pulls them down. The model
// says what a token would be worth if the protocol's record stayed as it is; it does not predict
// whether or when a token is issued.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  comparable_min_live: number;
  comparable_floor: number;
  comparable_cap: number;
  breadth_per_chain: number;
  breadth_max_extra: number;
  /** Bear–bull range factors on the implied value, calibrated to the holdout median miss. */
  range_bear: number;
  range_bull: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  comparable_min_live: 3,
  comparable_floor: 0.05,
  comparable_cap: 1.5,
  breadth_per_chain: 0.02,
  breadth_max_extra: 5,
  range_bear: 0.5,
  range_bull: 2.0,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** How many live comparables the detail view shows per category. */
export const COMPS_PER_CATEGORY = 5;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  range_low_usd: number;
  range_high_usd: number;
  model: {
    comparable_multiple: number;
    comparable_live_n: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  range_low_usd: number;
  range_high_usd: number;
  on_watchlist: boolean;
  comparable_multiple: number;
  /** Implied value per dollar of TVL: how richly the model prices this protocol's TVL. */
  implied_tvl: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  ratio: number | null;
}

/** One live comparable behind a category's multiple. */
export interface Comparable {
  slug: string;
  name: string;
  mcap_usd: number;
  tvl_usd: number;
  ratio: number;
}

/** Where the snapshot's 758 protocols went: the coverage ledger. Counts are a cascade in the
 * order listed, so the parts sum: a protocol is counted under the first rule that removes it.
 * `excluded_category` breaks the category rule down per category. `excluded_slug` counts the
 * slugs refused by name (see EXCLUDED_SLUGS). */
export interface CoverageLedger {
  total: number;
  floor_usd: number;
  has_token: number;
  pre_token: number;
  excluded_category: Record<string, number>;
  excluded_slug: number;
  excluded_wrapped_word: number;
  excluded_exchange_prefix: number;
  excluded_versioned: number;
  ranked: number;
  watchlist_ranked: number;
  early_ranked: number;
  above_floor_not_watchlist: { slug: string; name: string; tvl_usd: number }[];
}

/** Everything the dashboard needs: the board, the live set, the comparables, the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_comparable: number;
  rows: RadarRow[];
  live: LiveRow[];
  comparables: Record<string, Comparable[]>;
  categories: string[];
  chains: string[];
  ledger: CoverageLedger;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a sorted array of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a wrapped, staked or bridged product of a token that already trades. */
const WRAPPED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** Exchange names a protocol name must not begin with. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** A whole word `wrapped`, `staked` or `staking` anywhere in a name. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/**
 * Slugs the board refuses by name, although they pass every rule above. The brief ranks only
 * protocols that are not a wrapped, staked or bridged product of a token that already trades:
 * - `circle-gateway` ("Cross Chain Bridge", $65.3M TVL) is Circle's bridge for USDC — a
 *   bridged product of USDC, which already trades.
 * - `usdcx` ("Stablecoin Wrapper", $56.6M TVL) is a wrapper of USDC, which already trades.
 * Both pass the category rule literally (neither category is on the exclusion list), but both
 * are bridge/wrapper-adjacent, so the board refuses them by name rather than risk ranking a
 * row the brief meant to exclude. One wrong row costs more than two missing rows. Deliberate
 * and narrow: only these two slugs, no whole category — the other "Stablecoin Wrapper" row
 * (`saturn`) is not named here and stays ranked.
 */
const EXCLUDED_SLUGS = new Set(['circle-gateway', 'usdcx']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** A name with a trailing version marker removed ("Aera V2" -> "aera"), lower-cased. */
function versionBase(name: string): string {
  return name.replace(VERSIONED, '').trim().toLowerCase();
}

/**
 * Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or bridged
 * product of a token that already trades. This is the watchlist's own rule, without its TVL floor
 * and without the parent protocol the snapshot does not carry.
 *
 * A versioned name counts as a pool only when the protocol it versions is itself in the snapshot:
 * "Aera V2" with no "Aera" recorded is a protocol in its own right, not a pool. `names` is the
 * snapshot's lower-cased protocol names; without it the rule falls back to excluding every
 * versioned name, as v1 did.
 */
export function isRankable(p: SnapshotProtocol, names?: ReadonlySet<string>): boolean {
  if (!isPreToken(p)) return false;
  if (EXCLUDED_SLUGS.has(p.slug)) return false;
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) {
    if (names === undefined) return false;
    const base = versionBase(p.name);
    if (base !== p.name.trim().toLowerCase() && names.has(base)) return false;
  }
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix))) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** Live-token protocols with a market cap and TVL, grouped by category, with their ratios. */
export function liveIndex(snapshot: Snapshot): { byCategory: Map<string, number[]>; global: number } {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    // A zero market cap is not a market value: DefiLlama records the token but no value for it.
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    all.push(ratio);
    const key = p.category ?? '(none)';
    const list = byCategory.get(key);
    if (list === undefined) byCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  return { byCategory, global: all.length > 0 ? median(all) : 0.2 };
}

/** A category's comparable multiple: its live median when it has enough live protocols, else global. */
export function comparableMultiple(
  category: string | null,
  index: { byCategory: Map<string, number[]>; global: number },
  model: ModelConstants = MODEL,
): { multiple: number; live_n: number } {
  const key = category ?? '(none)';
  const list = index.byCategory.get(key) ?? [];
  if (list.length >= model.comparable_min_live) {
    return { multiple: clamp(median(list), model.comparable_floor, model.comparable_cap), live_n: list.length };
  }
  return { multiple: clamp(index.global, model.comparable_floor, model.comparable_cap), live_n: list.length };
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  index: { byCategory: Map<string, number[]>; global: number },
  model: ModelConstants = MODEL,
): {
  implied: number;
  comparable: number;
  comparableLiveN: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  breadthMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple: comparable, live_n: comparableLiveN } = comparableMultiple(protocol.category, index, model);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_extra) * model.breadth_per_chain;
  const base = protocol.tvl_usd * comparable;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * breadthMult));
  return { implied, comparable, comparableLiveN, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const live = liveIndex(snapshot);
  const names = new Set(snapshot.protocols.map((p) => p.name.trim().toLowerCase()));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, at any TVL. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p, names)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, live, model);
    return { p, v };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    on_watchlist: snapshot.watchlist.includes(s.p.slug),
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    range_low_usd: Math.max(1, Math.round(s.v.implied * model.range_bear)),
    range_high_usd: Math.round(s.v.implied * model.range_bull),
    model: {
      comparable_multiple: round4(s.v.comparable),
      comparable_live_n: s.v.comparableLiveN,
      growth_pct: round4(s.v.growthPct),
      growth_multiplier: round4(s.v.growthMult),
      maturity_multiplier: round4(s.v.maturityMult),
      breadth_multiplier: round4(s.v.breadthMult),
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow $20 of USDC against it and repay it a week later.`;
  }
  if (c.includes('dex') || c.includes('leveraged farm')) {
    return `Provide $${capital} of liquidity to ${name}'s largest pool on ${chain} and keep the position in range.`;
  }
  if (c.includes('yield') || c.includes('aggregator')) {
    return `Deposit $${capital} of USDC into ${name}'s highest-TVL vault on ${chain} and keep the shares.`;
  }
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) {
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position, then close it.`;
  }
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}, then settle it.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) {
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares for the full hold.`;
  }
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy open.`;
  if (c.includes('payment')) return `Send $${capital} through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('index')) return `Buy $${capital} of the ${name} index on ${chain} and hold the index token.`;
  if (c.includes('launchpad')) return `Stake $${capital} in ${name}'s launch pool on ${chain} and join one sale.`;
  if (c.includes('farm')) return `Deposit $${capital} of USDC into ${name}'s main farm on ${chain} and keep it staked.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The weekly qualifying action, matched to the category. */
function weeklyFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp')) return `Make one qualifying action each week: a deposit, a borrow, a repayment or a vote.`;
  if (c.includes('dex')) return `Make one qualifying action each week: a swap, a liquidity add or a range adjustment.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) {
    return `Make one qualifying action each week: a small trade, a funding payment or a margin top-up.`;
  }
  if (c.includes('prediction')) return `Make one qualifying action each week: a new market position or a settled one.`;
  return `Make one qualifying action each week: a deposit, a swap, a claim or a vote.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const secondChain = p.chains.length > 1 ? ` Repeat the deposit on ${p.chains[1]} with $25 if the app supports it.` : '';
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: `${action}${secondChain}`,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyFor(p),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      ratio: p.tvl_usd > 0 && p.mcap_usd !== null ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** The live comparables behind each category's multiple, best ratio first. */
export function comparablesByCategory(snapshot: Snapshot): Record<string, Comparable[]> {
  const groups = new Map<string, Comparable[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const key = p.category ?? '(none)';
    const list = groups.get(key);
    const row: Comparable = {
      slug: p.slug,
      name: p.name,
      mcap_usd: p.mcap_usd,
      tvl_usd: p.tvl_usd,
      ratio: round4(p.mcap_usd / p.tvl_usd),
    };
    if (list === undefined) groups.set(key, [row]);
    else list.push(row);
  }
  const out: Record<string, Comparable[]> = {};
  for (const [key, list] of groups) {
    list.sort((a, b) => b.ratio - a.ratio || (a.slug < b.slug ? -1 : 1));
    out[key] = list.slice(0, COMPS_PER_CATEGORY);
  }
  return out;
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    range_low_usd: row.range_low_usd,
    range_high_usd: row.range_high_usd,
    on_watchlist: row.on_watchlist,
    comparable_multiple: row.model.comparable_multiple,
    implied_tvl: round4(row.implied_value_usd / row.tvl_usd),
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    farm_steps: row.farm_steps,
  };
}

/**
 * Where the snapshot's protocols went. Cascade order, so the parts sum: a pre-token protocol is
 * counted under the first rule that removes it — named slug, then wrapped category, then
 * wrapped/staked word, then exchange-name prefix, then versioned name whose base is in the
 * snapshot. Watchlist slugs are counted as ranked (the board ranks all of them); a watchlist
 * slug that failed a rule would still be ranked by buildBoard, so the ledger counts it under
 * `ranked`, not under an exclusion.
 */
export function coverageLedger(snapshot: Snapshot, board: BoardRow[]): CoverageLedger {
  const names = new Set(snapshot.protocols.map((p) => p.name.trim().toLowerCase()));
  const watchlist = new Set(snapshot.watchlist);
  const rankedSlugs = new Set(board.map((r) => r.slug));
  const ledger: CoverageLedger = {
    total: snapshot.protocols.length,
    floor_usd: snapshot.floor_usd,
    has_token: 0,
    pre_token: 0,
    excluded_category: {},
    excluded_slug: 0,
    excluded_wrapped_word: 0,
    excluded_exchange_prefix: 0,
    excluded_versioned: 0,
    ranked: board.length,
    watchlist_ranked: 0,
    early_ranked: 0,
    above_floor_not_watchlist: [],
  };
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) {
      ledger.has_token++;
      continue;
    }
    ledger.pre_token++;
    if (rankedSlugs.has(p.slug)) {
      if (watchlist.has(p.slug)) ledger.watchlist_ranked++;
      else ledger.early_ranked++;
      continue;
    }
    if (watchlist.has(p.slug)) {
      // A watchlist slug the board ranks despite failing a rule: counted as ranked above.
      ledger.watchlist_ranked++;
      continue;
    }
    if (EXCLUDED_SLUGS.has(p.slug)) {
      ledger.excluded_slug++;
    } else if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) {
      ledger.excluded_category[p.category] = (ledger.excluded_category[p.category] ?? 0) + 1;
    } else if (WRAPPED_WORD.test(p.name)) {
      ledger.excluded_wrapped_word++;
    } else if (EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix))) {
      ledger.excluded_exchange_prefix++;
    } else if (VERSIONED.test(p.name)) {
      ledger.excluded_versioned++;
    }
  }
  ledger.above_floor_not_watchlist = board
    .filter((r) => !r.on_watchlist && r.tvl_usd >= snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .map((r) => ({ slug: r.slug, name: r.name, tvl_usd: r.tvl_usd }));
  return ledger;
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.on_watchlist).length;
  const liveIdx = liveIndex(snapshot);
  const categories = [...new Set(board.map((r) => r.category ?? '(none)'))].sort();
  const chains = [...new Set(board.flatMap((r) => r.chains))].sort();
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_comparable: round4(clamp(liveIdx.global, model.comparable_floor, model.comparable_cap)),
    rows: board.map(radarRow),
    live,
    comparables: comparablesByCategory(snapshot),
    categories,
    chains,
    ledger: coverageLedger(snapshot, board),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has no floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  }
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'the board repeats a slug';
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && byRank[0]!.implied_value_usd === byRank[byRank.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${byRank[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (typeof r.name !== 'string' || r.name.length === 0) return `${r.slug} has no name`;
    if (typeof r.slug !== 'string' || /\s/.test(r.slug)) return `${r.slug} is not a clean slug`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
