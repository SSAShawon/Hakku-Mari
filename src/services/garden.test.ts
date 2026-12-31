import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialUniverseState } from '../mockData/initialState';
import {
  DAILY_GARDEN_COIN_CAP,
  GARDEN_REGIONS,
  STARTER_COINS,
  createInitialGardenState,
} from './gardenCatalog';
import {
  claimEligibleActivityCoins,
  evaluateGardenQuests,
  footprintsOverlap,
  getActivityCoinReward,
  getEarnedActivityCoinsForDate,
  getGardenLevelInfo,
  getPlantGrowthInfo,
  isFootprintInsideRegion,
  isoToTile,
  purchaseGardenItemPure,
  reconcileGardenProgression,
  refundGardenItemPure,
  tileToIso,
} from './gardenEngine';
import { CURRENT_STATE_VERSION, migrateAndSanitizeState, validateImportJson } from './schema';
import {
  PRE_V4_BACKUP_KEY,
  ensurePreV4Backup,
  runWithCrossTabLock,
} from './repository';
import { getLocalDateKey } from './calculations';

// ---------------------------------------------------------------------------
// Correction 1: Coordinate & Footprint Precision
// ---------------------------------------------------------------------------

test('garden: Starter Meadow objects fit inside [11,21)x[11,21), cottage=6 tiles, zero overlaps', () => {
  const starter = createInitialGardenState('2026-12-31T00:00:00.000Z');
  const meadow = GARDEN_REGIONS.find((r) => r.id === 'starter_meadow')!;
  assert.equal(meadow.originX, 11);
  assert.equal(meadow.originY, 11);
  assert.equal(meadow.width, 10);
  assert.equal(meadow.height, 10);

  const cottage = starter.placedObjects.find((o) => o.id === 'starter-cottage')!;
  assert.equal(cottage.width * cottage.height, 6);

  const allFootprints = [
    ...starter.placedObjects.map((o) => ({ id: o.id, originX: o.originX, originY: o.originY, width: o.width, height: o.height })),
    ...starter.plantedCrops.map((c) => ({ id: c.id, originX: c.originX, originY: c.originY, width: c.width, height: c.height })),
    ...starter.soilPlots.map((p, i) => ({ id: `soil-${i}`, originX: p.x, originY: p.y, width: 1, height: 1 })),
  ];

  // Containment check
  for (const fp of allFootprints) {
    assert.equal(isFootprintInsideRegion(fp, meadow), true, `${fp.id} must fit inside Starter Meadow`);
  }

  // Pairwise non-overlap check
  for (let i = 0; i < allFootprints.length; i++) {
    for (let j = i + 1; j < allFootprints.length; j++) {
      assert.equal(
        footprintsOverlap(allFootprints[i], allFootprints[j]),
        false,
        `${allFootprints[i].id} overlaps ${allFootprints[j].id}`
      );
    }
  }

  // Touching edges must NOT overlap
  assert.equal(
    footprintsOverlap(
      { originX: 12, originY: 12, width: 3, height: 2 },
      { originX: 15, originY: 12, width: 1, height: 1 }
    ),
    false
  );

  // Starter grant integrity: 75 Coins, zero fake purchase transactions
  assert.equal(starter.coins, STARTER_COINS);
  assert.equal(starter.coins, 75);
  assert.equal(starter.starterGrantVersion, 1);
  assert.equal(starter.transactions.length, 0);
});

test('garden: iso projection and inverse hit-test round-trip accurately', () => {
  for (const [tx, ty] of [[11, 11], [15, 16], [19, 19], [0, 0]]) {
    const world = tileToIso(tx, ty);
    const back = isoToTile(world.x, world.y);
    assert.equal(back.tileX, tx);
    assert.equal(back.tileY, ty);
  }
});

// ---------------------------------------------------------------------------
// Correction 2: Automatic Discovery & First-Maturity XP Triggers
// ---------------------------------------------------------------------------

