import assert from 'node:assert/strict';
import test from 'node:test';
import { createCleanUniverseState, createDefaultActivityTargets } from './cleanState';
import type {
  ActivityTarget,
  FocusSession,
  JournalEntry,
  TaskItem,
  UniverseState,
} from '../types/universe';
import { createInitialGardenState, DAILY_GARDEN_COIN_CAP } from './gardenCatalog';
import {
  claimEligibleActivityCoins,
  evaluateGardenQuests,
  getEarnedActivityCoinsForDate,
} from './gardenEngine';
import {
  LEGACY_BASELINE_MARKER,
  NAMAJ_FULL_DAY_MILESTONES,
  calculateDailyActivityProgress,
  evaluateAchievements,
  evaluateDailyCompletionStatus,
  getActivityBadgeProgress,
  getActivityMinutesForDate,
  getActivityTargetMinutesForDate,
  getCompletedTargetDaysByActivity,
  getNamajFullDaysCount,
  isPermanentProfileRewardKey,
  reconcileAchievements,
  reconcileActivityProfileXp,
  reconcileAllActivityProfileXp,
} from './metrics';
import { ensurePreV6Backup, isValidPreV6Backup, PRE_V6_BACKUP_KEY } from './repository';
import { reconcileAllRewards } from './rewardSync';
import { CURRENT_STATE_VERSION, migrateAndSanitizeState, validateImportJson } from './schema';

const DEFAULT_IDS = [
  'act-english',
  'act-academic',
  'act-programming',
  'act-walking',
  'act-workout',
] as const;

const FULL_PRAYERS = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };

function cleanState(): UniverseState {
  const base = createCleanUniverseState();
  return {
    ...base,
    version: CURRENT_STATE_VERSION,
    habits: [],
    tasks: [],
    events: [],
    waterLogs: {},
    sleepLogs: [],
    workouts: [],
    personalRecords: [],
    bodyMetrics: [],
    journalEntries: [],
    diaryPages: {},
    journalDraft: null,
    goals: [],
    visionItems: [],
    forest: {
      ...base.forest,
      xp: 0,
      rewardHistory: [],
      // Neutralize unrelated focus-count achievements so tests isolate target/daily rewards.
      achievements: [
        {
          id: 'ach-first-focus',
          title: 'Quiet Focus',
          description: 'Save 3 dedicated focus sessions in your planner.',
          unlocked: true,
          unlockedDate: '2026-01-01',
          xpBonus: 75,
          icon: 'compass',
          category: 'Focus',
        },
        {
          id: 'ach-deep-hours',
          title: 'Deep Hourglass',
          description: 'Accumulate 180 focused minutes (3 hours) of recorded flow.',
          unlocked: true,
          unlockedDate: '2026-01-01',
          xpBonus: 120,
          icon: 'sparkles',
          category: 'Focus',
        },
      ],
      claimedXpKeys: {
        'ach-ach-first-focus': LEGACY_BASELINE_MARKER,
        'ach-ach-deep-hours': LEGACY_BASELINE_MARKER,
      },
    },
    finance: { transactions: [], budgets: [], savingsGoals: [] },
    learning: { books: [], courses: [], studySessions: [], skills: [] },
    career: { goals: [], projects: [], applications: [], interviewNotes: '' },
    peaceSessions: [],
    memories: [],
    focusSessions: [],
    activeTimer: null,
    focusSessionsCompleted: 0,
    namajLogs: {},
    manualActivityLogs: [],
    activityTargets: createDefaultActivityTargets('2026-01-01T00:00:00.000Z'),
    garden: createInitialGardenState('2026-01-01T00:00:00.000Z'),
  };
}

function makeSession(
  id: string,
  activityId: string,
  date: string,
  minutes: number
): FocusSession {
  return {
    id,
    dedupKey: id,
    date,
    startedAt: `${date}T08:00:00.000Z`,
    endedAt: `${date}T09:00:00.000Z`,
    mode: 'stopwatch',
    category: 'Study',
    label: activityId,
    focusedSeconds: Math.round(minutes * 60),
    activityId,
  };
}

function addDefaultSessions(
  state: UniverseState,
  date: string,
  overrides: Partial<Record<(typeof DEFAULT_IDS)[number], number>> = {}
) {
  for (const id of DEFAULT_IDS) {
    const act = state.activityTargets.find((a) => a.id === id);
    assert.ok(act, `missing default activity ${id}`);
    const minutes = overrides[id] ?? getActivityTargetMinutesForDate(act, date);
    state.focusSessions.push(makeSession(`${date}-${id}`, id, date, minutes));
  }
}

function addFullNamaj(state: UniverseState, date: string) {
  state.namajLogs[date] = { date, prayers: { ...FULL_PRAYERS } };
}

function makeJournal(date: string): JournalEntry {
  return {
    id: `journal-${date}`,
    date,
    createdAt: `${date}T20:00:00.000Z`,
    title: 'Evening reflection',
    mood: 'good',
    energy: 4,
    goodThings: ['', '', ''],
    body: 'A calm, honest reflection.',
    tags: [],
  };
}

function makeCompletedTask(date: string): TaskItem {
  return {
    id: `task-${date}`,
    title: 'Finish reflection task',
    date,
    durationMinutes: 15,
    category: 'Personal',
    priority: 'medium',
    completed: true,
    recurring: 'none',
  };
}

