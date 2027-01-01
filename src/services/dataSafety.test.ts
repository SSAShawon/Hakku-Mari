import assert from 'node:assert/strict';
import test from 'node:test';
import type { UniverseState } from '../types/universe';
import { ApiRepository } from './apiRepository';
import { createCleanUniverseState, createDefaultActivityTargets } from './cleanState';
import { LocalRepository, WORKSPACE_STORAGE_KEY } from './repository';
import { validateImportJson } from './schema';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const localStorage = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage };
  return {
    store,
    restore() {
      if (previousWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = previousWindow;
      }
    },
  };
}

/**
 * Simulates a caller that still passes a demo-style factory. Runtime cleanup
 * must ignore it everywhere: schema migration, local repository recovery, and
 * the cloud repository's pre-load contract.
 */
function createDemoLikeFallback(): UniverseState {
  const base = createCleanUniverseState('2026-12-31T00:00:00.000Z');
  return {
    ...base,
    settings: {
      ...base.settings,
      name: 'Demo Shawon',
      location: 'Dhaka',
      notifications: { ...base.settings.notifications, morningReminder: true },
    },
    habits: [
      {
        id: 'demo-habit',
        name: 'Demo habit',
        category: 'Wellness',
        blossom: 'lotus',
        kind: 'binary',
        target: 1,
        unit: 'session',
        xpReward: 25,
        paused: false,
        archived: false,
        history: { '2026-12-30': 1 },
        restDates: [],
        createdAt: '2026-12-01',
      },
    ],
    tasks: [
      {
        id: 'demo-task',
        title: 'Demo task',
        date: '2026-12-30',
        durationMinutes: 15,
        category: 'Personal',
        priority: 'medium',
        completed: false,
        recurring: 'none',
      },
    ],
    journalEntries: [
      {
        id: 'demo-journal',
        date: '2026-12-30',
        createdAt: '2026-12-30T20:00:00.000Z',
        title: 'Demo reflection',
        mood: 'good',
        energy: 4,
        goodThings: ['Demo', 'Demo', 'Demo'],
        body: 'Seeded demo reflection.',
        tags: ['demo'],
      },
    ],
    focusSessions: [
      {
        id: 'demo-focus',
        dedupKey: 'demo-focus',
        date: '2026-12-30',
        startedAt: '2026-12-30T08:00:00.000Z',
        endedAt: '2026-12-30T09:00:00.000Z',
        mode: 'pomodoro',
        category: 'Study',
        label: 'Demo focus',
        focusedSeconds: 3600,
      },
    ],
    finance: {
      transactions: [
        {
          id: 'demo-tx',
          date: '2026-12-30',
          title: 'Demo deposit',
          type: 'income',
          category: 'Salary',
          amountBdt: 95000,
        },
      ],
      budgets: [{ id: 'demo-budget', category: 'Food', monthlyLimitBdt: 10000 }],
      savingsGoals: [{ id: 'demo-saving', title: 'Demo fund', targetBdt: 50000, savedBdt: 10000, targetDate: '2027-06-30' }],
    },
    forest: {
      ...base.forest,
      xp: 500,
      rewardHistory: [
        {
          id: 'demo-reward',
          date: '2026-12-30',
          sourceKey: 'demo-reward',
          label: 'Demo reward',
          xp: 500,
        },
      ],
      achievements: [
        {
          id: 'ach-first-sprout',
          title: 'First Sprout',
          description: 'Demo achievement',
          unlocked: true,
          unlockedDate: '2026-12-30',
          xpBonus: 50,
          icon: 'sprout',
          category: 'Habits',
        },
      ],
      claimedXpKeys: { 'demo-reward': '2026-12-30T00:00:00.000Z' },
    },
  };
}

function assertCleanWorkspace(state: UniverseState) {
  assert.equal(state.settings.name, '');
  assert.equal(state.settings.location, '');
  assert.equal(state.settings.notifications.morningReminder, false);
  assert.equal(state.habits.length, 0);
  assert.equal(state.tasks.length, 0);
  assert.equal(state.journalEntries.length, 0);
  assert.equal(state.focusSessions.length, 0);
  assert.equal(state.finance.transactions.length, 0);
  assert.equal(state.finance.budgets.length, 0);
  assert.equal(state.finance.savingsGoals.length, 0);
  assert.equal(state.forest.xp, 0);
  assert.deepEqual(state.forest.rewardHistory, []);
  assert.deepEqual(state.forest.achievements, []);
  assert.deepEqual(state.forest.claimedXpKeys, {});
  assert.equal(state.activityTargets.length, 5);
  assert.equal(state.garden.coins, 75);
  assert.equal(state.garden.xp, 0);
  assert.equal(state.garden.transactions.length, 0);
}

test('data safety: schema migration fills missing fields from clean defaults, never demo fallback', () => {
  let fallbackCalls = 0;
  const res = validateImportJson(JSON.stringify({ version: 6 }), () => {
    fallbackCalls += 1;
    return createDemoLikeFallback();
  });
  assert.equal(fallbackCalls, 0);
  assert.equal(res.ok, true);
  assert.ok(res.state);

  assertCleanWorkspace(res.state);

  // Legitimate configuration defaults remain: 5 Activity Targets and starter Garden.
  assert.equal(res.state.garden.placedObjects.length, 8);
  assert.equal(res.state.garden.placedObjects.filter((o) => o.protected).length, 3);
  assert.equal(res.state.garden.plantedCrops.length, 4);
  assert.ok(res.state.garden.claimedXpKeys['g-discover-seed-daisy']);
  assert.ok(res.state.garden.claimedXpKeys['g-discover-seed-tulip']);
});

