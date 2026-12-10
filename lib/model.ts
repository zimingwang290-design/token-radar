// lib/model.ts — token launch radar model for Node 22 (standard library only, erasable TypeScript)

// ---------------------------------------------------------------- Interfaces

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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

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
  age_days: number | null;
  implied_value_usd: number;
  raw_implied_usd: number;
  launch_odds: number;
  model: {
    peer_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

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
  raw_implied_usd: number;
  launch_odds: number;
  peer_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  categories: { category: string; rows: number; expected_usd: number }[];
  rows: RadarRow[];
  live: LiveRow[];
}

export interface PeerMultiplesResult {
  globalMultiple: number;
  byCategory: Map<string, number>;
}

export interface ImpliedValueResult {
  implied_value_usd: number;
  raw_implied_usd: number;
  launch_odds: number;
  peer_multiple: number;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  age_days: number | null;
  model: {
    peer_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
}

export interface StepTextInput {
  text: string;
  cost: string;
  time: string;
}

// ---------------------------------------------------------------- Errors & Constants

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export const MODEL_VERSION = 'radar-7';
export const LIVE_ROWS = 24;

const VERSION_REGEX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_STAKED_REGEX = /\b(wrapped|staked|staking)\b/i;
const EXCLUDED_CATEGORIES = new Set<string>([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCLUDED_PREFIXES = [
  'Binance',
  'Coinbase',
  'Bybit',
  'Kraken',
  'Bitget',
  'OKX',
  'Bitfinex',
  'Gemini',
];
const BUCKETS: readonly (number | 'unknown')[] = [0, 1, 2, 3, 4, 'unknown'];

// ---------------------------------------------------------------- Pure Helper Functions

function parseDateToMs(val: string | null | undefined): number | null {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return null;
    return trimmed.length <= 10 ? num * 1000 : num;
  }
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

// ---------------------------------------------------------------- Core Domain Functions

/**
 * Calculates whole days between asOf and listedAt dates.
 * Clamped to >= 0; returns null if either date is missing or invalid.
 */
export function ageDays(
  asOf: string | null | undefined,
  listedAt: string | null | undefined
): number | null {
  const asOfMs = parseDateToMs(asOf);
  const listedMs = parseDateToMs(listedAt);
  if (asOfMs === null || listedMs === null) {
    return null;
  }
  const diffMs = asOfMs - listedMs;
  const days = Math.floor(diffMs / 86400000);
  return Math.max(0, days);
}

/**
 * Checks if a protocol has not launched a token yet.
 */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Determines whether a protocol is eligible for ranking on the pre-token radar board.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) {
    return false;
  }
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) {
    return false;
  }
  if (VERSION_REGEX.test(p.name)) {
    return false;
  }
  if (WRAPPED_STAKED_REGEX.test(p.name)) {
    return false;
  }
  for (const prefix of EXCLUDED_PREFIXES) {
    if (p.name.startsWith(prefix)) {
      return false;
    }
  }
  return true;
}

/**
 * Returns the median of an array of numbers (0 if empty).
 */
export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Calculates global and category peer valuation multiples (mcap / tvl).
 */
export function peerMultiples(snapshot: Snapshot): PeerMultiplesResult {
  const peers = snapshot.protocols.filter(
    p => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd !== null && p.tvl_usd > 0
  );

  const allRatios = peers.map(p => p.mcap_usd! / p.tvl_usd);
  const globalMultiple = median(allRatios);

  const categoryRatios = new Map<string, number[]>();
  for (const p of peers) {
    if (p.category !== null) {
      let list = categoryRatios.get(p.category);
      if (!list) {
        list = [];
        categoryRatios.set(p.category, list);
      }
      list.push(p.mcap_usd! / p.tvl_usd);
    }
  }

  const allCategories = new Set<string>();
  for (const p of snapshot.protocols) {
    if (p.category !== null) {
      allCategories.add(p.category);
    }
  }

  const byCategory = new Map<string, number>();
  for (const cat of allCategories) {
    const ratios = categoryRatios.get(cat) ?? [];
    const n = ratios.length;
    if (n >= 3) {
      const catMedian = median(ratios);
      const shrunk = (n * catMedian + 5 * globalMultiple) / (n + 5);
      byCategory.set(cat, shrunk);
    } else {
      byCategory.set(cat, globalMultiple);
    }
  }

  return { globalMultiple, byCategory };
}