function makeLegacyV5(): UniverseState {
  const legacy = cleanState();
  legacy.version = 5;
  legacy.forest = {
    ...legacy.forest,
    xp: 500,
    rewardHistory: [],
    achievements: [],
    claimedXpKeys: {},
  };
  legacy.activityTargets = legacy.activityTargets.map((a): ActivityTarget =>
    a.id === 'act-programming'
      ? { ...a, dailyTargetMinutes: 240, targetHistory: undefined }
      : a
  );
  return legacy;
}

// ---------------------------------------------------------------------------
// Schema v6 migration, pre-v6 backup & baseline suppression
// ---------------------------------------------------------------------------

test('v6 migration: pre-v6 backup stores exact raw string, never overwrites, and aborts safely', () => {
  const store = new Map<string, string>();
  const mockStorage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  const rawV5 = '{"version":5,"customFlag":true,"settings":{"name":"Legacy"}}';
  const first = ensurePreV6Backup(mockStorage, rawV5, 5, '2026-12-31T10:00:00.000Z');
  assert.equal(first.ok, true);
  assert.equal(first.created, true);
  const envelope = JSON.parse(store.get(PRE_V6_BACKUP_KEY)!);
  assert.equal(isValidPreV6Backup(envelope), true);
  assert.equal(envelope.rawPayload, rawV5);
  assert.equal(envelope.sourceSchemaVersion, 5);

  // Never overwrite a valid existing backup
  const second = ensurePreV6Backup(mockStorage, '{"version":4}', 4, '2026-12-31T11:00:00.000Z');
  assert.equal(second.ok, true);
  assert.equal(second.created, false);
  assert.equal(JSON.parse(store.get(PRE_V6_BACKUP_KEY)!).rawPayload, rawV5);

  // Corrupt or foreign backup aborts migration
  store.set(PRE_V6_BACKUP_KEY, JSON.stringify({ workspaceMarker: 'FOREIGN' }));
  assert.equal(ensurePreV6Backup(mockStorage, rawV5, 5).ok, false);

  // Quota failure aborts cleanly
  const quotaStorage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  const quota = ensurePreV6Backup(quotaStorage, rawV5, 5);
  assert.equal(quota.ok, false);
  assert.match(quota.error ?? '', /quota|backup/i);
});

test('v5 -> v6 migration: Programming history, historical badges unlock with 0 retro XP/Coins, idempotent', () => {
  const legacy = makeLegacyV5();
  const migrationDate = '2026-12-31';

  // Programming legacy days (240 target) + all defaults on 12-29 + full Namaj day 7-day chain + reflection
  legacy.focusSessions.push(
    makeSession('p1', 'act-programming', '2026-12-28', 240),
    makeSession('p2', 'act-programming', '2026-12-29', 240),
    makeSession('p3', 'act-programming', '2026-12-30', 240)
  );
  addDefaultSessions(legacy, '2026-12-29');
  for (let day = 23; day <= 29; day++) {
    addFullNamaj(legacy, `2026-12-${String(day).padStart(2, '0')}`);
  }
  legacy.journalEntries.push(makeJournal('2026-12-29'));

  const logsSnapshot = JSON.stringify(legacy.focusSessions);
  const res = migrateAndSanitizeState(legacy, createCleanUniverseState, {
    migrationDate,
    nowIso: '2026-12-31T12:00:00.000Z',
  });
  assert.equal(res.ok, true);
  assert.ok(res.state);
  const migrated = res.state;

  assert.equal(migrated.version, 6);
  assert.ok(res.warnings.some((w) => w.includes('v5 to v6')));
  assert.equal(JSON.stringify(migrated.focusSessions), logsSnapshot); // logs never rewritten
  assert.equal(migrated.forest.xp, 500); // no retro Profile XP

  // Programming effective-date target history
  const programming = migrated.activityTargets.find((a) => a.id === 'act-programming');
  assert.ok(programming);
  assert.equal(programming.dailyTargetMinutes, 120);
  assert.equal(getActivityTargetMinutesForDate(programming, '2026-12-30'), 240);
  assert.equal(getActivityTargetMinutesForDate(programming, migrationDate), 120);
  assert.equal(getActivityTargetMinutesForDate(programming, '2027-01-01'), 120);
  assert.equal(getCompletedTargetDaysByActivity(migrated).get('act-programming'), 3);

  // Historical badges unlock permanently without retroactive XP
  const unlockedIds = new Set(
    migrated.forest.achievements.filter((a) => a.unlocked).map((a) => a.id)
  );
  assert.equal(unlockedIds.has('ach-act-programming-1'), true);
  assert.equal(unlockedIds.has('ach-namaj-days-7'), true);
  assert.equal(unlockedIds.has('ach-perfect-day'), true);
  assert.equal(unlockedIds.has('ach-golden-day'), true);
  assert.equal(migrated.forest.claimedXpKeys?.['ach-ach-act-programming-1'], LEGACY_BASELINE_MARKER);
  assert.equal(migrated.forest.claimedXpKeys?.['ach-ach-namaj-days-7'], LEGACY_BASELINE_MARKER);
  assert.equal(migrated.forest.claimedXpKeys?.['act-xp-act-programming-2026-12-28'], LEGACY_BASELINE_MARKER);
  assert.equal(migrated.forest.claimedXpKeys?.['daily-champ-xp-2026-12-29'], LEGACY_BASELINE_MARKER);
  assert.equal(
    migrated.garden.claimedRewardKeys['coin-act-act-programming-2026-12-28'],
    LEGACY_BASELINE_MARKER
  );
  assert.equal(
    migrated.garden.claimedRewardKeys['coin-daily-champ-2026-12-29'],
    LEGACY_BASELINE_MARKER
  );

  // No retroactive coins or XP even when reconciliation runs after migration
  const coinsBefore = migrated.garden.coins;
  const after = reconcileAllRewards(migrated, migrationDate, Date.parse('2026-12-31T12:00:00.000Z'));
  assert.equal(after.profileXpDelta, 0);
  assert.equal(after.coinsAwarded, 0);
  assert.equal(after.state.garden.coins, coinsBefore);
  assert.equal(after.state.forest.xp, 500);

  // Baseline markers never count as paid quest progress
  const quests = evaluateGardenQuests(after.state.garden, migrationDate);
  assert.equal(quests.find((q) => q.id === 'wq-steady')?.current, 0);

  // v6 sanitization is idempotent and preserves markers + target history
  const roundTrip = validateImportJson(JSON.stringify(migrated), createCleanUniverseState);
  assert.equal(roundTrip.ok, true);
  assert.equal(roundTrip.warnings.length, 0);
  assert.ok(roundTrip.state);
  assert.equal(roundTrip.state.version, 6);
  assert.equal(roundTrip.state.forest.xp, 500);
  assert.equal(
    roundTrip.state.forest.claimedXpKeys?.['act-xp-act-programming-2026-12-28'],
    LEGACY_BASELINE_MARKER
  );
  assert.equal(
    roundTrip.state.garden.claimedRewardKeys['coin-act-act-programming-2026-12-28'],
    LEGACY_BASELINE_MARKER
  );
  const rtProgramming = roundTrip.state.activityTargets.find((a) => a.id === 'act-programming');
  assert.ok(rtProgramming?.targetHistory && rtProgramming.targetHistory.length >= 2);
  assert.equal(getActivityTargetMinutesForDate(rtProgramming, '2026-12-30'), 240);
  assert.equal(getActivityTargetMinutesForDate(rtProgramming, migrationDate), 120);
});