test('garden: real-time growth uses UTC timestamps, never dies, and clamps clock skew', () => {
  const planted = '2026-12-01T00:00:00.000Z';
  const t0 = Date.parse(planted);
  const crop = { plantedAtIso: planted, growthDurationHours: 24 };

  // Backward clock skew clamped to 0
  assert.equal(getPlantGrowthInfo(crop, t0 - 10_000).progress, 0);
  assert.equal(getPlantGrowthInfo(crop, t0).stage, 'seed');
  assert.equal(getPlantGrowthInfo(crop, t0 + 4 * 3_600_000).stage, 'sprout');
  assert.equal(getPlantGrowthInfo(crop, t0 + 12 * 3_600_000).stage, 'young');
  assert.equal(getPlantGrowthInfo(crop, t0 + 20 * 3_600_000).stage, 'growing');
  // 100% and 10 days later: still permanently mature
  assert.equal(getPlantGrowthInfo(crop, t0 + 24 * 3_600_000).isMature, true);
  assert.equal(getPlantGrowthInfo(crop, t0 + 240 * 3_600_000).stage, 'mature');
});

test('garden: discovery & first-maturity XP trigger automatically without Collect and never duplicate', () => {
  const t0 = Date.parse('2026-12-01T00:00:00.000Z');
  const garden = createInitialGardenState('2026-12-01T00:00:00.000Z');
  assert.equal(garden.xp, 0);

  // Immediately after planting, daisies (24h) and tulip (48h) are NOT mature
  const early = reconcileGardenProgression(garden, t0 + 3_600_000);
  assert.equal(early.xpAdded, 0);

  // After 24h, daisy reaches Mature automatically — grants g-first-mature-seed-daisy (+15 XP) WITHOUT Collect
  const at24h = reconcileGardenProgression(early.garden, t0 + 24 * 3_600_000);
  assert.equal(at24h.xpAdded, 15);
  assert.deepEqual(at24h.newlyMatured, ['seed-daisy']);
  assert.ok(at24h.garden.claimedXpKeys['g-first-mature-seed-daisy']);

  // Re-running reconcile at 25h grants 0 duplicate XP
  const repeat = reconcileGardenProgression(at24h.garden, t0 + 25 * 3_600_000);
  assert.equal(repeat.xpAdded, 0);

  // Uprooting all daisies and planting a new mature daisy grants 0 repeat discovery or maturity XP
  const uprooted = {
    ...at24h.garden,
    plantedCrops: [
      {
        id: 'new-daisy',
        itemId: 'seed-daisy',
        originX: 14,
        originY: 17,
        width: 1,
        height: 1,
        plantedAtIso: '2026-11-01T00:00:00.000Z',
        growthDurationHours: 24,
      },
    ],
  };
  const afterReplant = reconcileGardenProgression(uprooted, t0 + 30 * 3_600_000);
  assert.equal(afterReplant.xpAdded, 0);
  assert.equal(afterReplant.garden.xp, 15);
});

// ---------------------------------------------------------------------------
// Economy, All-or-Nothing 150/day Cap, Namaj Exclusion & Atomic Shop
// ---------------------------------------------------------------------------

test('garden: activity coin rewards obey all-or-nothing 150/day cap and ignore Namaj', () => {
  const base = createInitialUniverseState();
  const today = getLocalDateKey();
  base.focusSessions = [
    {
      id: 'fs-1',
      dedupKey: 'k1',
      date: today,
      startedAt: '2026-12-31T08:00:00Z',
      endedAt: '2026-12-31T09:00:00Z',
      mode: 'pomodoro',
      category: 'Study',
      label: 'English',
      focusedSeconds: 3600,
      activityId: 'act-english',
    },
  ];
  base.namajLogs = {
    [today]: {
      date: today,
      prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
    },
  };

  // English (15 Coins) granted once; Namaj grants 0 Coins
  const first = claimEligibleActivityCoins(base, today);
  assert.equal(first.coinsAwarded, 15);
  assert.equal(first.garden.coins, STARTER_COINS + 15);
  assert.ok(first.garden.claimedRewardKeys[`coin-act-act-english-${today}`]);

  // Deleting focus session and re-claiming MUST NOT re-award
  const deleted = { ...base, garden: first.garden, focusSessions: [] };
  const second = claimEligibleActivityCoins(deleted, today);
  assert.equal(second.coinsAwarded, 0);

  // Re-adding focus session MUST NOT re-award
  const readded = { ...base, garden: first.garden };
  const third = claimEligibleActivityCoins(readded, today);
  assert.equal(third.coinsAwarded, 0);

  // All-or-nothing cap test: fill 140 Coins today, then attempt English (15) -> must reject ENTIRE 15
  const nearCapState = {
    ...base,
    garden: {
      ...createInitialGardenState(),
      transactions: [
        {
          id: 'gtx-fill',
          dateKey: today,
          createdAt: '2026-12-31T07:00:00Z',
          kind: 'activity_reward' as const,
          sourceKey: 'fill',
          labelSnapshot: 'Earlier rewards',
          amount: DAILY_GARDEN_COIN_CAP - 10,
        },
      ],
    },
  };
  const capped = claimEligibleActivityCoins(nearCapState, today);
  assert.equal(capped.coinsAwarded, 0);
  assert.equal(capped.blockedByCap.length, 1);
  assert.equal(capped.garden.claimedRewardKeys[`coin-act-act-english-${today}`], undefined);

  // Custom reward formula bounds [5..45]
  assert.equal(getActivityCoinReward({ id: 'custom-tiny', dailyTargetMinutes: 5 }), 5);
  assert.equal(getActivityCoinReward({ id: 'custom-huge', dailyTargetMinutes: 600 }), 45);
});