/**
 * Maps protocol age in days to a cohort age bucket index (0..4) or 'unknown'.
 */
export function ageBucket(ageDaysOrNull: number | null): number | 'unknown' {
  if (ageDaysOrNull === null || ageDaysOrNull === undefined || Number.isNaN(ageDaysOrNull)) {
    return 'unknown';
  }
  if (ageDaysOrNull < 180) return 0;
  if (ageDaysOrNull < 365) return 1;
  if (ageDaysOrNull < 730) return 2;
  if (ageDaysOrNull < 1100) return 3;
  return 4;
}

/**
 * Computes historical launch odds by category and age bucket with shrinkage fallbacks.
 */
export function launchOddsTable(snapshot: Snapshot): Map<string, number> {
  const cohort = snapshot.protocols.filter(p => {
    if (p.listed_at === null) return false;
    if (p.category === 'CEX') return false;
    if (VERSION_REGEX.test(p.name)) return false;
    return true;
  });

  const memberData = cohort.map(p => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    return {
      category: p.category,
      bucket: ageBucket(age),
      tokenized: !isPreToken(p),
    };
  });

  const globalTotal = memberData.length;
  const globalTokenized = memberData.filter(m => m.tokenized).length;
  const globalShare = globalTotal > 0 ? globalTokenized / globalTotal : 0.5;

  const oddsByKey = new Map<string, number>();
  oddsByKey.set('*|*', clamp(globalShare, 0.05, 0.95));

  const bucketShares = new Map<number | 'unknown', number>();
  for (const b of BUCKETS) {
    const bMembers = memberData.filter(m => m.bucket === b);
    const bTotal = bMembers.length;
    const bTokenized = bMembers.filter(m => m.tokenized).length;
    const share = bTotal >= 8 ? bTokenized / bTotal : globalShare;
    bucketShares.set(b, share);
    oddsByKey.set(`*|${b}`, clamp(share, 0.05, 0.95));
  }

  const allCategories = new Set<string>();
  for (const p of snapshot.protocols) {
    if (p.category !== null) {
      allCategories.add(p.category);
    }
  }

  for (const cat of allCategories) {
    for (const b of BUCKETS) {
      const cbMembers = memberData.filter(m => m.category === cat && m.bucket === b);
      const cbTotal = cbMembers.length;
      const cbTokenized = cbMembers.filter(m => m.tokenized).length;
      const bTotal = memberData.filter(m => m.bucket === b).length;
      const bShare = bucketShares.get(b) ?? globalShare;

      let rate: number;
      if (cbTotal >= 8) {
        rate = cbTokenized / cbTotal;
      } else if (bTotal >= 8) {
        rate = bShare;
      } else {
        rate = globalShare;
      }
      oddsByKey.set(`${cat}|${b}`, clamp(rate, 0.05, 0.95));
    }
  }

  return oddsByKey;
}

/**
 * Resolves launch odds with category|bucket -> *|bucket -> *|* fallback order, clamped to [0.05, 0.95].
 */
export function launchOdds(
  odds: Map<string, number>,
  category: string | null,
  age: number | null
): number {
  const bucket = ageBucket(age);
  let val: number | undefined;

  if (category !== null) {
    val = odds.get(`${category}|${bucket}`);
  }
  if (val === undefined) {
    val = odds.get(`*|${bucket}`);
  }
  if (val === undefined) {
    val = odds.get('*|*');
  }
  if (val === undefined) {
    val = 0.5;
  }
  return clamp(val, 0.05, 0.95);
}