test('v6 migration preserves already-paid claims and never reclassifies them as legacy baseline', () => {
  const legacy = makeLegacyV5();
  const paidAt = '2026-12-29T18:00:00.000Z';
  addDefaultSessions(legacy, '2026-12-29');
  legacy.forest.rewardHistory = [
    {
      id: 'rew-prev',
      date: '2026-12-29',
      sourceKey: 'act-xp-act-programming-2026-12-29',
      label: 'Programming target',
      xp: 40,
    },
  ];
  legacy.forest.claimedXpKeys = { 'act-xp-act-programming-2026-12-29': paidAt };
  legacy.garden = {
    ...legacy.garden,
    coins: 95,
    claimedRewardKeys: { 'coin-act-act-programming-2026-12-29': paidAt },
    dailyCoinTotals: { '2026-12-29': 20 },
    transactions: [
      {
        id: 'gtx-prev',
        dateKey: '2026-12-29',
        createdAt: paidAt,
        kind: 'activity_reward',
        sourceKey: 'coin-act-act-programming-2026-12-29',
        labelSnapshot: 'Programming target reached',
        amount: 40,
      },
    ],
  };

  const res = migrateAndSanitizeState(legacy, createCleanUniverseState, {
    migrationDate: '2026-12-31',
    nowIso: '2026-12-31T12:00:00.000Z',
  });
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.forest.xp, 500); // no extra retro XP
  assert.equal(res.state.forest.claimedXpKeys?.['act-xp-act-programming-2026-12-29'], paidAt);
  assert.equal(res.state.garden.claimedRewardKeys['coin-act-act-programming-2026-12-29'], paidAt);
  assert.equal(res.state.garden.coins, 95);

  const after = reconcileAllRewards(res.state, '2026-12-31', Date.parse('2026-12-31T12:00:00.000Z'));
  assert.equal(after.profileXpDelta, 0);
  assert.equal(after.coinsAwarded, 0);
  assert.equal(after.state.forest.xp, 500);
  assert.equal(after.state.garden.coins, 95);
  assert.ok(after.state.forest.rewardHistory.some((r) => r.sourceKey === 'act-xp-act-programming-2026-12-29'));
});

// ---------------------------------------------------------------------------
// Per-date targets, badge math, rounding, future exclusion
// ---------------------------------------------------------------------------

