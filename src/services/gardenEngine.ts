import type {
  ActivityTarget,
  GardenRegionId,
  GardenState,
  GardenTransaction,
  PlantedCrop,
  TileFootprint,
  UniverseState,
} from '../types/universe';
import {
  COLLECTION_MILESTONES,
  DAILY_GARDEN_COIN_CAP,
  DEFAULT_ACTIVITY_COIN_REWARDS,
  GARDEN_ACHIEVEMENTS,
  GARDEN_CATALOG_MAP,
  GARDEN_GRID_SIZE,
  GARDEN_QUESTS,
  GARDEN_REGIONS,
  GARDEN_REGION_MAP,
  MAX_VISIBLE_TRANSACTIONS,
  REFUND_RATIO,
  TILE_HEIGHT,
  TILE_WIDTH,
} from './gardenCatalog';
import {
  DAILY_CHAMPION_COIN_BONUS,
  LEGACY_BASELINE_MARKER,
  evaluateDailyCompletionStatus,
  getActivityMinutesForDate,
  getActivityTargetMinutesForDate,
} from './metrics';
import { getLocalDateKey, getOffsetDateKey } from './calculations';

// ---------------------------------------------------------------------------
// Geometry & Half-Open Footprint Math
// ---------------------------------------------------------------------------

export function footprintsOverlap(a: TileFootprint, b: TileFootprint): boolean {
  return (
    a.originX < b.originX + b.width &&
    a.originX + a.width > b.originX &&
    a.originY < b.originY + b.height &&
    a.originY + a.height > b.originY
  );
}

export function isFootprintInsideRegion(fp: TileFootprint, region: TileFootprint): boolean {
  return (
    fp.originX >= region.originX &&
    fp.originY >= region.originY &&
    fp.originX + fp.width <= region.originX + region.width &&
    fp.originY + fp.height <= region.originY + region.height
  );
}

export function isFootprintInBounds(fp: TileFootprint): boolean {
  return (
    Number.isInteger(fp.originX) &&
    Number.isInteger(fp.originY) &&
    Number.isInteger(fp.width) &&
    Number.isInteger(fp.height) &&
    fp.width >= 1 &&
    fp.height >= 1 &&
    fp.originX >= 0 &&
    fp.originY >= 0 &&
    fp.originX + fp.width <= GARDEN_GRID_SIZE &&
    fp.originY + fp.height <= GARDEN_GRID_SIZE
  );
}

export function isFootprintUnlocked(fp: TileFootprint, unlockedRegions: readonly GardenRegionId[]): boolean {
  if (!isFootprintInBounds(fp)) return false;
  for (let y = fp.originY; y < fp.originY + fp.height; y++) {
    for (let x = fp.originX; x < fp.originX + fp.width; x++) {
      const covered = unlockedRegions.some((rid) => {
        const reg = GARDEN_REGION_MAP.get(rid);
        return reg ? isFootprintInsideRegion({ originX: x, originY: y, width: 1, height: 1 }, reg) : false;
      });
      if (!covered) return false;
    }
  }
  return true;
}

export function tileToIso(tileX: number, tileY: number): { x: number; y: number } {
  return {
    x: (tileX - tileY) * (TILE_WIDTH / 2),
    y: (tileX + tileY) * (TILE_HEIGHT / 2),
  };
}

export function isoToTile(worldX: number, worldY: number): { tileX: number; tileY: number } {
  const halfW = TILE_WIDTH / 2;
  const halfH = TILE_HEIGHT / 2;
  const tileX = Math.floor((worldX / halfW + worldY / halfH) / 2);
  const tileY = Math.floor((worldY / halfH - worldX / halfW) / 2);
  return { tileX, tileY };
}