/**
 * Calculates implied pre-token valuation and scoring components for a protocol.
 */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  peers: PeerMultiplesResult,
  odds: Map<string, number>
): ImpliedValueResult {
  const growthPct = clamp(p.change_7d ?? 0, -60, 120);
  const growthMultiplier = 1 + (growthPct / 100) * 0.5;

  const age = ageDays(asOf, p.listed_at);
  const ageForModel = age ?? 365;
  const maturityMultiplier = 0.6 + (clamp(ageForModel, 0, 1095) / 1095) * 0.4;

  const chainCount = Array.isArray(p.chains) ? p.chains.length : 0;
  const breadthMultiplier = 1 + 0.04 * clamp(chainCount - 1, 0, 8);

  const peerMultiple =
    (p.category !== null ? peers.byCategory.get(p.category) : undefined) ??
    peers.globalMultiple;

  const raw =
    p.tvl_usd *
    peerMultiple *
    growthMultiplier *
    maturityMultiplier *
    breadthMultiplier;

  const oddsVal = launchOdds(odds, p.category, age);
  const expected = Math.max(1, Math.round(raw * oddsVal));
  const rawImpliedUsd = Math.round(raw);

  return {
    implied_value_usd: expected,
    raw_implied_usd: rawImpliedUsd,
    launch_odds: oddsVal,
    peer_multiple: peerMultiple,
    growth_pct: growthPct,
    growth_multiplier: growthMultiplier,
    maturity_multiplier: maturityMultiplier,
    breadth_multiplier: breadthMultiplier,
    age_days: age,
    model: {
      peer_multiple: peerMultiple,
      growth_pct: growthPct,
      growth_multiplier: growthMultiplier,
      maturity_multiplier: maturityMultiplier,
      breadth_multiplier: breadthMultiplier,
      age_days: age,
    },
  };
}

/**
 * Builds a formatted single farm step string bounded within [20, 600] characters.
 */
export function stepText({ text, cost, time }: StepTextInput): string {
  const s = `${text} Cost: ${cost}. Time: ${time}.`;
  if (s.length > 600) return s.slice(0, 600);
  if (s.length < 20) return s.padEnd(20, ' ');
  return s;
}

function actionForCategory(category: string | null): string {
  if (!category) return 'Deposit USDC';
  const cat = category.toLowerCase();
  if (cat.includes('lending') || cat.includes('cdp') || cat.includes('collateral')) {
    return 'Supply USDC';
  }
  if (cat.includes('dex') || cat.includes('yield') || cat.includes('leveraged farm')) {
    return 'Provide liquidity';
  }
  if (cat.includes('bridge')) {
    return 'Bridge USDC and use it';
  }
  if (cat.includes('staking') || cat.includes('restaking')) {
    return 'Stake';
  }
  if (cat.includes('perpetual') || cat.includes('derivatives')) {
    return 'Margin + one small hedge';
  }
  if (cat.includes('prediction')) {
    return 'Fund and place one market position';
  }
  if (cat.includes('curator') || cat.includes('allocator')) {
    return 'Deposit into a vault';
  }
  if (cat.includes('stable')) {
    return 'Mint/deposit the stable asset';
  }
  if (cat.includes('rwa')) {
    return 'Mint the yield asset';
  }
  if (cat.includes('insurance')) {
    return 'Buy cover';
  }
  return 'Deposit USDC';
}

function secondActionForCategory(category: string | null): string {
  if (!category) return 'Repeat the main action with a small top-up';
  const cat = category.toLowerCase();
  if (cat.includes('lending')) {
    return 'Borrow against the supply and repay once';
  }
  if (cat.includes('dex')) {
    return 'Swap once in the same pool';
  }
  if (cat.includes('staking')) {
    return 'Claim and restake rewards';
  }
  if (cat.includes('curator')) {
    return 'Move a small part to a second vault of the same curator';
  }
  if (cat.includes('perpetual')) {
    return 'Close and reopen the hedge smaller';
  }
  return 'Repeat the main action with a small top-up';
}