test('data safety: migration preserves real legacy records while using clean defaults for gaps', () => {
  const legacyHabit = {
    id: 'h-real',
    name: 'Real habit',
    category: 'Growth',
    blossom: 'daisy',
    kind: 'binary',
    target: 1,
    unit: 'session',
    xpReward: 20,
    paused: false,
    archived: false,
    history: { '2026-12-30': 1 },
    restDates: [],
    createdAt: '2026-12-01',
  };
  const res = validateImportJson(
    JSON.stringify({ version: 5, habits: [legacyHabit] }),
    createDemoLikeFallback
  );
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.habits.length, 1);
  assert.equal(res.state.habits[0].id, 'h-real');
  assert.equal(res.state.tasks.length, 0);
  assert.equal(res.state.forest.xp, 0);
  assert.equal(res.state.forest.rewardHistory.length, 0);
  assert.equal(res.state.settings.name, '');
  assert.equal(res.state.activityTargets.length, 5);
  assert.equal(res.state.garden.coins, 75);
  assert.equal(res.state.garden.xp, 0);
});

test('data safety: malformed localStorage JSON never falls back to demo or overwrites raw data', async () => {
  const raw = '{"version":6,"habits":[';
  const harness = createMemoryStorage({ [WORKSPACE_STORAGE_KEY]: raw });
  try {
    let fallbackCalls = 0;
    const repo = new LocalRepository();
    const loaded = repo.load(() => {
      fallbackCalls += 1;
      return createDemoLikeFallback();
    });

    assert.equal(fallbackCalls, 0);
    assert.equal(repo.isMigrationAborted(), true);
    assert.match(repo.getMigrationError() ?? '', /JSON|read/i);

    // Clean recovery state only — never seeded or fabricated data.
    assertCleanWorkspace(loaded);

    // Raw data is byte-for-byte preserved and all saves are paused.
    assert.equal(harness.store.get(WORKSPACE_STORAGE_KEY), raw);
    const queued = await repo.save(loaded);
    assert.equal(queued.ok, false);
    assert.equal(repo.saveImmediate(loaded).ok, false);
    assert.equal(harness.store.get(WORKSPACE_STORAGE_KEY), raw);
  } finally {
    harness.restore();
  }
});

test('data safety: unsupported/corrupt stored schema aborts safely without demo overwrite', () => {
  const raw = JSON.stringify({ version: 99, habits: [{ id: 'x' }] });
  const harness = createMemoryStorage({ [WORKSPACE_STORAGE_KEY]: raw });
  try {
    const repo = new LocalRepository();
    const loaded = repo.load(createDemoLikeFallback);
    assert.equal(repo.isMigrationAborted(), true);
    assert.equal(loaded.habits.length, 0);
    assert.equal(loaded.settings.name, '');
    assert.equal(harness.store.get(WORKSPACE_STORAGE_KEY), raw);
    assert.equal(repo.saveImmediate(loaded).ok, false);
    assert.equal(harness.store.get(WORKSPACE_STORAGE_KEY), raw);
  } finally {
    harness.restore();
  }
});

test('data safety: missing localStorage and missing cloud snapshot never invoke a demo-like fallback', () => {
  const harness = createMemoryStorage();
  try {
    let fallbackCalls = 0;
    const fallback = () => {
      fallbackCalls += 1;
      return createDemoLikeFallback();
    };

    const localRepo = new LocalRepository();
    const localLoaded = localRepo.load(fallback);
    assert.equal(fallbackCalls, 0);
    assertCleanWorkspace(localLoaded);
    assert.equal(harness.store.size, 0);

    const cloudRepo = new ApiRepository();
    const cloudLoaded = cloudRepo.load(fallback);
    assert.equal(fallbackCalls, 0);
    assertCleanWorkspace(cloudLoaded);
    assert.equal(cloudRepo.getCachedState(), null);
  } finally {
    harness.restore();
  }
});

test('data safety: clean state factory itself contains no seeded records or XP', () => {
  const now = '2026-12-31T00:00:00.000Z';
  const clean = createCleanUniverseState(now);
  assertCleanWorkspace(clean);
  assert.deepEqual(clean.activityTargets, createDefaultActivityTargets(now));
  assert.equal(clean.events.length, 0);
  assert.equal(Object.keys(clean.waterLogs).length, 0);
  assert.equal(clean.sleepLogs.length, 0);
  assert.equal(clean.workouts.length, 0);
  assert.equal(clean.personalRecords.length, 0);
  assert.equal(clean.bodyMetrics.length, 0);
  assert.deepEqual(clean.diaryPages, {});
  assert.equal(clean.journalDraft, null);
  assert.equal(clean.goals.length, 0);
  assert.equal(clean.visionItems.length, 0);
  assert.equal(clean.learning.books.length, 0);
  assert.equal(clean.learning.courses.length, 0);
  assert.equal(clean.learning.studySessions.length, 0);
  assert.equal(clean.learning.skills.length, 0);
  assert.equal(clean.career.goals.length, 0);
  assert.equal(clean.career.projects.length, 0);
  assert.equal(clean.career.applications.length, 0);
  assert.equal(clean.peaceSessions.length, 0);
  assert.equal(clean.memories.length, 0);
  assert.equal(clean.manualActivityLogs.length, 0);
  assert.deepEqual(clean.namajLogs, {});
  assert.equal(clean.garden.placedObjects.length, 8);
  assert.equal(clean.garden.placedObjects.filter((o) => o.protected).length, 3);
  assert.equal(clean.garden.plantedCrops.length, 4);
  assert.ok(clean.garden.claimedXpKeys['g-discover-seed-daisy']);
  assert.ok(clean.garden.claimedXpKeys['g-discover-seed-tulip']);
});