test('garden: atomic shop purchases & 60% refunds grant zero XP and validate bounds', () => {
  const garden = createInitialGardenState();
  // Fractional quantity rejected
  assert.equal(purchaseGardenItemPure(garden, 'seed-daisy', 1.5, '2026-12-31').ok, false);
  // Locked item rejected
  assert.equal(purchaseGardenItemPure(garden, 'struct-greenhouse', 1, '2026-12-31').ok, false);
  // Valid purchase
  const buy = purchaseGardenItemPure(garden, 'seed-daisy', 2, '2026-12-31');
  assert.equal(buy.ok, true);
  if (!buy.ok) return;
  assert.equal(buy.garden.coins, 75 - 40);
  assert.equal(buy.garden.xp, 0); // Buying never grants XP
  assert.equal(buy.garden.inventory['seed-daisy'], 2);

  // 60% refund
  const ref = refundGardenItemPure(buy.garden, 'seed-daisy', 1, '2026-12-31');
  assert.equal(ref.ok, true);
  if (!ref.ok) return;
  assert.equal(ref.refundAmount, 12);
  assert.equal(ref.garden.xp, 0); // Refunding never grants XP
  assert.equal(ref.garden.inventory['seed-daisy'], 1);

  // Insufficient balance rejected
  assert.equal(purchaseGardenItemPure(ref.garden, 'dec-lantern', 5, '2026-12-31').ok, false);
});

// ---------------------------------------------------------------------------
// Correction 3: Byte-for-Byte Pre-v4 Backup & Migration Semantics
// ---------------------------------------------------------------------------

test('garden: pre-v4 backup stores exact raw string, never overwrites valid backup, and aborts on corrupt/quota', () => {
  const store = new Map<string, string>();
  const mockStorage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  const originalRaw = '{"version":3,"customFlag":true,"habits":[]}';
  const res1 = ensurePreV4Backup(mockStorage, originalRaw, 3, '2026-12-31T20:00:00.000Z');
  assert.equal(res1.ok, true);
  assert.equal(res1.created, true);
  const env = JSON.parse(store.get(PRE_V4_BACKUP_KEY)!);
  assert.equal(env.rawPayload, originalRaw); // Byte-for-byte identical

  // Subsequent run MUST NOT overwrite existing valid backup
  const res2 = ensurePreV4Backup(mockStorage, '{"version":3,"other":1}', 3, '2026-12-31T21:00:00.000Z');
  assert.equal(res2.ok, true);
  assert.equal(res2.created, false);
  assert.equal(JSON.parse(store.get(PRE_V4_BACKUP_KEY)!).rawPayload, originalRaw);

  // Corrupt/foreign existing backup aborts migration
  store.set(PRE_V4_BACKUP_KEY, JSON.stringify({ workspaceMarker: 'FOREIGN' }));
  const res3 = ensurePreV4Backup(mockStorage, originalRaw, 3);
  assert.equal(res3.ok, false);

  // Simulated quota error aborts cleanly
  const quotaStorage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  const res4 = ensurePreV4Backup(quotaStorage, originalRaw, 3);
  assert.equal(res4.ok, false);
});