function capitalTier(tvlUsd: number): number {
  if (tvlUsd >= 5e9) return 250;
  if (tvlUsd >= 1e9) return 150;
  if (tvlUsd >= 1e8) return 100;
  return 50;
}

function gasForChain(chain: string | undefined): string {
  if (!chain) return '$0.50';
  const c = chain.trim().toLowerCase();
  if (c === 'ethereum') return '$12';
  if (c === 'solana') return '$0.05';
  if (
    c === 'arbitrum' ||
    c === 'base' ||
    c === 'optimism' ||
    c === 'polygon' ||
    c === 'bnb chain' ||
    c === 'bnb' ||
    c === 'bsc'
  ) {
    return '$1';
  }
  return '$0.50';
}

/**
 * Produces 7 actionable farming steps tailored to protocol characteristics.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const mainChain = Array.isArray(p.chains) && p.chains.length > 0 ? p.chains[0] : undefined;
  const gas = gasForChain(mainChain);
  const capital = capitalTier(p.tvl_usd);

  let holdDays = 30;
  if (age === null || age === undefined) {
    holdDays = 30;
  } else if (age < 180) {
    holdDays = 60;
  } else if (age < 365) {
    holdDays = 45;
  } else {
    holdDays = 30;
  }

  return [
    stepText({
      text: 'Create a fresh dedicated wallet and record recovery seed phrase offline.',
      cost: 'Under $3 gas',
      time: '5 minutes',
    }),
    stepText({
      text: `Execute primary protocol action: ${actionForCategory(p.category)}.`,
      cost: `$${capital} capital + ${gas} gas`,
      time: '15 minutes',
    }),
    stepText({
      text: `Execute secondary interaction: ${secondActionForCategory(p.category)}.`,
      cost: `${gas} gas`,
      time: '10 minutes',
    }),
    stepText({
      text: 'Maintain weekly cadence with one qualifying interaction.',
      cost: `About ${gas} gas`,
      time: '10 minutes a week',
    }),
    stepText({
      text: `Hold position for at least ${holdDays} days to establish snapshot tenure.`,
      cost: '$0 capital cost',
      time: `${holdDays} days`,
    }),
    stepText({
      text: "Check the protocol's own points/rewards dashboard, claim strictly from published links, and never pay upfront fees to claim.",
      cost: '$0',
      time: '5 minutes',
    }),
    stepText({
      text: 'Exit in two tranches one week apart and record wallet address, timestamps, and transaction hashes in a farm log.',
      cost: `2x ${gas} gas`,
      time: '15 minutes total',
    }),
  ];
}

/**
 * Builds and ranks all rankable and watchlist protocols by implied value descending.
 */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const peers = peerMultiples(snapshot);
  const odds = launchOddsTable(snapshot);
  const watchlistSet = new Set(snapshot.watchlist);

  const chosenMap = new Map<string, SnapshotProtocol>();

  for (const p of snapshot.protocols) {
    if (isRankable(p) || watchlistSet.has(p.slug)) {
      chosenMap.set(p.slug, p);
    }
  }

  const scoredRows: Omit<BoardRow, 'rank'>[] = [];

  for (const p of chosenMap.values()) {
    const iv = impliedValue(p, snapshot.as_of, peers, odds);
    const steps = farmSteps(p, iv.age_days);

    scoredRows.push({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: [...p.chains],
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      age_days: iv.age_days,
      implied_value_usd: iv.implied_value_usd,
      raw_implied_usd: iv.raw_implied_usd,
      launch_odds: iv.launch_odds,
      model: iv.model,
      farm_steps: steps,
    });
  }

  scoredRows.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) {
      return b.implied_value_usd - a.implied_value_usd;
    }
    return a.slug.localeCompare(b.slug);
  });

  return scoredRows.map((row, index) => ({
    ...row,
    rank: index + 1,
  }));
}