test('per-date target history, badge math, minute rounding and future-date exclusion stay consistent', () => {
  const state = cleanState();
  const programming = state.activityTargets.find((a) => a.id === 'act-programming')!;
  programming.dailyTargetMinutes = 120;
  programming.targetHistory = [
    { effectiveFrom: '2026-12-01', dailyTargetMinutes: 240 },
    { effectiveFrom: '2026-12-31', dailyTargetMinutes: 120 },
  ];
  assert.equal(getActivityTargetMinutesForDate(programming, '2026-12-30'), 240);
  assert.equal(getActivityTargetMinutesForDate(programming, '2026-12-31'), 120);

  // Legacy day 180m (under 240), new day 120m (meets 120), future day 120m (excluded)
  state.focusSessions.push(
    makeSession('legacy-short', 'act-programming', '2026-12-30', 180),
    makeSession('new-met', 'act-programming', '2026-12-31', 120),
    makeSession('future-met', 'act-programming', '2027-01-02', 120)
  );
  const today = '2026-12-31';
  assert.equal(getCompletedTargetDaysByActivity(state, today).get('act-programming'), 1);
  assert.equal(getCompletedTargetDaysByActivity(state, '2027-01-02').get('act-programming'), 2);

  // Aggregated rounding: 3599s + 1s = 3600s = 60m meets English 60 (never double-rounded)
  state.focusSessions.push(
    {
      ...makeSession('eng-a', 'act-english', '2026-12-30', 0),
      focusedSeconds: 3599,
    },
    {
      ...makeSession('eng-b', 'act-english', '2026-12-30', 0),
      focusedSeconds: 1,
    }
  );
  const engProgress = calculateDailyActivityProgress(state, '2026-12-30').find(
    (r) => r.activity.id === 'act-english'
  );
  assert.ok(engProgress);
  assert.equal(engProgress.totalMinutes, 60);
  assert.equal(engProgress.targetMinutes, 60);
  assert.equal(engProgress.targetMet, true);

  // Future-dated progress must be excluded from badge math
  for (let day = 1; day <= 3; day++) {
    const dk = `2099-01-0${day}`;
    state.focusSessions.push(makeSession(`eng-f-${day}`, 'act-english', dk, 60));
  }
  assert.equal(getCompletedTargetDaysByActivity(state, today).get('act-english'), 1);
  const badgeBefore = getActivityBadgeProgress({ ...state, forest: { ...state.forest, achievements: [] } }, 'act-english');
  assert.equal(badgeBefore.completedDays, 1);
  assert.equal(badgeBefore.currentTier, null);

  // Official progress + badge unlock are consistent, and unlocked badges stay permanent when progress drops
  for (let day = 27; day <= 29; day++) {
    state.focusSessions.push(makeSession(`eng-past-${day}`, 'act-english', `2026-12-${day}`, 60));
  }
  const evals = evaluateAchievements(state, today);
  const engEval = evals.find((e) => e.id === 'ach-act-english-1');
  assert.ok(engEval);
  // Achievement `current` is capped at the tier target (3), while completedDays remains 4.
  assert.equal(engEval.current, 3);
  assert.equal(engEval.target, 3);
  assert.equal(engEval.met, true);
  const unlocked = reconcileAchievements(state, today);
  const badgeAfter = getActivityBadgeProgress(unlocked.state, 'act-english');
  assert.equal(badgeAfter.completedDays, 4);
  assert.equal(badgeAfter.currentTier?.id, 'ach-act-english-1');

  // Remove two past sessions -> progress drops to 2, badge stays unlocked
  const dropped = {
    ...unlocked.state,
    focusSessions: unlocked.state.focusSessions.filter(
      (s) => s.id !== 'eng-past-27' && s.id !== 'eng-past-28'
    ),
  };
  const badgeDropped = getActivityBadgeProgress(dropped, 'act-english');
  assert.equal(badgeDropped.completedDays, 2);
  assert.equal(badgeDropped.currentTier?.id, 'ach-act-english-1');
  assert.equal(badgeDropped.nextTier?.id, 'ach-act-english-2');
});

// ---------------------------------------------------------------------------
// Automatic reward reconciliation, Golden Day & one-time vs daily rewards
// ---------------------------------------------------------------------------

test('reconcileAllRewards automatically pays activity XP, Daily Champion daily reward, and one-time Perfect Day', () => {
  const state = cleanState();
  const day = '2026-12-30';
  addDefaultSessions(state, day);
  addFullNamaj(state, day);

  const res = reconcileAllRewards(state, day, Date.parse('2026-12-30T21:00:00.000Z'));
  // English 20 + Academic 35 + Programming 40 + Walking 20 + Workout 15 = 130
  // Daily Champion +30 XP, Perfect Day one-time +75 XP => 235
  assert.equal(res.state.forest.xp, 235);
  // Coins: 15 + 25 + 40 + 15 + 10 = 105 + Daily Champion 20 = 125
  assert.equal(res.coinsAwarded, 125);
  assert.equal(res.state.garden.coins, 75 + 125);
  assert.equal(res.state.garden.dailyCoinTotals?.[day], 125);
  assert.equal(getEarnedActivityCoinsForDate(res.state.garden, day), 125);

  const unlocked = new Set(
    res.state.forest.achievements.filter((a) => a.unlocked).map((a) => a.id)
  );
  assert.equal(unlocked.has('ach-daily-champion'), true);
  assert.equal(unlocked.has('ach-perfect-day'), true);
  assert.equal(unlocked.has('ach-golden-day'), false);
  const champBadge = res.state.forest.achievements.find((a) => a.id === 'ach-daily-champion');
  assert.equal(champBadge?.xpBonus, 0); // Badge itself carries no one-time XP

  // Second reconciliation on same date is fully idempotent
  const again = reconcileAllRewards(res.state, day, Date.parse('2026-12-30T21:05:00.000Z'));
  assert.equal(again.changed, false);
  assert.equal(again.profileXpDelta, 0);
  assert.equal(again.coinsAwarded, 0);
  assert.equal(again.state.forest.xp, 235);
  assert.equal(again.state.garden.coins, 75 + 125);

  // Repeating on a second day: Daily Champion + activity rewards repeat, Perfect Day does not
  const day2 = '2026-12-31';
  const twoDay = {
    ...res.state,
    focusSessions: [...res.state.focusSessions],
    tasks: [...res.state.tasks],
    namajLogs: { ...res.state.namajLogs },
  };
  addDefaultSessions(twoDay, day2);
  addFullNamaj(twoDay, day2);
  const res2 = reconcileAllRewards(twoDay, day2, Date.parse('2026-12-31T21:00:00.000Z'));
  assert.equal(res2.profileXpDelta, 160); // 130 activities + 30 Daily Champion only
  assert.equal(res2.state.forest.xp, 235 + 160);
  assert.equal(res2.coinsAwarded, 125);
  assert.equal(res2.state.garden.coins, 75 + 250);
  const perfectRewards = res2.state.forest.rewardHistory.filter(
    (r) => r.sourceKey === 'ach-ach-perfect-day'
  );
  assert.equal(perfectRewards.length, 1);
});