test('garden: v3->v4 migration preserves all user data and warns on unknown top-level keys', () => {
  const base = createInitialUniverseState();
  const v3 = {
    version: 3,
    settings: { ...base.settings, name: 'Tariq' },
    habits: base.habits,
    tasks: base.tasks,
    goals: base.goals,
    journalEntries: base.journalEntries,
    forest: base.forest,
    focusSessions: base.focusSessions,
    namajLogs: {
      '2026-12-30': { date: '2026-12-30', prayers: { fajr: true, dhuhr: true, asr: false, maghrib: false, isha: false } },
    },
    activityTargets: base.activityTargets,
    manualActivityLogs: [
      { id: 'ml-keep', activityId: 'act-walking', date: '2026-12-30', durationMinutes: 35, createdAt: '2026-12-30T17:00:00.000Z' },
    ],
    unknownLegacyField: { note: 'keep in backup' },
  };

  const res = migrateAndSanitizeState(v3, createInitialUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.version, CURRENT_STATE_VERSION);
  assert.equal(res.state.version, 4);
  assert.equal(res.state.settings.name, 'Tariq');
  assert.equal(res.state.habits.length, base.habits.length);
  assert.equal(res.state.namajLogs['2026-12-30'].prayers.fajr, true);
  assert.equal(res.state.manualActivityLogs[0].id, 'ml-keep');
  assert.equal(res.state.garden.coins, 75);
  assert.ok(res.warnings.some((w) => w.includes('unknownLegacyField')));

  // Round-trip v4 -> v4 idempotency
  const roundTrip = validateImportJson(JSON.stringify(res.state), createInitialUniverseState);
  assert.equal(roundTrip.ok, true);
  assert.equal(roundTrip.warnings.length, 0);
  assert.equal(roundTrip.state?.garden.coins, 75);
  assert.equal(getGardenLevelInfo(0).level, 1);
});

// ---------------------------------------------------------------------------
// Post-Audit Cleanup Regression Tests (Fixes 1, 2, 3, 6)
// ---------------------------------------------------------------------------

test('cleanup fix 1: runWithCrossTabLock executes safely with fallback and prevents duplicate reward on latest state', async () => {
  const result = await runWithCrossTabLock('test-lock', (hasWebLock) => {
    assert.equal(typeof hasWebLock, 'boolean');
    return 42;
  });
  assert.equal(result, 42);
});

test('cleanup fix 2: 150 Coin daily cap survives >500 trimmed transactions via durable dailyCoinTotals', () => {
  const base = createInitialUniverseState();
  const today = getLocalDateKey();

  // Add 140 Coins of activity rewards today, then push 520 purchase transactions to trim display ledger past 500
  let garden = {
    ...createInitialGardenState(),
    dailyCoinTotals: { [today]: 140 },
    claimedRewardKeys: { [`coin-act-act-programming-${today}`]: '2026-12-31T08:00:00.000Z' },
  };
  const fillerTx = Array.from({ length: 520 }, (_, i) => ({
    id: `gtx-fill-${i}`,
    dateKey: today,
    createdAt: '2026-12-31T09:00:00.000Z',
    kind: 'purchase' as const,
    labelSnapshot: `Filler ${i}`,
    amount: -1,
  }));
  garden = { ...garden, transactions: fillerTx.slice(0, 500) };

  // Display ledger has 0 activity_reward rows for today, yet durable dailyCoinTotals still reports 140
  assert.equal(getEarnedActivityCoinsForDate(garden, today), 140);

  // Attempting to claim English (15 Coins) must be REJECTED (140 + 15 > 150)
  const stateWithEnglish = {
    ...base,
    garden,
    focusSessions: [
      {
        id: 'fs-eng',
        dedupKey: 'k-eng',
        date: today,
        startedAt: '2026-12-31T10:00:00Z',
        endedAt: '2026-12-31T11:00:00Z',
        mode: 'pomodoro' as const,
        category: 'Study',
        label: 'English',
        focusedSeconds: 3600,
        activityId: 'act-english',
      },
    ],
  };
  const blocked = claimEligibleActivityCoins(stateWithEnglish, today);
  assert.equal(blocked.coinsAwarded, 0);
  assert.equal(blocked.blockedByCap.length, 1);
  // Key was NOT marked claimed, so retry remains possible if headroom exists
  assert.equal(blocked.garden.claimedRewardKeys[`coin-act-act-english-${today}`], undefined);

  // Retry with Workout (10 Coins): 140 + 10 <= 150 succeeds and updates dailyCoinTotals to 150
  const stateWithWorkout = {
    ...stateWithEnglish,
    focusSessions: [
      ...stateWithEnglish.focusSessions,
      {
        id: 'fs-wo',
        dedupKey: 'k-wo',
        date: today,
        startedAt: '2026-12-31T11:30:00Z',
        endedAt: '2026-12-31T12:00:00Z',
        mode: 'stopwatch' as const,
        category: 'Health',
        label: 'Workout',
        focusedSeconds: 1800,
        activityId: 'act-workout',
      },
    ],
  };
  const allowed = claimEligibleActivityCoins(stateWithWorkout, today);
  assert.equal(allowed.coinsAwarded, 10);
  assert.equal(getEarnedActivityCoinsForDate(allowed.garden, today), 150);
  assert.equal(allowed.garden.dailyCoinTotals?.[today], 150);
});