/**
 * Selects top already-tokenized protocols for market benchmarking.
 */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  const filtered = snapshot.protocols.filter(
    p => !isPreToken(p) && p.category !== 'CEX'
  );

  filtered.sort((a, b) => {
    const mcapA = a.mcap_usd ?? 0;
    const mcapB = b.mcap_usd ?? 0;
    if (mcapB !== mcapA) {
      return mcapB - mcapA;
    }
    const tvlA = a.tvl_usd ?? 0;
    const tvlB = b.tvl_usd ?? 0;
    return tvlB - tvlA;
  });

  return filtered.slice(0, LIVE_ROWS).map(p => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: [...p.chains],
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd,
    change_7d: p.change_7d,
  }));
}

/**
 * Assembles full board rankings and compact radar export data.
 */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const peers = peerMultiples(snapshot);
  const watchlistSet = new Set(snapshot.watchlist);

  const radarRows: RadarRow[] = board.map(r => ({
    rank: r.rank,
    slug: r.slug,
    name: r.name,
    category: r.category,
    chains: [...r.chains],
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    listed_at: r.listed_at,
    age_days: r.age_days,
    implied_value_usd: r.implied_value_usd,
    raw_implied_usd: r.raw_implied_usd,
    launch_odds: r.launch_odds,
    peer_multiple: r.model.peer_multiple,
    growth_multiplier: r.model.growth_multiplier,
    maturity_multiplier: r.model.maturity_multiplier,
    breadth_multiplier: r.model.breadth_multiplier,
    farm_steps: [...r.farm_steps],
  }));

  const earlySize = board.filter(r => !watchlistSet.has(r.slug)).length;

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: earlySize,
    live_size: live.length,
    global_multiple: round4(peers.globalMultiple),
    categories: categoryTotals(board),
    rows: radarRows,
    live,
  };

  return { board, radar };
}

/**
 * Parses and validates input JSON text into a typed Snapshot structure.
 */
export function parseSnapshot(text: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new SnapshotError(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SnapshotError('Snapshot root must be a JSON object');
  }

  const obj = parsed as Record<string, unknown>;

  if (typeof obj.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.as_of)) {
    throw new SnapshotError('Snapshot as_of must be a date string formatted YYYY-MM-DD');
  }

  if (typeof obj.source !== 'string' || obj.source.trim().length === 0) {
    throw new SnapshotError('Snapshot source must be a non-empty string');
  }

  if (
    typeof obj.floor_usd !== 'number' ||
    !Number.isSafeInteger(obj.floor_usd) ||
    obj.floor_usd <= 0
  ) {
    throw new SnapshotError('Snapshot floor_usd must be a positive safe integer');
  }

  if (!Array.isArray(obj.protocols)) {
    throw new SnapshotError('Snapshot protocols must be an array');
  }

  const protocols: SnapshotProtocol[] = [];
  for (let i = 0; i < obj.protocols.length; i++) {
    const item = obj.protocols[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new SnapshotError(`Snapshot protocol at index ${i} must be an object`);
    }
    const p = item as Record<string, unknown>;

    if (typeof p.slug !== 'string' || p.slug.trim().length === 0) {
      throw new SnapshotError(`Snapshot protocol at index ${i} has invalid slug`);
    }

    if (typeof p.name !== 'string' || p.name.trim().length === 0) {
      throw new SnapshotError(`Snapshot protocol at index ${i} has invalid name`);
    }

    if (typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd) || p.tvl_usd < 0) {
      throw new SnapshotError(`Snapshot protocol at index ${i} has invalid tvl_usd`);
    }

    const category =
      typeof p.category === 'string' && p.category.trim().length > 0 ? p.category : null;

    let chains: string[] = [];
    if (Array.isArray(p.chains)) {
      chains = p.chains.filter((c): c is string => typeof c === 'string' && c.trim().length > 0);
    }

    const change_7d =
      typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null;

    const mcap_usd =
      typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) && p.mcap_usd >= 0
        ? p.mcap_usd
        : null;

    let listed_at: string | null = null;
    if (typeof p.listed_at === 'string' && p.listed_at.trim().length > 0) {
      listed_at = p.listed_at.trim();
    } else if (typeof p.listed_at === 'number' && Number.isFinite(p.listed_at)) {
      listed_at = String(p.listed_at);
    }

    const gecko_id =
      typeof p.gecko_id === 'string' && p.gecko_id.trim().length > 0 ? p.gecko_id : null;

    const symbol =
      typeof p.symbol === 'string' && p.symbol.trim().length > 0 ? p.symbol : null;

    protocols.push({
      slug: p.slug.trim(),
      name: p.name.trim(),
      category,
      chains,
      tvl_usd: p.tvl_usd,
      change_7d,
      mcap_usd,
      listed_at,
      gecko_id,
      symbol,
    });
  }

  if (!Array.isArray(obj.watchlist)) {
    throw new SnapshotError('Snapshot watchlist must be an array');
  }

  const watchlist: string[] = [];
  for (let i = 0; i < obj.watchlist.length; i++) {
    const item = obj.watchlist[i];
    if (typeof item !== 'string') {
      throw new SnapshotError(`Snapshot watchlist item at index ${i} must be a string`);
    }
    watchlist.push(item);
  }

  return {
    as_of: obj.as_of,
    source: obj.source,
    floor_usd: obj.floor_usd,
    protocols,
    watchlist,
  };
}