test('Golden Day requires Perfect Day plus journal/diary reflection OR completed Planner task on the same date', () => {
  const day = '2026-12-30';
  const perfectOnly = cleanState();
  addDefaultSessions(perfectOnly, day);
  addFullNamaj(perfectOnly, day);
  // Whitespace-only diary page must not count as reflection
  perfectOnly.diaryPages[day] = { date: day, content: '   ', updatedAt: `${day}T10:00:00.000Z` };
  assert.equal(evaluateDailyCompletionStatus(perfectOnly, day).isPerfectDay, true);
  assert.equal(evaluateDailyCompletionStatus(perfectOnly, day).isGoldenDay, false);

  const r1 = reconcileAllRewards(perfectOnly, day, Date.parse('2026-12-30T21:00:00.000Z'));
  assert.equal(r1.state.forest.xp, 235);
  assert.equal(
    r1.state.forest.achievements.find((a) => a.id === 'ach-golden-day')?.unlocked,
    false
  );

  // Completed task on same date triggers Golden Day once (+100 XP)
  const withTask: UniverseState = {
    ...r1.state,
    tasks: [makeCompletedTask(day)],
  };
  const r2 = reconcileAllRewards(withTask, day, Date.parse('2026-12-30T21:10:00.000Z'));
  // One-time achievement XP is applied to forest.xp; profileXpDelta tracks activity/daily-champion XP only.
  assert.equal(r2.profileXpDelta, 0);
  assert.equal(r2.newlyUnlockedAchievements.includes('ach-golden-day'), true);
  assert.equal(r2.state.forest.xp, 335);
  assert.equal(
    r2.state.forest.rewardHistory.filter((r) => r.sourceKey === 'ach-ach-golden-day').length,
    1
  );

  // Diary reflection is the alternate trigger
  const withDiary: UniverseState = {
    ...r1.state,
    diaryPages: { ...r1.state.diaryPages, [day]: { date: day, content: 'Grateful today.', updatedAt: `${day}T20:00:00.000Z` } },
  };
  const r3 = reconcileAllRewards(withDiary, day, Date.parse('2026-12-30T21:15:00.000Z'));
  assert.equal(r3.profileXpDelta, 0);
  assert.equal(r3.newlyUnlockedAchievements.includes('ach-golden-day'), true);
  assert.equal(r3.state.forest.xp, 335);
  assert.equal(evaluateDailyCompletionStatus(withDiary, day).isGoldenDay, true);
  // Golden Day is one-time: running again after unlock adds no further XP
  const r4 = reconcileAllRewards(
    { ...r3.state, diaryPages: { ...r3.state.diaryPages } },
    day,
    Date.parse('2026-12-30T21:20:00.000Z')
  );
  assert.equal(r4.state.forest.xp, 335);
  assert.equal(r4.newlyUnlockedAchievements.includes('ach-golden-day'), false);

  // Planner task on a different date never counts for this date
  const otherDateTask = {
    ...perfectOnly,
    tasks: [makeCompletedTask('2026-12-29')],
  };
  assert.equal(evaluateDailyCompletionStatus(otherDateTask, day).isGoldenDay, false);
});

// ---------------------------------------------------------------------------
// Deletion/correction reconciliation, no coin clawback/re-claim
// ---------------------------------------------------------------------------

test('deleting activity refunds Profile XP but never claws back Coins or allows re-claim; restore regains XP only', () => {
  const state = cleanState();
  const day = '2026-12-30';
  addDefaultSessions(state, day);
  addFullNamaj(state, day);

  const paid = reconcileAllRewards(state, day, Date.parse('2026-12-30T21:00:00.000Z'));
  assert.equal(paid.state.forest.xp, 235);
  assert.equal(paid.state.garden.coins, 200);

  // Delete English session (below target)
  const withoutEnglish = {
    ...paid.state,
    focusSessions: paid.state.focusSessions.filter((s) => s.activityId !== 'act-english'),
  };
  const corrected = reconcileAllRewards(withoutEnglish, day, Date.parse('2026-12-30T21:05:00.000Z'));
  // English activity XP 20 + Daily Champion 30 refunded; one-time Perfect Day stays
  assert.equal(corrected.profileXpDelta, -50);
  assert.equal(corrected.state.forest.xp, 235 - 50);
  assert.equal(corrected.coinsAwarded, 0);
  assert.equal(corrected.state.garden.coins, 200); // No clawback
  assert.equal(
    corrected.state.garden.claimedRewardKeys[`coin-act-act-english-${day}`] !== undefined,
    true
  );
  assert.equal(corrected.state.garden.claimedRewardKeys[`coin-daily-champ-${day}`] !== undefined, true);

  // Restore the activity: XP re-awarded, Coins are never re-claimed
  const restored = {
    ...corrected.state,
    focusSessions: paid.state.focusSessions,
  };
  const restoredRes = reconcileAllRewards(restored, day, Date.parse('2026-12-30T21:10:00.000Z'));
  assert.equal(restoredRes.profileXpDelta, 50);
  assert.equal(restoredRes.state.forest.xp, 235);
  assert.equal(restoredRes.coinsAwarded, 0);
  assert.equal(restoredRes.state.garden.coins, 200);
  assert.equal(restoredRes.state.garden.transactions.filter((t) => t.kind === 'activity_reward').length, 6);
});