export function hasCollision(
  garden: Pick<GardenState, 'plantedCrops' | 'placedObjects'>,
  fp: TileFootprint,
  ignoreObjectId?: string
): boolean {
  for (const obj of garden.placedObjects) {
    if (ignoreObjectId && obj.id === ignoreObjectId) continue;
    if (obj.itemId === 'dec-path') continue; // Paths never block solid placement underneath
    if (footprintsOverlap(fp, obj)) return true;
  }
  for (const crop of garden.plantedCrops) {
    if (ignoreObjectId && crop.id === ignoreObjectId) continue;
    if (footprintsOverlap(fp, crop)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Garden Level & XP Curve (Separate from Profile XP)
// ---------------------------------------------------------------------------

export function getXpForNextGardenLevel(level: number): number {
  const safeLvl = Math.max(1, Math.floor(level));
  return 80 + (safeLvl - 1) * 45;
}

export function getGardenLevelInfo(totalXp: number): {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPercent: number;
} {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (level < 99) {
    const needed = getXpForNextGardenLevel(level);
    if (remaining < needed) {
      return {
        level,
        xpIntoLevel: remaining,
        xpForNextLevel: needed,
        progressPercent: Math.min(100, Math.round((remaining / needed) * 100)),
      };
    }
    remaining -= needed;
    level += 1;
  }
  return { level: 99, xpIntoLevel: remaining, xpForNextLevel: 1, progressPercent: 100 };
}

// ---------------------------------------------------------------------------
// Real-Time Plant Growth (Deterministic UTC Epoch Math)
// ---------------------------------------------------------------------------

export type PlantGrowthStage = 'seed' | 'sprout' | 'young' | 'growing' | 'mature';

export function getPlantGrowthInfo(
  crop: Pick<PlantedCrop, 'plantedAtIso' | 'growthDurationHours'>,
  nowMs: number = Date.now()
): {
  progress: number;
  stage: PlantGrowthStage;
  stageIndex: 1 | 2 | 3 | 4 | 5;
  remainingMs: number;
  isMature: boolean;
} {
  const plantedMs = Date.parse(crop.plantedAtIso);
  const durationMs = Math.max(1, crop.growthDurationHours) * 3_600_000;
  const elapsedMs = Number.isFinite(plantedMs) ? Math.max(0, nowMs - plantedMs) : 0;
  const progress = Math.min(1, Math.max(0, elapsedMs / durationMs));
  const remainingMs = Math.max(0, durationMs - elapsedMs);

  let stage: PlantGrowthStage = 'seed';
  let stageIndex: 1 | 2 | 3 | 4 | 5 = 1;
  if (progress >= 1) {
    stage = 'mature';
    stageIndex = 5;
  } else if (progress >= 0.7) {
    stage = 'growing';
    stageIndex = 4;
  } else if (progress >= 0.4) {
    stage = 'young';
    stageIndex = 3;
  } else if (progress >= 0.15) {
    stage = 'sprout';
    stageIndex = 2;
  }

  return { progress, stage, stageIndex, remainingMs, isMature: progress >= 1 };
}

export function formatRemainingGrowth(remainingMs: number): string {
  if (remainingMs <= 0) return 'Mature';
  const totalMins = Math.ceil(remainingMs / 60_000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

// ---------------------------------------------------------------------------
// Garden Coin Economy (All-or-Nothing 150/day Cap, Namaj Excluded)
// ---------------------------------------------------------------------------

export function getActivityCoinReward(activity: Pick<ActivityTarget, 'id' | 'dailyTargetMinutes'>): number {
  const preset = DEFAULT_ACTIVITY_COIN_REWARDS[activity.id];
  if (preset !== undefined) return preset;
  const scaled = Math.round(activity.dailyTargetMinutes / 6);
  return Math.max(5, Math.min(45, scaled));
}

export function getEarnedActivityCoinsForDate(garden: GardenState, dateKey: string): number {
  let txSum = 0;
  for (const tx of garden.transactions) {
    if (tx.kind === 'activity_reward' && tx.dateKey === dateKey && tx.amount > 0) {
      txSum += tx.amount;
    }
  }
  const durable = garden.dailyCoinTotals?.[dateKey] ?? 0;
  return Math.max(durable, txSum);
}

export function appendGardenTransaction(
  transactions: GardenTransaction[],
  tx: GardenTransaction
): GardenTransaction[] {
  return [tx, ...transactions].slice(0, MAX_VISIBLE_TRANSACTIONS);
}

export interface ActivityCoinClaimResult {
  garden: GardenState;
  claimedCount: number;
  coinsAwarded: number;
  blockedByCap: { activityName: string; reward: number; remainingCap: number }[];
}

/**
 * Claims qualifying Activity Target Coin rewards for a given local date.
 * - Uses permanent `claimedRewardKeys` (`coin-act-${activityId}-${dateKey}`)
 * - All-or-nothing 150/day cap: rejects an entire reward if it would exceed the cap
 * - Namaj Tracker is strictly ignored
 */
export function claimEligibleActivityCoins(
  state: Pick<
    UniverseState,
    'garden' | 'activityTargets' | 'focusSessions' | 'manualActivityLogs' | 'namajLogs' | 'journalEntries' | 'diaryPages' | 'tasks'
  >,
  dateKey: string,
  nowIso: string = new Date().toISOString(),
  todayKey: string = getLocalDateKey()
): ActivityCoinClaimResult {
  let garden = state.garden;
  if (dateKey > todayKey) {
    return { garden, claimedCount: 0, coinsAwarded: 0, blockedByCap: [] };
  }
  let earnedToday = getEarnedActivityCoinsForDate(garden, dateKey);
  let claimedCount = 0;
  let coinsAwarded = 0;
  const blockedByCap: { activityName: string; reward: number; remainingCap: number }[] = [];

  let nextCoins = garden.coins;
  let nextClaimedKeys = garden.claimedRewardKeys;
  let nextDailyTotals = garden.dailyCoinTotals;
  let nextTransactions = garden.transactions;

  const activeTargets = [...(state.activityTargets ?? [])]
    .filter((a) => !a.archived && a.enabled)
    .sort((a, b) => a.order - b.order);

  for (const activity of activeTargets) {
    const claimKey = `coin-act-${activity.id}-${dateKey}`;
    if (nextClaimedKeys[claimKey]) continue;

    const mins = getActivityMinutesForDate(state, activity.id, dateKey);
    if (mins.totalMinutes < getActivityTargetMinutesForDate(activity, dateKey)) continue;

    const reward = getActivityCoinReward(activity);
    const remainingCap = Math.max(0, DAILY_GARDEN_COIN_CAP - earnedToday);

    // All-or-nothing cap check: reject full reward if it cannot fit under 150/day
    if (earnedToday + reward > DAILY_GARDEN_COIN_CAP) {
      blockedByCap.push({ activityName: activity.name, reward, remainingCap });
      continue;
    }

    if (nextClaimedKeys === garden.claimedRewardKeys) {
      nextClaimedKeys = { ...garden.claimedRewardKeys };
    }
    if (!nextDailyTotals || nextDailyTotals === garden.dailyCoinTotals) {
      nextDailyTotals = { ...(garden.dailyCoinTotals ?? {}) };
    }
    nextClaimedKeys[claimKey] = nowIso;
    nextCoins += reward;
    earnedToday += reward;
    nextDailyTotals[dateKey] = earnedToday;
    coinsAwarded += reward;
    claimedCount += 1;

    nextTransactions = appendGardenTransaction(nextTransactions, {
      id: `gtx-${claimKey}`,
      dateKey,
      createdAt: nowIso,
      kind: 'activity_reward',
      sourceKey: claimKey,
      labelSnapshot: `${activity.name} daily target reached`,
      amount: reward,
    });
  }

  // Daily Champion Coin bonus (+20 Coins) when all 5 default activities are complete, respecting 150/day cap
  const champClaimKey = `coin-daily-champ-${dateKey}`;
  const dailyStatus = evaluateDailyCompletionStatus(state, dateKey);
  if (dailyStatus.isDailyChampion && !nextClaimedKeys[champClaimKey]) {
    const remainingCap = Math.max(0, DAILY_GARDEN_COIN_CAP - earnedToday);
    if (earnedToday + DAILY_CHAMPION_COIN_BONUS <= DAILY_GARDEN_COIN_CAP) {
      if (nextClaimedKeys === garden.claimedRewardKeys) {
        nextClaimedKeys = { ...garden.claimedRewardKeys };
      }
      if (!nextDailyTotals || nextDailyTotals === garden.dailyCoinTotals) {
        nextDailyTotals = { ...(garden.dailyCoinTotals ?? {}) };
      }
      nextClaimedKeys[champClaimKey] = nowIso;
      nextCoins += DAILY_CHAMPION_COIN_BONUS;
      earnedToday += DAILY_CHAMPION_COIN_BONUS;
      nextDailyTotals[dateKey] = earnedToday;
      coinsAwarded += DAILY_CHAMPION_COIN_BONUS;
      claimedCount += 1;
      nextTransactions = appendGardenTransaction(nextTransactions, {
        id: `gtx-${champClaimKey}`,
        dateKey,
        createdAt: nowIso,
        kind: 'activity_reward',
        sourceKey: champClaimKey,
        labelSnapshot: 'Daily Champion bonus (all 5 targets)',
        amount: DAILY_CHAMPION_COIN_BONUS,
      });
    } else {
      blockedByCap.push({
        activityName: 'Daily Champion bonus',
        reward: DAILY_CHAMPION_COIN_BONUS,
        remainingCap,
      });
    }
  }

  if (claimedCount > 0) {
    garden = {
      ...garden,
      coins: nextCoins,
      claimedRewardKeys: nextClaimedKeys,
      dailyCoinTotals: nextDailyTotals,
      transactions: nextTransactions,
    };
  }

  return { garden, claimedCount, coinsAwarded, blockedByCap };
}

// ---------------------------------------------------------------------------
// Automatic Discovery, First-Maturity & Milestone XP Reconciliation
// (Never triggered by Collect! Collect grants 0 XP, 0 Coins.)
// ---------------------------------------------------------------------------

export interface GardenProgressionResult {
  garden: GardenState;
  xpAdded: number;
  newlyDiscovered: string[];
  newlyMatured: string[];
  newlyUnlockedAchievements: string[];
}

export function reconcileGardenProgression(
  garden: GardenState,
  nowMs: number = Date.now(),
  nowIso: string = new Date(nowMs).toISOString()
): GardenProgressionResult {
  let xpAdded = 0;
  let nextDiscovered = garden.discoveredSpecies;
  let nextClaimedXp = garden.claimedXpKeys;
  let nextAchievements = garden.unlockedAchievements;
  const newlyDiscovered: string[] = [];
  const newlyMatured: string[] = [];
  const newlyUnlockedAchievements: string[] = [];

  const ensureClaimedCopy = () => {
    if (nextClaimedXp === garden.claimedXpKeys) nextClaimedXp = { ...garden.claimedXpKeys };
  };
  const ensureDiscoveredCopy = () => {
    if (nextDiscovered === garden.discoveredSpecies) nextDiscovered = { ...garden.discoveredSpecies };
  };
  const ensureAchCopy = () => {
    if (nextAchievements === garden.unlockedAchievements) nextAchievements = { ...garden.unlockedAchievements };
  };

  for (const crop of garden.plantedCrops) {
    const def = GARDEN_CATALOG_MAP.get(crop.itemId);
    if (!def) continue;

    // 1. First species discovery (automatic when species exists in plantedCrops)
    if (!nextDiscovered[crop.itemId]) {
      ensureDiscoveredCopy();
      nextDiscovered[crop.itemId] = nowIso;
      newlyDiscovered.push(crop.itemId);
    }
    const discoverKey = `g-discover-${crop.itemId}`;
    if (!nextClaimedXp[discoverKey] && def.discoverXp) {
      ensureClaimedCopy();
      nextClaimedXp[discoverKey] = nowIso;
      xpAdded += def.discoverXp;
    }

    // 2. First species maturity (automatic when progress >= 1 — NOT on Collect!)
    const growth = getPlantGrowthInfo(crop, nowMs);
    if (growth.isMature) {
      const matureKey = `g-first-mature-${crop.itemId}`;
      if (!nextClaimedXp[matureKey] && def.firstMatureXp) {
        ensureClaimedCopy();
        nextClaimedXp[matureKey] = nowIso;
        xpAdded += def.firstMatureXp;
        newlyMatured.push(crop.itemId);
      }
    }
  }

  // 3. Collection milestones (permanent, once ever)
  const discoveredCount = Object.keys(nextDiscovered).length;
  for (const ms of COLLECTION_MILESTONES) {
    if (discoveredCount >= ms.count && !nextClaimedXp[ms.key]) {
      ensureClaimedCopy();
      nextClaimedXp[ms.key] = nowIso;
      xpAdded += ms.xp;
    }
  }

  // 4. Permanent Garden Achievements (0 duplicate unlock)
  const matureCount = garden.plantedCrops.filter((c) => getPlantGrowthInfo(c, nowMs).isMature).length;
  const placedCount = garden.placedObjects.length;
  const regionCount = garden.unlockedRegions.length;

  for (const ach of GARDEN_ACHIEVEMENTS) {
    if (nextAchievements[ach.id]) continue;
    let met = false;
    if (ach.id === 'gach-first-sprout') met = garden.plantedCrops.length >= 1;
    else if (ach.id === 'gach-first-bloom') met = matureCount >= 1;
    else if (ach.id === 'gach-decorator') met = placedCount >= 10;
    else if (ach.id === 'gach-pioneer') met = regionCount >= 2;
    else if (ach.id === 'gach-collector') met = discoveredCount >= 5;

    if (met) {
      ensureAchCopy();
      nextAchievements[ach.id] = nowIso;
      newlyUnlockedAchievements.push(ach.id);
    }
  }

  if (
    xpAdded === 0 &&
    nextDiscovered === garden.discoveredSpecies &&
    nextClaimedXp === garden.claimedXpKeys &&
    nextAchievements === garden.unlockedAchievements
  ) {
    return { garden, xpAdded: 0, newlyDiscovered, newlyMatured, newlyUnlockedAchievements };
  }

  return {
    xpAdded,
    newlyDiscovered,
    newlyMatured,
    newlyUnlockedAchievements,
    garden: {
      ...garden,
      xp: garden.xp + xpAdded,
      discoveredSpecies: nextDiscovered,
      claimedXpKeys: nextClaimedXp,
      unlockedAchievements: nextAchievements,
    },
  };
}

// ---------------------------------------------------------------------------
// Shop Purchase & Refund Validation (Atomic, Zero XP)
// ---------------------------------------------------------------------------

export function getRefundUnitPrice(price: number): number {
  return Math.max(1, Math.floor(price * REFUND_RATIO));
}

export function purchaseGardenItemPure(
  garden: GardenState,
  itemId: string,
  quantity: number,
  dateKey: string,
  nowIso: string = new Date().toISOString()
): { ok: true; garden: GardenState; cost: number } | { ok: false; error: string } {
  const def = GARDEN_CATALOG_MAP.get(itemId);
  if (!def) return { ok: false, error: 'Item not found in shop catalogue.' };
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    return { ok: false, error: 'Quantity must be a whole number between 1 and 99.' };
  }
  const levelInfo = getGardenLevelInfo(garden.xp);
  if (levelInfo.level < def.unlockLevel) {
    return { ok: false, error: `Requires Garden Level ${def.unlockLevel}.` };
  }
  const cost = def.price * quantity;
  if (garden.coins < cost) {
    return { ok: false, error: `Need ${cost} Coins (you have ${garden.coins}).` };
  }

  const nextInventory = {
    ...garden.inventory,
    [itemId]: (garden.inventory[itemId] ?? 0) + quantity,
  };

  const tx: GardenTransaction = {
    id: `gtx-buy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    dateKey,
    createdAt: nowIso,
    kind: 'purchase',
    labelSnapshot: `Bought ${quantity}× ${def.name}`,
    amount: -cost,
  };

  return {
    ok: true,
    cost,
    garden: {
      ...garden,
      coins: garden.coins - cost,
      inventory: nextInventory,
      transactions: appendGardenTransaction(garden.transactions, tx),
    },
  };
}

export function refundGardenItemPure(
  garden: GardenState,
  itemId: string,
  quantity: number,
  dateKey: string,
  nowIso: string = new Date().toISOString()
): { ok: true; garden: GardenState; refundAmount: number } | { ok: false; error: string } {
  const def = GARDEN_CATALOG_MAP.get(itemId);
  if (!def) return { ok: false, error: 'Item not found in catalogue.' };
  if (!Number.isInteger(quantity) || quantity < 1) {
    return { ok: false, error: 'Quantity must be a positive integer.' };
  }
  const owned = garden.inventory[itemId] ?? 0;
  if (owned < quantity) {
    return { ok: false, error: 'Not enough unplaced items in inventory.' };
  }

  const refundAmount = getRefundUnitPrice(def.price) * quantity;
  const nextInventory = { ...garden.inventory };
  const remaining = owned - quantity;
  if (remaining > 0) nextInventory[itemId] = remaining;
  else delete nextInventory[itemId];

  const tx: GardenTransaction = {
    id: `gtx-ref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    dateKey,
    createdAt: nowIso,
    kind: 'refund',
    labelSnapshot: `Refunded ${quantity}× ${def.name} (60%)`,
    amount: refundAmount,
  };

  return {
    ok: true,
    refundAmount,
    garden: {
      ...garden,
      coins: garden.coins + refundAmount,
      inventory: nextInventory,
      transactions: appendGardenTransaction(garden.transactions, tx),
    },
  };
}

// ---------------------------------------------------------------------------
// Quests Evaluation
// ---------------------------------------------------------------------------

export function getQuestPeriodKey(kind: 'daily' | 'weekly' | 'long_term', dateKey: string): string {
  if (kind === 'daily') return dateKey;
  if (kind === 'long_term') return 'all-time';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return `wk-${getLocalDateKey(dt)}`;
}

export interface EvaluatedGardenQuest {
  id: string;
  kind: 'daily' | 'weekly' | 'long_term';
  title: string;
  description: string;
  coinReward: number;
  xpReward: number;
  current: number;
  target: number;
  periodKey: string;
  claimKey: string;
  completed: boolean;
  claimed: boolean;
}

function isoToLocalDateKey(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return getLocalDateKey(new Date(ms));
}

export function evaluateGardenQuests(
  garden: GardenState,
  todayKey: string = getLocalDateKey(),
  nowMs: number = Date.now()
): EvaluatedGardenQuest[] {
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const baseDate = ty && tm && td ? new Date(ty, tm - 1, td) : new Date(nowMs);
  const weekKeys = new Set(Array.from({ length: 7 }, (_, i) => getOffsetDateKey(i - 6, baseDate)));

  // Use durable dailyCoinTotals when available so dq-activity survives >500 transaction trims
  const actRewardsTodayFromTx = garden.transactions.filter(
    (t) => t.kind === 'activity_reward' && t.dateKey === todayKey
  ).length;
  const actRewardsTodayFromKeys = Object.keys(garden.claimedRewardKeys).filter(
    (k) =>
      k.startsWith('coin-act-') &&
      k.endsWith(`-${todayKey}`) &&
      garden.claimedRewardKeys[k] !== LEGACY_BASELINE_MARKER
  ).length;
  const actRewardsToday = Math.max(actRewardsTodayFromTx, actRewardsTodayFromKeys);

  const placedToday =
    garden.plantedCrops.filter((c) => isoToLocalDateKey(c.plantedAtIso) === todayKey).length +
    garden.placedObjects.filter((o) => !o.protected && isoToLocalDateKey(o.placedAtIso) === todayKey).length;
  const collectedToday = garden.plantedCrops.filter(
    (c) => c.collectedAtIso && isoToLocalDateKey(c.collectedAtIso) === todayKey
  ).length;

  const rewardDaysSet = new Set(
    garden.transactions
      .filter((t) => t.kind === 'activity_reward' && weekKeys.has(t.dateKey))
      .map((t) => t.dateKey)
  );
  for (const key of Object.keys(garden.claimedRewardKeys)) {
    if (garden.claimedRewardKeys[key] === LEGACY_BASELINE_MARKER) continue;
    const m = /-(\d{4}-\d{2}-\d{2})$/.exec(key);
    if (m && key.startsWith('coin-act-') && weekKeys.has(m[1])) {
      rewardDaysSet.add(m[1]);
    }
  }
  const rewardDaysThisWeek = rewardDaysSet.size;

  const matureCount = garden.plantedCrops.filter((c) => getPlantGrowthInfo(c, nowMs).isMature).length;
  const discoveredCount = Object.keys(garden.discoveredSpecies).length;

  return GARDEN_QUESTS.map((q) => {
    const periodKey = getQuestPeriodKey(q.kind, todayKey);
    const claimKey = `${q.id}::${periodKey}`;
    let current = 0;

    if (q.id === 'dq-activity') current = actRewardsToday;
    else if (q.id === 'dq-place') current = placedToday;
    else if (q.id === 'dq-collect') current = collectedToday;
    else if (q.id === 'wq-steady') current = rewardDaysThisWeek;
    else if (q.id === 'wq-bloom') current = matureCount;
    else if (q.id === 'lq-first-bloom') current = matureCount;
    else if (q.id === 'lq-land-steward') current = garden.unlockedRegions.length;
    else if (q.id === 'lq-botanist') current = discoveredCount;

    const claimed = Boolean(garden.claimedQuestKeys[claimKey]);
    return {
      ...q,
      current: Math.min(q.target, current),
      periodKey,
      claimKey,
      completed: current >= q.target,
      claimed,
    };
  });
}

export function getNextRegionToUnlock(garden: GardenState) {
  return GARDEN_REGIONS.find((r) => !garden.unlockedRegions.includes(r.id)) ?? null;
}