/**
 * Validates board invariants against the snapshot and returns a diagnostic message or null.
 */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const boardSlugs = new Set(board.map(r => r.slug));
  const missingWatchlist = snapshot.watchlist.filter(s => !boardSlugs.has(s));
  if (missingWatchlist.length > 0) {
    return `Missing watchlist slugs in board: ${missingWatchlist.join(', ')}`;
  }

  for (let i = 0; i < board.length; i++) {
    if (board[i].rank !== i + 1) {
      return `Invalid rank at index ${i}: expected ${i + 1}, found ${board[i].rank}`;
    }
  }

  for (let i = 0; i < board.length - 1; i++) {
    if (board[i].implied_value_usd < board[i + 1].implied_value_usd) {
      return `Implied value is rising with rank at row ${board[i].rank} -> ${board[i + 1].rank} (${board[i].implied_value_usd} < ${board[i + 1].implied_value_usd})`;
    }
  }

  if (board.length > 1 && board.every(r => r.implied_value_usd === board[0].implied_value_usd)) {
    return 'All implied values in board are equal';
  }

  for (const row of board) {
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `Row ${row.slug} has farm_steps count ${row.farm_steps?.length ?? 0} outside allowed range [3, 12]`;
    }
    for (let j = 0; j < row.farm_steps.length; j++) {
      const step = row.farm_steps[j];
      if (typeof step !== 'string' || step.length < 20 || step.length > 600) {
        return `Row ${row.slug} step ${j + 1} length ${step?.length ?? 0} outside allowed range [20, 600]`;
      }
    }
  }

  for (const row of board) {
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `Row ${row.slug} implied_value_usd (${row.implied_value_usd}) is not a positive safe integer`;
    }
  }

  return null;
}

/**
 * Combined expected value by category, strongest first: the dashboard's category strip and a
 * cross-check that no single category quietly dominates the board's claim.
 */
export function categoryTotals(board: BoardRow[]): { category: string; rows: number; expected_usd: number }[] {
  const totals = new Map<string, { rows: number; expected: number }>();
  for (const row of board) {
    const key = row.category ?? 'Uncategorised';
    const entry = totals.get(key) ?? { rows: 0, expected: 0 };
    entry.rows += 1;
    entry.expected += row.implied_value_usd;
    totals.set(key, entry);
  }
  return [...totals.entries()]
    .map(([category, v]) => ({ category, rows: v.rows, expected_usd: v.expected }))
    .sort((a, b) => b.expected_usd - a.expected_usd || (a.category < b.category ? -1 : 1));
}

/**
 * Returns the JavaScript snippet assigning the radar object to window.RADAR.
 */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