test('deleting a manual activity log reconciles historical Profile XP and leaves claimed Coins intact', () => {
  const state = cleanState();
  const day = '2026-12-30';
  state.manualActivityLogs.push({
    id: 'manual-walk-1',
    activityId: 'act-walking',
    date: day,
    durationMinutes: 60,
    createdAt: `${day}T10:00:00.000Z`,
  });
  const first = reconcileAllRewards(state, day, Date.parse('2026-12-30T21:00:00.000Z'));
  assert.equal(first.profileXpDelta, 20);
  assert.equal(first.coinsAwarded, 15);
  assert.equal(first.state.garden.coins, 90);

  const removed = {
    ...first.state,
    manualActivityLogs: [],
  };
  const second = reconcileAllRewards(removed, day, Date.parse('2026-12-30T21:05:00.000Z'));
  assert.equal(second.profileXpDelta, -20);
  assert.equal(second.coinsAwarded, 0);
  assert.equal(second.state.garden.coins, 90);
  assert.equal(second.state.garden.claimedRewardKeys[`coin-act-act-walking-${day}`] !== undefined, true);

  // Historical reconciliation also works when today is later than the log date
  const fresh = cleanState();
  fresh.manualActivityLogs.push({
    id: 'manual-walk-2',
    activityId: 'act-walking',
    date: '2026-12-28',
    durationMinutes: 60,
    createdAt: '2026-12-28T10:00:00.000Z',
  });
  const later = reconcileAllRewards(fresh, '2026-12-31', Date.parse('2026-12-31T12:00:00.000Z'));
  assert.equal(later.profileXpDelta, 20);
  assert.equal(later.coinsAwarded, 15);
  assert.equal(later.state.garden.claimedRewardKeys['coin-act-act-walking-2026-12-28'] !== undefined, true);
});

// ---------------------------------------------------------------------------
// Target edits, enable/disable/archive, custom activities, daily rule
// ---------------------------------------------------------------------------

test('target edits, disabling/archiving defaults, and custom activities reconcile consistently', () => {
  const state = cleanState();
  const day = '2026-12-30';

  // Enable + archive one default: remaining 4 defaults still allow Daily Champion/Perfect Day
  const fourDefaults = {
    ...state,
    focusSessions: [...state.focusSessions],
    activityTargets: state.activityTargets.map((a) =>
      a.id === 'act-workout' ? { ...a, archived: true } : a
    ),
  };
  addDefaultSessions(fourDefaults, day);
  // Workout session exists but archived activity is excused and receives no activity XP/Coins
  const res4 = reconcileAllRewards(fourDefaults, day, Date.parse('2026-12-30T21:00:00.000Z'));
  assert.equal(evaluateDailyCompletionStatus(fourDefaults, day).activitiesTotal, 4);
  assert.equal(evaluateDailyCompletionStatus(fourDefaults, day).isDailyChampion, true);
  assert.equal(res4.profileXpDelta, 20 + 35 + 40 + 20 + 30); // no Workout 15
  assert.equal(res4.coinsAwarded, 15 + 25 + 40 + 15 + 20); // no Workout 10

  // Disabled workout is also excused, and cannot be used for custom counting
  const disabledWorkout = {
    ...state,
    focusSessions: [...state.focusSessions],
    activityTargets: state.activityTargets.map((a) =>
      a.id === 'act-workout' ? { ...a, enabled: false } : a
    ),
  };
  addDefaultSessions(disabledWorkout, day);
  const resDisabled = reconcileAllRewards(disabledWorkout, day, Date.parse('2026-12-30T21:00:00.000Z'));
  assert.equal(evaluateDailyCompletionStatus(disabledWorkout, day).activitiesTotal, 4);
  assert.equal(resDisabled.profileXpDelta, 20 + 35 + 40 + 20 + 30);

  // Custom activity completion never counts toward Daily Champion, even when all defaults are disabled
  const customOnly: UniverseState = {
    ...cleanState(),
    activityTargets: [
      ...state.activityTargets.map((a) => ({ ...a, enabled: false })),
      {
        id: 'act-custom-piano',
        name: 'Piano',
        dailyTargetMinutes: 30,
        enabled: true,
        order: 10,
        tone: 'sage',
        createdAt: '2026-01-01T00:00:00.000Z',
        archived: false,
      },
    ],
  };
  customOnly.focusSessions.push(makeSession('piano-1', 'act-custom-piano', day, 30));
  const statusCustom = evaluateDailyCompletionStatus(customOnly, day);
  assert.equal(statusCustom.activitiesTotal, 0);
  assert.equal(statusCustom.isDailyChampion, false);
  const resCustom = reconcileAllRewards(customOnly, day, Date.parse('2026-12-30T21:00:00.000Z'));
  assert.equal(resCustom.profileXpDelta, 10); // custom activity XP only, no Daily Champion XP
  assert.equal(resCustom.coinsAwarded, 5); // custom Coin reward only, no Daily Champion bonus

  // Raising today's target via target history refunds activity XP + Daily Champion XP
  const raisedState = {
    ...res4.state,
    activityTargets: res4.state.activityTargets.map((a) =>
      a.id === 'act-english'
        ? {
            ...a,
            targetHistory: [{ effectiveFrom: day, dailyTargetMinutes: 120 }],
          }
        : a
    ),
  };
  const raised = reconcileAllRewards(raisedState, day, Date.parse('2026-12-30T21:10:00.000Z'));
  assert.equal(raised.profileXpDelta, -20 - 30); // English target no longer met + Daily Champion lost
  assert.equal(raised.state.garden.coins, res4.state.garden.coins); // Coins not clawed back

  // Lowering target again restores XP without re-claiming Coins
  const loweredState = {
    ...raised.state,
    activityTargets: raised.state.activityTargets.map((a) =>
      a.id === 'act-english'
        ? { ...a, targetHistory: [{ effectiveFrom: day, dailyTargetMinutes: 60 }] }
        : a
    ),
  };
  const lowered = reconcileAllRewards(loweredState, day, Date.parse('2026-12-30T21:15:00.000Z'));
  assert.equal(lowered.profileXpDelta, 50);
  assert.equal(lowered.coinsAwarded, 0);
  assert.equal(lowered.state.garden.coins, res4.state.garden.coins);
});