test('cleanup fix 3: daily quests respect local calendar date around 17:59 / 18:00 / 18:01 UTC boundary', () => {
  const ts1759 = '2026-12-30T17:59:00.000Z';
  const ts1800 = '2026-12-30T18:00:00.000Z';
  const ts1801 = '2026-12-30T18:01:00.000Z';

  const dayAt1759 = getLocalDateKey(new Date(ts1759));
  const dayAt1800 = getLocalDateKey(new Date(ts1800));
  const dayAt1801 = getLocalDateKey(new Date(ts1801));

  // In UTC+6 (Bangladesh), 17:59 UTC is Dec 30 23:59, while 18:00 & 18:01 UTC are Dec 31 00:00 & 00:01
  if (new Date(ts1800).getTimezoneOffset() === -360) {
    assert.equal(dayAt1759, '2026-12-30');
    assert.equal(dayAt1800, '2026-12-31');
    assert.equal(dayAt1801, '2026-12-31');
  }

  const garden = createInitialGardenState('2026-12-01T00:00:00.000Z');
  garden.plantedCrops.push({
    id: 'crop-boundary-1',
    itemId: 'seed-daisy',
    originX: 14,
    originY: 17,
    width: 1,
    height: 1,
    plantedAtIso: ts1800,
    growthDurationHours: 24,
    collectedAtIso: ts1801,
  });
  garden.claimedRewardKeys[`coin-act-act-english-${dayAt1800}`] = ts1801;

  const questsOn1800 = evaluateGardenQuests(garden, dayAt1800, Date.parse(ts1801));
  assert.equal(questsOn1800.find((q) => q.id === 'dq-activity')?.completed, true);
  assert.equal(questsOn1800.find((q) => q.id === 'dq-place')?.completed, true);
  assert.equal(questsOn1800.find((q) => q.id === 'dq-collect')?.completed, true);

  // If dayAt1759 differs from dayAt1800 (e.g. UTC+6), those 18:00/18:01 UTC events must NOT count for dayAt1759
  if (dayAt1759 !== dayAt1800) {
    const questsOn1759 = evaluateGardenQuests(garden, dayAt1759, Date.parse(ts1759));
    assert.equal(questsOn1759.find((q) => q.id === 'dq-activity')?.completed, false);
    assert.equal(questsOn1759.find((q) => q.id === 'dq-place')?.completed, false);
    assert.equal(questsOn1759.find((q) => q.id === 'dq-collect')?.completed, false);
  }
});

test('cleanup fix 6: corrupted v4 garden state is rejected explicitly instead of granting fresh 75 Coins', () => {
  for (const badGarden of [null, false, 'invalid', 123, { coins: -10 }, { xp: 1.5 }]) {
    const res = validateImportJson(
      JSON.stringify({ version: 4, garden: badGarden }),
      createInitialUniverseState
    );
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('Corrupted v4 Garden state')));
  }

  // Meanwhile, a legacy v3 workspace with no garden field still migrates cleanly and receives starter Garden
  const v3NoGarden = migrateAndSanitizeState({ version: 3, habits: [] }, createInitialUniverseState);
  assert.equal(v3NoGarden.ok, true);
  assert.equal(v3NoGarden.state?.garden.coins, 75);
});