// ---------------------------------------------------------------------------
// Coin rules: cap, per-date target, future guard, baseline markers, idempotency
// ---------------------------------------------------------------------------

test('coins: per-date target, cap, future-date guard, Namaj never pays, baseline blocks historical claims', () => {
  const state = cleanState();
  const day = '2026-12-30';
  const today = '2026-12-31';

  // Namaj-only day pays no Coins and no Daily Champion
  addFullNamaj(state, day);
  const namajOnly = claimEligibleActivityCoins(state, day, '2026-12-30T21:00:00.000Z', today);
  assert.equal(namajOnly.coinsAwarded, 0);
  assert.equal(namajOnly.claimedCount, 0);
  assert.equal(evaluateDailyCompletionStatus(state, day).isDailyChampion, false);

  // Per-date target history: legacy 240-day with 180m pays nothing, 120m post-change day pays 40
  const prog = state.activityTargets.find((a) => a.id === 'act-programming')!;
  prog.dailyTargetMinutes = 120;
  prog.targetHistory = [
    { effectiveFrom: '2026-12-01', dailyTargetMinutes: 240 },
    { effectiveFrom: '2026-12-31', dailyTargetMinutes: 120 },
  ];
  state.focusSessions.push(
    makeSession('prog-legacy', 'act-programming', '2026-12-30', 180),
    makeSession('prog-new', 'act-programming', '2026-12-31', 120),
    makeSession('prog-future', 'act-programming', '2027-01-02', 120)
  );
  const legacyClaim = claimEligibleActivityCoins(state, '2026-12-30', '2026-12-31T08:00:00.000Z', today);
  assert.equal(legacyClaim.coinsAwarded, 0);
  assert.equal(legacyClaim.garden.claimedRewardKeys['coin-act-act-programming-2026-12-30'], undefined);

  const newClaim = claimEligibleActivityCoins(state, '2026-12-31', '2026-12-31T08:00:00.000Z', today);
  assert.equal(newClaim.coinsAwarded, 40);
  assert.equal(newClaim.claimedCount, 1);
  assert.equal(newClaim.garden.coins, 75 + 40);

  // Second call on same date is idempotent (prevents cross-tab duplicate claims)
  const duplicate = claimEligibleActivityCoins(newClaim.garden ? { ...state, garden: newClaim.garden } : state, '2026-12-31', '2026-12-31T08:00:01.000Z', today);
  assert.equal(duplicate.coinsAwarded, 0);
  assert.equal(duplicate.claimedCount, 0);

  // Future date is guarded even when logs exist
  const future = claimEligibleActivityCoins(state, '2027-01-02', '2027-01-02T08:00:00.000Z', today);
  assert.equal(future.coinsAwarded, 0);
  assert.equal(future.claimedCount, 0);

  // All-or-nothing daily cap still enforced with the new reward presets
  const cappedState = cleanState();
  cappedState.garden = {
    ...cappedState.garden,
    coins: 100,
    dailyCoinTotals: { [day]: DAILY_GARDEN_COIN_CAP - 10 },
  };
  addDefaultSessions(cappedState, day);
  const capped = claimEligibleActivityCoins(cappedState, day, '2027-01-01T00:00:00.000Z', day);
  // Workout (10) fits; other 4 activity rewards plus the Daily Champion bonus (+20) exceed 150 and are blocked
  assert.equal(capped.coinsAwarded, 10);
  assert.equal(capped.blockedByCap.length, 5);
  assert.equal(capped.garden.dailyCoinTotals?.[day], 150);
  assert.equal(capped.garden.claimedRewardKeys[`coin-act-act-english-${day}`], undefined);
  assert.equal(capped.garden.claimedRewardKeys[`coin-daily-champ-${day}`], undefined);

  // Legacy baseline markers permanently suppress historical coin claims
  const baselined = cleanState();
  addDefaultSessions(baselined, day);
  baselined.garden.claimedRewardKeys[`coin-act-act-programming-${day}`] = LEGACY_BASELINE_MARKER;
  const baseRes = claimEligibleActivityCoins(baselined, day, '2026-12-30T21:00:00.000Z', day);
  assert.equal(baseRes.garden.claimedRewardKeys[`coin-act-act-programming-${day}`], LEGACY_BASELINE_MARKER);
  assert.equal(baseRes.garden.claimedRewardKeys[`coin-act-act-programming-${day}`] !== undefined, true);
  // Remaining 4 activity rewards claim normally, plus the Daily Champion coin bonus (+20) = 5 claims / 85 Coins
  assert.equal(baseRes.claimedCount, 5);
  assert.equal(baseRes.coinsAwarded, 15 + 25 + 15 + 10 + 20);
  for (const id of ['act-english', 'act-academic', 'act-walking', 'act-workout']) {
    assert.notEqual(baseRes.garden.claimedRewardKeys[`coin-act-${id}-${day}`], undefined);
  }
  assert.notEqual(baseRes.garden.claimedRewardKeys[`coin-daily-champ-${day}`], undefined);
  assert.equal(
    baseRes.garden.claimedRewardKeys[`coin-act-act-programming-${day}`],
    LEGACY_BASELINE_MARKER
  );
});

// ---------------------------------------------------------------------------
// Durable Profile XP keys, trimming protection, full-day Namaj
// ---------------------------------------------------------------------------

test('durable reward keys survive history trimming and prevent duplicate Profile XP', () => {
  assert.equal(isPermanentProfileRewardKey('ach-ach-first-sprout'), true);
  assert.equal(isPermanentProfileRewardKey('act-xp-act-english-2026-12-30'), true);
  assert.equal(isPermanentProfileRewardKey('daily-champ-xp-2026-12-30'), true);
  assert.equal(isPermanentProfileRewardKey('generic-reward'), false);

  const state = cleanState();
  const day = '2026-12-30';
  addDefaultSessions(state, day);
  state.forest.rewardHistory = Array.from({ length: 600 }, (_, i) => ({
    id: `filler-${i}`,
    date: '2026-12-01',
    sourceKey: `generic-filler-${i}`,
    label: 'Filler',
    xp: 1,
  }));

  const res = reconcileActivityProfileXp(state, day, day);
  assert.equal(res.xpDelta, 160);
  assert.equal(res.state.forest.rewardHistory.length <= 500 + 6, true);
  assert.ok(res.state.forest.rewardHistory.some((r) => r.sourceKey === `act-xp-act-english-${day}`));
  assert.ok(res.state.forest.rewardHistory.some((r) => r.sourceKey === `daily-champ-xp-${day}`));

  // Even if rewardHistory were trimmed externally, durable claimedXpKeys prevent duplicate XP
  const trimmed = {
    ...res.state,
    forest: { ...res.state.forest, rewardHistory: [] },
  };
  const again = reconcileActivityProfileXp(trimmed, day, day);
  assert.equal(again.xpDelta, 0);
  assert.equal(again.state.forest.xp, res.state.forest.xp);
});

test('full-day Namaj helpers, badges and historical progress exclude future dates and never pay Coins', () => {
  const state = cleanState();
  for (let i = 1; i <= 7; i++) {
    addFullNamaj(state, `2026-12-${String(i).padStart(2, '0')}`);
  }
  // Partial day and future full day must not count
  state.namajLogs['2026-12-08'] = {
    date: '2026-12-08',
    prayers: { fajr: true, dhuhr: true, asr: true, maghrib: false, isha: false },
  };
  addFullNamaj(state, '2027-01-02');

  assert.equal(getNamajFullDaysCount(state.namajLogs, '2026-12-31'), 7);
  const evals = evaluateAchievements(state, '2026-12-31');
  const badge7 = evals.find((e) => e.id === 'ach-namaj-days-7');
  assert.ok(badge7);
  assert.equal(badge7.current, 7);
  assert.equal(badge7.target, NAMAJ_FULL_DAY_MILESTONES[0].daysRequired);
  assert.equal(badge7.met, true);
  const badge30 = evals.find((e) => e.id === 'ach-namaj-days-30');
  assert.ok(badge30);
  assert.equal(badge30.current, 7);
  assert.equal(badge30.met, false);

  const reconciled = reconcileAchievements(state, '2026-12-31');
  assert.ok(reconciled.newlyUnlocked.some((a) => a.id === 'ach-namaj-days-7'));
  // 7 days x 5 prayers = 35 prayers (< 50 permanent prayer milestone), +60 full-day badge XP
  assert.equal(reconciled.state.forest.xp, 60);
  const coinsBefore = reconciled.state.garden.coins;
  const coinClaim = claimEligibleActivityCoins(reconciled.state, '2026-12-15', '2026-12-15T21:00:00.000Z', '2026-12-31');
  assert.equal(coinClaim.coinsAwarded, 0);
  assert.equal(coinClaim.garden.coins, coinsBefore);
});
