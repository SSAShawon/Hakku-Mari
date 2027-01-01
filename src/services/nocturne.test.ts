import assert from 'node:assert/strict';
import test from 'node:test';
import { createCleanUniverseState } from './cleanState';
import {
  buildFocusSessionFromTimer,
  createIdleTimer,
  getBreakElapsedMs,
  getFocusedElapsedMs,
  getRemainingPhaseMs,
  pauseTimer,
  setTimerMode,
  startTimer,
  switchTimerPhase,
} from './timer';
import {
  calculateActivityPeriodAnalytics,
  calculateBestHabitStreak,
  calculateCurrentHabitStreak,
  calculateDailyActivityProgress,
  calculateDerivedGoalProgress,
  calculateHabitConsistency28,
  calculateMonthlyAnalytics,
  calculateNamajStreaks,
  calculateWeeklyReview,
  countWords,
  estimateReadingMinutes,
  evaluateAchievements,
  getActivityMinutesForDate,
  getLinkedTasksForGoal,
  getNamajDayCount,
  getNamajMilestoneStatuses,
  getNamajPeriodSummary,
  getTotalCompletedPrayers,
  isGoalOverdue,
  isHabitScheduledOn,
  reconcileAchievements,
} from './metrics';
import {
  CURRENT_STATE_VERSION,
  migrateAndSanitizeState,
  sanitizeActiveTimer,
  validateImportJson,
} from './schema';
import { applyWorkspaceCommand, createCommandContext } from './workspaceCommands';
import { getDailyHabitStats, getLocalDateKey, getOffsetDateKey } from './calculations';
import type { Goal, Habit, TaskItem } from '../types/universe';

// ---------------------------------------------------------------------------
// Timer accuracy & break/pause exclusion
// ---------------------------------------------------------------------------

test('timer excludes paused and break time from focused elapsed time', () => {
  const t0 = 1_700_000_000_000;
  let timer = createIdleTimer({ mode: 'stopwatch' });

  // Run focus for 60s
  timer = startTimer(timer, t0);
  assert.equal(getFocusedElapsedMs(timer, t0 + 60_000), 60_000);

  // Pause for 5 minutes — focused time MUST NOT advance
  timer = pauseTimer(timer, t0 + 60_000);
  assert.equal(getFocusedElapsedMs(timer, t0 + 360_000), 60_000);

  // Switch to break for 3 minutes — break time MUST NOT count as focus
  timer = switchTimerPhase(timer, 'break', t0 + 360_000, true);
  assert.equal(getBreakElapsedMs(timer, t0 + 540_000), 180_000);
  assert.equal(getFocusedElapsedMs(timer, t0 + 540_000), 60_000);

  // Resume focus for 30s — total focus should be 90s exactly
  timer = switchTimerPhase(timer, 'focus', t0 + 540_000, true);
  assert.equal(getFocusedElapsedMs(timer, t0 + 570_000), 90_000);

  const session = buildFocusSessionFromTimer(timer, t0 + 570_000);
  assert.ok(session);
  assert.equal(session.focusedSeconds, 90);
  assert.equal(session.dedupKey, `timer-${timer.id}`);
});

test('timer Pomodoro remaining ms and minimum 5s save threshold', () => {
  const t0 = 1_700_000_000_000;
  let timer = createIdleTimer({ mode: 'pomodoro', focusDurationMinutes: 25, breakDurationMinutes: 5 });
  timer = startTimer(timer, t0);

  // Under 5s cannot be saved
  assert.equal(buildFocusSessionFromTimer(timer, t0 + 4_000), null);

  // Remaining time counts down cleanly
  assert.equal(getRemainingPhaseMs(timer, t0 + 10_000), 25 * 60_000 - 10_000);

  // At 5s session becomes savable with exact deterministic dedupKey
  const s = buildFocusSessionFromTimer(timer, t0 + 5_000);
  assert.ok(s);
  assert.equal(s.focusedSeconds, 5);
  assert.equal(s.dedupKey, `timer-${timer.id}`);
});

test('timer Target mode counts down and freezes while paused', () => {
  const t0 = 1_700_000_000_000;
  let timer = createIdleTimer({
    mode: 'target',
    focusDurationMinutes: 90,
    activityId: 'act-programming',
  });
  timer = startTimer(timer, t0);
  // 1 minute in: 89 minutes remain on the target countdown
  assert.equal(getRemainingPhaseMs(timer, t0 + 60_000), 89 * 60_000);

  // Pause after 2 minutes — remaining time must not move while paused
  timer = pauseTimer(timer, t0 + 120_000);
  assert.equal(getRemainingPhaseMs(timer, t0 + 600_000), 88 * 60_000);

  // Switching modes preserves the linked activity
  const switched = setTimerMode(timer, 'target');
  assert.equal(switched.mode, 'target');
  assert.equal(switched.activityId, 'act-programming');
  assert.equal(switched.status, 'idle');
});

test('focus/complete-timer in Target mode saves, awards XP and re-arms an idle Target timer', () => {
  const t0 = 1_700_000_000_000;
  let timer = createIdleTimer({
    mode: 'target',
    focusDurationMinutes: 30,
    activityId: 'act-programming',
    category: 'Deep Work',
    label: 'Programming target',
  });
  timer = startTimer(timer, t0);
  timer = pauseTimer(timer, t0 + 30 * 60_000);

  const base = createCleanUniverseState(new Date(t0).toISOString());
  const state = { ...base, activeTimer: timer };
  const ctx = createCommandContext('req-target-complete', {
    todayKey: '2027-01-01',
    nowMs: t0 + 30 * 60_000,
  });
  const outcome = applyWorkspaceCommand(
    state,
    { type: 'focus/complete-timer', payload: {} },
    ctx
  );

  assert.equal(outcome.changed, true);
  const result = outcome.result as {
    session: { focusedSeconds: number; activityId?: string; mode: string } | null;
  };
  assert.ok(result.session);
  assert.equal(result.session.focusedSeconds, 1800);
  assert.equal(result.session.activityId, 'act-programming');
  assert.equal(result.session.mode, 'target');
  assert.equal(outcome.state.focusSessions.length, 1);
  // 30 focused minutes -> 30 XP (within the 10..60 award band)
  assert.equal(outcome.state.forest.xp, 30);
  assert.ok(
    outcome.toasts.some(
      (toast) => toast.message.includes('Target complete') && toast.message.includes('+30 XP')
    )
  );
  // Timer re-arms for the same activity instead of clearing to null
  assert.equal(outcome.state.activeTimer?.mode, 'target');
  assert.equal(outcome.state.activeTimer?.status, 'idle');
  assert.equal(outcome.state.activeTimer?.activityId, 'act-programming');
});

test('sanitizeActiveTimer preserves Target mode and long target durations', () => {
  const sanitized = sanitizeActiveTimer(
    createIdleTimer({ mode: 'target', focusDurationMinutes: 600, activityId: 'act-x' })
  );
  assert.ok(sanitized);
  assert.equal(sanitized.mode, 'target');
  assert.equal(sanitized.focusDurationMinutes, 600);

  // Pomodoro durations stay capped at 180 as before
  const pomodoro = sanitizeActiveTimer(
    createIdleTimer({ mode: 'pomodoro', focusDurationMinutes: 600 })
  );
  assert.equal(pomodoro?.mode, 'pomodoro');
  assert.equal(pomodoro?.focusDurationMinutes, 180);
});

// ---------------------------------------------------------------------------
// Schema migration & JSON import validation / deduplication
// ---------------------------------------------------------------------------

test('migrates v1 backup to v3 preserving existing records cleanly', () => {
  const v1 = {
    version: 1,
    settings: { name: 'Ari', currency: 'USD', notifications: { morningReminder: false } },
    habits: [
      {
        id: 'h-custom',
        name: 'Morning sketch',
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
      },
    ],
    tasks: [],
    goals: [],
    journalEntries: [],
    finance: { transactions: [], budgets: [], savingsGoals: [] },
    forest: { xp: 400, rewardHistory: [], achievements: [], decorations: [], collectedFlowers: [] },
  };

  const res = migrateAndSanitizeState(v1, createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.version, CURRENT_STATE_VERSION);
  assert.equal(res.state.settings.name, 'Ari');
  assert.equal(res.state.settings.currency, 'USD');
  assert.equal(res.state.habits.length, 1);
  assert.equal(res.state.habits[0].name, 'Morning sketch');
  assert.equal(res.state.focusSessions.length, 0); // Never fabricate sessions on v1 migration
  assert.deepEqual(res.state.namajLogs, {}); // Never fabricate prayers
  assert.deepEqual(res.state.manualActivityLogs, []); // Never fabricate manual logs
  assert.equal(res.state.activityTargets.length, 5); // Defaults seeded when absent
  assert.ok(res.warnings.some((w) => w.includes('v1 to v6')));
});

test('import validation rejects bad JSON/version and deduplicates records without negative finance', () => {
  const badSyntax = validateImportJson('{oops', createCleanUniverseState);
  assert.equal(badSyntax.ok, false);
  assert.ok(badSyntax.errors.length > 0);

  const badVersion = validateImportJson(JSON.stringify({ version: 99 }), createCleanUniverseState);
  assert.equal(badVersion.ok, false);

  const dirty = {
    version: 2,
    habits: [],
    tasks: [],
    goals: [],
    journalEntries: [],
    diaryPages: {
      '2026-12-30': { date: '2026-12-30', content: '   ', updatedAt: '2026-12-30T10:00:00Z' },
      '2026-12-29': { date: '2026-12-29', content: 'Real entry', updatedAt: '2026-12-29T10:00:00Z' },
    },
    focusSessions: [
      { id: 'fs-1', dedupKey: 'k1', date: '2026-12-30', focusedSeconds: 1200, category: 'Study', label: 'A' },
      { id: 'fs-2', dedupKey: 'k1', date: '2026-12-30', focusedSeconds: 1200, category: 'Study', label: 'Dup key' },
    ],
    finance: {
      transactions: [
        { id: 'tx-1', date: '2026-12-30', title: 'Tea', type: 'expense', category: 'Food', amountBdt: 120.456 },
        { id: 'tx-2', date: '2026-12-30', title: 'Bad', type: 'expense', category: 'Food', amountBdt: -50 },
        { id: 'tx-1', date: '2026-12-30', title: 'Dup', type: 'expense', category: 'Food', amountBdt: 10 },
      ],
    },
  };

  const res = validateImportJson(JSON.stringify(dirty), createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.focusSessions.length, 1);
  assert.equal(Object.keys(res.state.diaryPages).length, 1); // empty page stripped
  assert.equal(res.state.finance.transactions.length, 1);
  assert.equal(res.state.finance.transactions[0].amountBdt, 120.46); // decimal safe rounding
  assert.ok(res.stats.dedupedRecords >= 3);
});

// ---------------------------------------------------------------------------
// Habits: scheduled days, streaks & zero-penalty 28-day consistency
// ---------------------------------------------------------------------------

test('habit scheduling skips unscheduled and rest days without breaking streak', () => {
  const base = new Date(2026, 11, 30); // Wed Dec 30, 2026
  const d = (offset: number) => getOffsetDateKey(offset, base);

  const habit: Habit = {
    id: 'h-test',
    name: 'Stretch',
    category: 'Wellness',
    blossom: 'lotus',
    kind: 'binary',
    target: 1,
    unit: 'session',
    xpReward: 20,
    paused: false,
    archived: false,
    scheduledDays: [1, 3, 5], // Mon, Wed, Fri
    history: {
      [d(0)]: 1, // Wed
      [d(-2)]: 1, // Mon
      [d(-5)]: 1, // Fri
    },
    restDates: [],
    createdAt: d(-10),
  };

  assert.equal(isHabitScheduledOn(habit, d(0)), true); // Wed
  assert.equal(isHabitScheduledOn(habit, d(-1)), false); // Tue
  assert.equal(calculateCurrentHabitStreak(habit, base), 3);
  assert.equal(calculateBestHabitStreak(habit, base), 3);

  const consistency = calculateHabitConsistency28(habit, base);
  assert.ok(consistency.eligible > 0);
  assert.ok(consistency.rate !== null);
});

test('habit consistency returns null when zero eligible days exist (zero fabrication)', () => {
  const base = new Date(2026, 11, 30);
  const habit: Habit = {
    id: 'h-future',
    name: 'Future habit',
    category: 'Growth',
    blossom: 'daisy',
    kind: 'binary',
    target: 1,
    unit: 'session',
    xpReward: 15,
    paused: false,
    archived: false,
    history: {},
    restDates: [],
    createdAt: getOffsetDateKey(5, base),
  };
  const consistency = calculateHabitConsistency28(habit, base);
  assert.equal(consistency.eligible, 0);
  assert.equal(consistency.rate, null);
});

// ---------------------------------------------------------------------------
// Goals derived progress & overdue detection
// ---------------------------------------------------------------------------

test('goal progress derives from milestones + checklist and detects overdue accurately', () => {
  const goal: Goal = {
    id: 'g-1',
    title: 'Write field guide',
    description: '',
    category: 'Learning',
    priority: 'high',
    status: 'active',
    targetDate: '2026-12-01',
    milestones: [
      { id: 'm1', title: 'Outline', completed: true },
      { id: 'm2', title: 'Draft', completed: false },
    ],
    checklist: [
      { id: 'c1', label: 'Collect photos', done: true },
      { id: 'c2', label: 'Proofread', done: false },
    ],
    linkedHabitIds: [],
    linkedTaskIds: [],
    notes: '',
  };

  assert.equal(calculateDerivedGoalProgress(goal), 50);
  assert.equal(isGoalOverdue(goal, '2026-12-30'), true);
  assert.equal(isGoalOverdue({ ...goal, status: 'completed' }, '2026-12-30'), false);
  assert.equal(isGoalOverdue({ ...goal, status: 'archived' }, '2026-12-30'), false);
});

// ---------------------------------------------------------------------------
// Diary helpers
// ---------------------------------------------------------------------------

test('diary word count and reading time estimate', () => {
  assert.equal(countWords('   '), 0);
  assert.equal(estimateReadingMinutes(0), 0);
  assert.equal(countWords('One quiet morning by the moonlit lake.'), 7);
  assert.equal(estimateReadingMinutes(7), 1);
  assert.equal(estimateReadingMinutes(401), 3);
});

// ---------------------------------------------------------------------------
// Analytics zero fabrication & Achievements unlock-once idempotency
// ---------------------------------------------------------------------------

test('Weekly Review and Monthly Analytics return honest null/empty metrics when no data exists', () => {
  const empty = createCleanUniverseState();
  empty.habits = [];
  empty.focusSessions = [];
  empty.journalEntries = [];
  empty.diaryPages = {};

  const weekly = calculateWeeklyReview(empty);
  assert.equal(weekly.hasFocusData, false);
  assert.equal(weekly.hasHabitData, false);
  assert.equal(weekly.averageHabitConsistency, null);
  assert.equal(weekly.bestDay, null);
  assert.equal(weekly.focusDeltaPercent, null);

  const monthly = calculateMonthlyAnalytics(empty);
  assert.equal(monthly.hasAnyData, false);
  assert.equal(monthly.averageHabitConsistency, null);
  assert.equal(monthly.totalFocusedMinutes, 0);
  assert.equal(monthly.focusDeltaPercent, null);
});

test('reconcileAchievements unlocks once only and never duplicates XP', () => {
  const initial = createCleanUniverseState();
  const xpBefore = initial.forest.xp;
  const second = reconcileAchievements(initial);
  assert.equal(second.newlyUnlocked.length, 0);
  assert.equal(second.state.forest.xp, xpBefore);

  // Even a third call stays strictly idempotent
  const third = reconcileAchievements(second.state);
  assert.equal(third.newlyUnlocked.length, 0);
  assert.equal(third.state.forest.xp, xpBefore);
});

test('audit: getDailyHabitStats excludes unscheduled weekdays and future habits', () => {
  const wed = new Date(2026, 11, 30); // Wed = 3
  const wedKey = getLocalDateKey(wed);
  const habits: Habit[] = [
    {
      id: 'h-mon-only',
      name: 'Monday review',
      category: 'Work',
      blossom: 'daisy',
      kind: 'binary',
      target: 1,
      unit: 'session',
      xpReward: 20,
      paused: false,
      archived: false,
      scheduledDays: [1], // Monday only
      history: {},
      restDates: [],
      createdAt: getOffsetDateKey(-10, wed),
    },
    {
      id: 'h-wed',
      name: 'Wed walk',
      category: 'Wellness',
      blossom: 'lotus',
      kind: 'binary',
      target: 1,
      unit: 'session',
      xpReward: 20,
      paused: false,
      archived: false,
      scheduledDays: [3], // Wednesday only
      history: { [wedKey]: 1 },
      restDates: [],
      createdAt: getOffsetDateKey(-10, wed),
    },
  ];
  const stats = getDailyHabitStats(habits, wedKey);
  assert.equal(stats.activeCount, 1);
  assert.equal(stats.completedCount, 1);
  assert.equal(stats.percentage, 100);
});

test('audit: Weekly Review never marks today as a missed/failed day', () => {
  const today = new Date(2026, 11, 31);
  const todayKey = getLocalDateKey(today);
  const empty = createCleanUniverseState();
  empty.habits = [];
  empty.focusSessions = [];
  const weekly = calculateWeeklyReview(empty, today);
  assert.equal(weekly.missedDays.includes(todayKey), false);
  assert.equal(weekly.missedDays.length, 6);
});

test('audit: derived goal progress includes linked tasks via goalId and linkedTaskIds', () => {
  const goal: Goal = {
    id: 'g-audit',
    title: 'Ship audit',
    description: '',
    category: 'Career',
    priority: 'high',
    status: 'active',
    targetDate: '2027-01-30',
    milestones: [{ id: 'm1', title: 'Review', completed: true }],
    checklist: [],
    linkedHabitIds: [],
    linkedTaskIds: ['t-ext'],
    notes: '',
  };
  const tasks: TaskItem[] = [
    {
      id: 't-linked',
      title: 'Fix bug',
      date: '2026-12-31',
      durationMinutes: 30,
      category: 'Career',
      priority: 'high',
      completed: true,
      recurring: 'none',
      goalId: 'g-audit',
    },
    {
      id: 't-ext',
      title: 'Verify tests',
      date: '2026-12-31',
      durationMinutes: 20,
      category: 'Career',
      priority: 'medium',
      completed: false,
      recurring: 'none',
    },
  ];
  const linked = getLinkedTasksForGoal(goal, tasks);
  assert.equal(linked.length, 2);
  // 1 milestone done + 1 task done + 1 task open = 2 / 3 = 67%
  assert.equal(calculateDerivedGoalProgress(goal, linked), 67);
});

test('audit: archived habits do not count toward active achievement progress', () => {
  const state = createCleanUniverseState();
  state.habits = [
    {
      id: 'h-arch',
      name: 'Old habit',
      category: 'Wellness',
      blossom: 'peony',
      kind: 'binary',
      target: 1,
      unit: 'day',
      xpReward: 10,
      paused: false,
      archived: true,
      history: { '2026-12-30': 1 },
      restDates: [],
      createdAt: '2026-12-01',
    },
  ];
  const firstSprout = evaluateAchievements(state).find((a) => a.id === 'ach-first-sprout');
  assert.ok(firstSprout);
  assert.equal(firstSprout.current, 0);
  assert.equal(firstSprout.met, false);
});

test('audit: reconcileAchievements retains all ach-* reward keys beyond 500 rewards', () => {
  const state = createCleanUniverseState();
  // Seed a valid already-unlocked achievement fixture so no new achievement unlocks here.
  state.forest.achievements = [
    {
      id: 'ach-first-sprout',
      title: 'First Sprout',
      description: 'Complete your first habit check-in in the garden.',
      unlocked: true,
      unlockedDate: '2026-12-30',
      xpBonus: 50,
      icon: 'sprout',
      category: 'Habits',
    },
  ];
  state.forest.claimedXpKeys = { 'ach-ach-first-sprout': '2026-12-30T00:00:00.000Z' };
  state.forest.rewardHistory = [
    {
      id: 'rew-ach-ach-first-sprout',
      date: '2026-12-30',
      sourceKey: 'ach-ach-first-sprout',
      label: 'Achievement unlocked: First Sprout',
      xp: 50,
    },
  ];
  const baseCount = state.forest.rewardHistory.filter((r) => r.sourceKey.startsWith('ach-')).length;
  assert.ok(baseCount > 0);
  const filler = Array.from({ length: 520 }, (_, i) => ({
    id: `rew-f-${i}`,
    date: '2026-12-30',
    sourceKey: `misc-${i}`,
    label: `Misc ${i}`,
    xp: 5,
  }));
  state.forest.rewardHistory = [...state.forest.rewardHistory, ...filler];
  const xpBefore = state.forest.xp;
  const res = reconcileAchievements(state);
  assert.equal(res.newlyUnlocked.length, 0);
  assert.equal(res.state.forest.xp, xpBefore);
  const retainedAch = res.state.forest.rewardHistory.filter((r) => r.sourceKey.startsWith('ach-')).length;
  assert.equal(retainedAch, baseCount);
});

test('audit: exported v2 backup round-trips cleanly and sanitizes malformed draft/achievements', () => {
  const initial = createCleanUniverseState();
  const exported = JSON.stringify({
    ...initial,
    version: CURRENT_STATE_VERSION,
    journalDraft: { date: 'bad-date', title: 123, mood: 'invalid', energy: 99, body: 'kept' },
    forest: {
      ...initial.forest,
      achievements: [null, { id: '', title: 'bad' }, { id: 'ach-first-sprout', title: 'First Sprout', unlocked: true, xpBonus: 50 }],
    },
  });
  const res = validateImportJson(exported, createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.journalDraft?.mood, 'good');
  assert.equal(res.state.journalDraft?.energy, 4);
  assert.equal(res.state.journalDraft?.body, 'kept');
  assert.equal(res.state.journalDraft?.title, '');
  assert.equal(res.state.forest.achievements.length, 1);
  assert.equal(res.state.habits.length, initial.habits.length);
  assert.equal(res.state.focusSessions.length, initial.focusSessions.length);
});

// ---------------------------------------------------------------------------
// Checkpoint 1: Schema v3 (Namaj Tracker & Activity Target System)
// ---------------------------------------------------------------------------

test('checkpoint 1: migrates v2 backup to v3 preserving all existing records without fabricating history', () => {
  const initial = createCleanUniverseState();
  const v2 = {
    version: 2,
    settings: { ...initial.settings, name: 'Tariq' },
    habits: initial.habits,
    tasks: initial.tasks,
    goals: initial.goals,
    journalEntries: initial.journalEntries,
    diaryPages: {
      '2026-12-30': { date: '2026-12-30', content: 'Quiet evening reflection.', updatedAt: '2026-12-30T20:00:00Z' },
    },
    finance: initial.finance,
    forest: initial.forest,
    focusSessions: initial.focusSessions,
    focusSessionsCompleted: initial.focusSessionsCompleted,
  };

  const res = migrateAndSanitizeState(v2, createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.version, CURRENT_STATE_VERSION);
  assert.equal(res.state.settings.name, 'Tariq');
  assert.equal(res.state.habits.length, initial.habits.length);
  assert.equal(res.state.tasks.length, initial.tasks.length);
  assert.equal(res.state.goals.length, initial.goals.length);
  assert.equal(res.state.focusSessions.length, initial.focusSessions.length);
  assert.equal(res.state.diaryPages['2026-12-30']?.content, 'Quiet evening reflection.');
  assert.equal(res.state.forest.xp, initial.forest.xp);
  assert.deepEqual(res.state.namajLogs, {});
  assert.deepEqual(res.state.manualActivityLogs, []);
  assert.equal(res.state.activityTargets.length, 5);
  assert.deepEqual(
    res.state.activityTargets.map((a) => [a.name, a.dailyTargetMinutes]),
    [
      ['English', 60],
      ['Academic Study', 120],
      ['Programming', 120],
      ['Walking', 60],
      ['Workout', 30],
    ]
  );
  // Effective-date history retains legacy 240 before migration and 120 from migration date onward
  const programming = res.state.activityTargets.find((a) => a.id === 'act-programming');
  assert.ok(programming?.targetHistory && programming.targetHistory.length >= 2);
  assert.ok(programming.targetHistory.some((h) => h.dailyTargetMinutes === 240));
  assert.equal(programming.targetHistory[programming.targetHistory.length - 1].dailyTargetMinutes, 120);
  assert.ok(res.warnings.some((w) => w.includes('v2 to v6')));
});

test('checkpoint 1: preserves custom activityTargets and does not overwrite with defaults', () => {
  const customPayload = {
    version: 3,
    activityTargets: [
      {
        id: 'act-custom-1',
        name: 'Quran Study',
        dailyTargetMinutes: 45,
        enabled: true,
        order: 0,
        tone: 'sage',
        createdAt: '2026-12-30T10:00:00Z',
        archived: false,
      },
      {
        id: 'act-custom-2',
        name: 'Sketching',
        dailyTargetMinutes: 30,
        enabled: false,
        order: 1,
        tone: 'blush',
        createdAt: '2026-12-30T10:00:00Z',
        archived: true,
      },
    ],
  };

  const res = validateImportJson(JSON.stringify(customPayload), createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.activityTargets.length, 2);
  assert.equal(res.state.activityTargets[0].name, 'Quran Study');
  assert.equal(res.state.activityTargets[1].archived, true);

  // Even an intentionally empty user-configured array must NOT be overwritten
  const emptyRes = validateImportJson(
    JSON.stringify({ version: 3, activityTargets: [] }),
    createCleanUniverseState
  );
  assert.equal(emptyRes.ok, true);
  assert.ok(emptyRes.state);
  assert.equal(emptyRes.state.activityTargets.length, 0);
});

test('checkpoint 1: sanitizes invalid namajLogs and manualActivityLogs cleanly', () => {
  const dirty = {
    version: 3,
    namajLogs: {
      'bad-date': { date: 'bad-date', prayers: { fajr: true } },
      '2026-12-30': {
        date: '2026-12-30',
        prayers: {
          fajr: true,
          dhuhr: 'yes', // invalid non-boolean
          asr: false,
          maghrib: true,
          isha: false,
          tahajjud: true, // invalid prayer name
        },
      },
      '2026-12-29': {
        date: '2026-12-29',
        prayers: { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false },
      },
    },
    manualActivityLogs: [
      { id: 'ml-1', activityId: 'act-walking', date: '2026-12-30', durationMinutes: 45, note: 'Evening walk' },
      { id: 'ml-1', activityId: 'act-walking', date: '2026-12-30', durationMinutes: 45 }, // duplicate id
      { id: 'ml-2', activityId: '', date: '2026-12-30', durationMinutes: 20 }, // malformed activityId
      { id: 'ml-3', activityId: 'act-workout', date: 'invalid', durationMinutes: 30 }, // invalid date
      { id: 'ml-4', activityId: 'act-workout', date: '2026-12-30', durationMinutes: -10 }, // negative duration
      { id: 'ml-5', activityId: 'act-workout', date: '2026-12-30', durationMinutes: 2000 }, // unreasonable duration
    ],
  };

  const res = validateImportJson(JSON.stringify(dirty), createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.deepEqual(Object.keys(res.state.namajLogs), ['2026-12-30']);
  assert.deepEqual(res.state.namajLogs['2026-12-30'].prayers, {
    fajr: true,
    dhuhr: false,
    asr: false,
    maghrib: true,
    isha: false,
  });
  assert.equal(res.state.manualActivityLogs.length, 1);
  assert.equal(res.state.manualActivityLogs[0].id, 'ml-1');
  assert.equal(res.state.manualActivityLogs[0].durationMinutes, 45);
  assert.ok(res.stats.dedupedRecords >= 8);
});

test('checkpoint 1: FocusSession backward compatibility and activityId preservation through timer', () => {
  const t0 = 1_700_000_000_000;
  let timer = createIdleTimer({
    mode: 'pomodoro',
    category: 'Deep Work',
    label: 'TypeScript practice',
    activityId: 'act-programming',
  });
  assert.equal(timer.activityId, 'act-programming');

  timer = setTimerMode(timer, 'stopwatch');
  assert.equal(timer.activityId, 'act-programming');

  timer = startTimer(timer, t0);
  const session = buildFocusSessionFromTimer(timer, t0 + 120_000);
  assert.ok(session);
  assert.equal(session.activityId, 'act-programming');
  assert.equal(session.focusedSeconds, 120);

  // Import validation preserves activityId on present sessions and keeps legacy sessions without it
  const imported = validateImportJson(
    JSON.stringify({
      version: 3,
      focusSessions: [
        session,
        { id: 'fs-legacy', date: '2026-12-29', focusedSeconds: 600, category: 'Study', label: 'Legacy' },
      ],
    }),
    createCleanUniverseState
  );
  assert.equal(imported.ok, true);
  assert.ok(imported.state);
  assert.equal(imported.state.focusSessions[0].activityId, 'act-programming');
  assert.equal(imported.state.focusSessions[1].activityId, undefined);
});

// ---------------------------------------------------------------------------
// Checkpoint 1.1: Data Integrity Hardening
// ---------------------------------------------------------------------------

test('checkpoint 1.1: rejects impossible calendar dates and accepts valid leap dates', () => {
  const payload = {
    version: 3,
    namajLogs: {
      '2026-02-31': { date: '2026-02-31', prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false } },
      '2026-13-01': { date: '2026-13-01', prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false } },
      '2026-00-10': { date: '2026-00-10', prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false } },
      '2026-04-31': { date: '2026-04-31', prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false } },
      '2028-02-29': {
        date: '2028-02-29',
        prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false },
        updatedAt: '2028-02-29T05:30:00.000Z',
      },
    },
    manualActivityLogs: [
      { id: 'ml-bad-date', activityId: 'act-walking', date: '2026-02-31', durationMinutes: 30, createdAt: '2026-02-28T10:00:00Z' },
      { id: 'ml-leap', activityId: 'act-walking', date: '2028-02-29', durationMinutes: 30, createdAt: '2028-02-29T18:00:00Z' },
    ],
  };

  const res = validateImportJson(JSON.stringify(payload), createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.deepEqual(Object.keys(res.state.namajLogs), ['2028-02-29']);
  assert.equal(res.state.namajLogs['2028-02-29'].updatedAt, '2028-02-29T05:30:00.000Z');
  assert.deepEqual(res.state.manualActivityLogs.map((l) => l.id), ['ml-leap']);
  assert.equal(res.stats.dedupedRecords, 5);
});

test('checkpoint 1.1: validates ISO timestamps cleanly and rejects malformed updatedAt', () => {
  const payload = {
    version: 3,
    namajLogs: {
      '2026-12-30': {
        date: '2026-12-30',
        prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false },
        updatedAt: 'bad',
      },
      '2026-12-29': {
        date: '2026-12-29',
        prayers: { fajr: false, dhuhr: true, asr: false, maghrib: false, isha: false },
        updatedAt: '2026-12-29T13:15:00+06:00',
      },
      '2026-12-28': {
        date: '2026-12-28',
        prayers: { fajr: false, dhuhr: false, asr: true, maghrib: false, isha: false },
        updatedAt: '   ',
      },
    },
    manualActivityLogs: [
      { id: 'ml-ts-ok', activityId: 'act-walking', date: '2026-12-30', durationMinutes: 20, createdAt: '2026-12-30T08:00:00.000Z' },
      { id: 'ml-ts-bad', activityId: 'act-walking', date: '2026-12-30', durationMinutes: 25, createdAt: 'bad' },
    ],
  };

  const res = validateImportJson(JSON.stringify(payload), createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.equal(res.state.namajLogs['2026-12-30'].updatedAt, undefined);
  assert.equal(res.state.namajLogs['2026-12-29'].updatedAt, '2026-12-29T13:15:00+06:00');
  assert.equal(res.state.namajLogs['2026-12-28'].updatedAt, undefined);
  assert.equal(res.state.manualActivityLogs[0].createdAt, '2026-12-30T08:00:00.000Z');
  assert.match(res.state.manualActivityLogs[1].createdAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('checkpoint 1.1: rejects fractional, zero, negative, and excessive targets and durations', () => {
  const payload = {
    version: 3,
    activityTargets: [
      { id: 'a-ok', name: 'Reading', dailyTargetMinutes: 45, enabled: true, order: 10, archived: false },
      { id: 'a-frac', name: 'Fractional', dailyTargetMinutes: 59.4, enabled: true, order: 1, archived: false },
      { id: 'a-zero', name: 'Zero', dailyTargetMinutes: 0, enabled: true, order: 2, archived: false },
      { id: 'a-neg', name: 'Negative', dailyTargetMinutes: -15, enabled: true, order: 3, archived: false },
      { id: 'a-huge', name: 'Huge', dailyTargetMinutes: 2000, enabled: true, order: 4, archived: false },
      { id: 'a-str', name: 'String', dailyTargetMinutes: '60', enabled: true, order: 5, archived: false },
    ],
    manualActivityLogs: [
      { id: 'm-ok', activityId: 'a-ok', date: '2026-12-30', durationMinutes: 30, createdAt: '2026-12-30T10:00:00Z' },
      { id: 'm-frac', activityId: 'a-ok', date: '2026-12-30', durationMinutes: 12.5, createdAt: '2026-12-30T10:00:00Z' },
      { id: 'm-zero', activityId: 'a-ok', date: '2026-12-30', durationMinutes: 0, createdAt: '2026-12-30T10:00:00Z' },
      { id: 'm-neg', activityId: 'a-ok', date: '2026-12-30', durationMinutes: -5, createdAt: '2026-12-30T10:00:00Z' },
      { id: 'm-huge', activityId: 'a-ok', date: '2026-12-30', durationMinutes: 1441, createdAt: '2026-12-30T10:00:00Z' },
    ],
  };

  const res = validateImportJson(JSON.stringify(payload), createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.deepEqual(res.state.activityTargets.map((a) => a.id), ['a-ok']);
  assert.equal(res.state.activityTargets[0].order, 0);
  assert.deepEqual(res.state.manualActivityLogs.map((l) => l.id), ['m-ok']);
  assert.equal(res.stats.dedupedRecords, 9);
});

test('checkpoint 1.1: partially malformed activityTargets normalizes order to 0..n-1 and keeps relative order', () => {
  const payload = {
    version: 3,
    activityTargets: [
      null,
      { id: 'act-b', name: 'Second', dailyTargetMinutes: 30, enabled: true, order: 5, archived: false },
      { id: 'act-b', name: 'Duplicate', dailyTargetMinutes: 40, enabled: true, order: 0, archived: false },
      { id: 'act-c', name: 'Tie A', dailyTargetMinutes: 20, enabled: false, order: 5, archived: false },
      { id: 'act-a', name: 'First', dailyTargetMinutes: 60, enabled: true, order: -2, archived: false },
      { id: 'act-d', name: 'No order', dailyTargetMinutes: 15, enabled: true, order: 'bad', archived: true },
      { id: '', name: 'No id', dailyTargetMinutes: 15, enabled: true, order: 1, archived: false },
    ],
  };

  const res = validateImportJson(JSON.stringify(payload), createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.deepEqual(
    res.state.activityTargets.map((a) => ({ id: a.id, name: a.name, order: a.order })),
    [
      { id: 'act-a', name: 'First', order: 0 },
      { id: 'act-b', name: 'Second', order: 1 },
      { id: 'act-c', name: 'Tie A', order: 2 },
      { id: 'act-d', name: 'No order', order: 3 },
    ]
  );
  assert.equal(res.stats.dedupedRecords, 3);
});

test('checkpoint 1.1: v3 export/import round-trip and v1 -> v3 -> v3 migration idempotency', () => {
  const base = createCleanUniverseState();
  const v3Input = {
    ...base,
    version: 3,
    namajLogs: {
      '2026-12-30': {
        date: '2026-12-30',
        prayers: { fajr: true, dhuhr: true, asr: true, maghrib: false, isha: true },
        updatedAt: '2026-12-30T21:00:00.000Z',
      },
    },
    manualActivityLogs: [
      {
        id: 'ml-orphan',
        activityId: 'act-deleted-previously',
        date: '2026-12-29',
        durationMinutes: 40,
        createdAt: '2026-12-29T17:00:00.000Z',
        note: 'Orphaned historical walk',
      },
    ],
  };

  const pass1 = validateImportJson(JSON.stringify(v3Input), createCleanUniverseState);
  assert.equal(pass1.ok, true);
  assert.ok(pass1.state);
  const pass2 = validateImportJson(JSON.stringify(pass1.state), createCleanUniverseState);
  assert.equal(pass2.ok, true);
  assert.ok(pass2.state);
  assert.equal(pass2.warnings.length, 0);
  assert.deepEqual(pass2.state.namajLogs, pass1.state.namajLogs);
  assert.deepEqual(pass2.state.activityTargets, pass1.state.activityTargets);
  assert.deepEqual(pass2.state.manualActivityLogs, pass1.state.manualActivityLogs);
  // Orphaned manual log referencing a non-existent activityId is preserved
  assert.equal(pass2.state.manualActivityLogs[0].activityId, 'act-deleted-previously');
  // Achievements stay JSON-identical across re-imports (sanitization may add an
  // explicit `unlockedDate: undefined`), with none unlocked from clean input.
  assert.deepEqual(
    JSON.parse(JSON.stringify(pass2.state.forest.achievements)),
    JSON.parse(JSON.stringify(pass1.state.forest.achievements))
  );
  assert.equal(pass2.state.forest.achievements.length > 0, true);
  assert.equal(pass2.state.forest.achievements.some((a) => a.unlocked), false);
  assert.deepEqual(pass2.state.forest.rewardHistory, []);

  // v1 -> v3 -> v3 idempotency
  const v1 = { version: 1, habits: base.habits, tasks: [], goals: [], journalEntries: [], forest: base.forest };
  const mig1 = migrateAndSanitizeState(v1, createCleanUniverseState);
  assert.equal(mig1.ok, true);
  assert.ok(mig1.state);
  assert.equal(mig1.state.version, CURRENT_STATE_VERSION);
  const mig2 = migrateAndSanitizeState(mig1.state, createCleanUniverseState);
  assert.equal(mig2.ok, true);
  assert.ok(mig2.state);
  assert.equal(mig2.warnings.length, 0);
  assert.deepEqual(mig2.state.activityTargets, mig1.state.activityTargets);
  assert.deepEqual(mig2.state.forest.rewardHistory, base.forest.rewardHistory);
});

test('checkpoint 1.1: explicit null new fields and legacy activeTimer without activityId are safe', () => {
  const payload = {
    version: 3,
    namajLogs: null,
    activityTargets: null,
    manualActivityLogs: null,
    activeTimer: {
      id: 'tm-legacy',
      mode: 'pomodoro',
      phase: 'focus',
      status: 'paused',
      focusDurationMinutes: 25,
      breakDurationMinutes: 5,
      category: 'Deep Work',
      label: 'Legacy run',
      sessionStartedAtMs: 1_700_000_000_000,
      segmentStartedAtMs: null,
      accumulatedFocusMs: 60_000,
      accumulatedBreakMs: 0,
      breakSegmentStartedAtMs: null,
    },
  };

  const res = validateImportJson(JSON.stringify(payload), createCleanUniverseState);
  assert.equal(res.ok, true);
  assert.ok(res.state);
  assert.deepEqual(res.state.namajLogs, {});
  assert.deepEqual(res.state.manualActivityLogs, []);
  assert.equal(res.state.activityTargets.length, 5);
  assert.equal(res.state.activeTimer?.id, 'tm-legacy');
  assert.equal(res.state.activeTimer?.activityId, undefined);
});

test('checkpoint 1.1: full timer lifecycle preserves activityId across start, pause, break, resume, and mode change', () => {
  const t0 = 1_700_000_000_000;
  let timer = createIdleTimer({
    mode: 'pomodoro',
    category: 'Study',
    label: 'Algorithms',
    activityId: 'act-academic',
  });
  timer = startTimer(timer, t0);
  assert.equal(timer.activityId, 'act-academic');
  timer = pauseTimer(timer, t0 + 30_000);
  assert.equal(timer.activityId, 'act-academic');
  timer = switchTimerPhase(timer, 'break', t0 + 30_000, true);
  assert.equal(timer.activityId, 'act-academic');
  timer = switchTimerPhase(timer, 'focus', t0 + 90_000, true);
  assert.equal(timer.activityId, 'act-academic');
  timer = pauseTimer(timer, t0 + 120_000);
  const session = buildFocusSessionFromTimer(timer, t0 + 120_000);
  assert.ok(session);
  assert.equal(session.activityId, 'act-academic');
  assert.equal(session.focusedSeconds, 60);

  const switched = setTimerMode(timer, 'stopwatch');
  assert.equal(switched.activityId, 'act-academic');
});

// ---------------------------------------------------------------------------
// Complete Feature Tests: Namaj Tracker & Activity Target System
// ---------------------------------------------------------------------------

test('namaj: day counts, streaks (today open allowed), period summary, and permanent milestones', () => {
  const base = new Date(2026, 11, 31); // Dec 31, 2026
  const d = (offset: number) => getOffsetDateKey(offset, base);
  const full = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  const partial = { fajr: true, dhuhr: true, asr: false, maghrib: false, isha: false };

  const namajLogs = {
    [d(-10)]: { date: d(-10), prayers: full },
    [d(-9)]: { date: d(-9), prayers: full },
    [d(-8)]: { date: d(-8), prayers: full },
    [d(-7)]: { date: d(-7), prayers: full },
    // gap on d(-6)
    [d(-2)]: { date: d(-2), prayers: full },
    [d(-1)]: { date: d(-1), prayers: full },
    [d(0)]: { date: d(0), prayers: partial }, // today still open
  };

  assert.equal(getNamajDayCount(namajLogs[d(0)]), 2);
  assert.equal(getTotalCompletedPrayers(namajLogs), 32);

  const streaks = calculateNamajStreaks(namajLogs, base);
  assert.equal(streaks.current, 2); // d(-2) and d(-1), today still open
  assert.equal(streaks.best, 4); // d(-10)..d(-7)

  const summary = getNamajPeriodSummary(namajLogs, [d(-2), d(-1), d(0)], d(0));
  assert.equal(summary.totalCompleted, 12);
  assert.equal(summary.totalPossible, 15);
  assert.equal(summary.completionRate, 80);
  assert.equal(summary.perfectDays, 2);

  const ms = getNamajMilestoneStatuses(32);
  assert.equal(ms[0].threshold, 50);
  assert.equal(ms[0].remaining, 18);
  assert.equal(ms[0].met, false);

  // Permanent milestone achievement unlocks once at 50 and stays unlocked even if unmarked
  const state = createCleanUniverseState();
  state.namajLogs = {};
  for (let i = 0; i < 10; i++) {
    const dk = d(-i);
    state.namajLogs[dk] = { date: dk, prayers: { ...full } };
  }
  assert.equal(getTotalCompletedPrayers(state.namajLogs), 50);
  const xpBefore = state.forest.xp;
  const unlockedRes = reconcileAchievements(state, d(0));
  assert.ok(unlockedRes.newlyUnlocked.some((a) => a.id === 'ach-namaj-50'));
  // 10 full days also unlocks the 7-full-day badge (ach-namaj-days-7, +60 XP) alongside ach-namaj-50 (+75 XP)
  assert.ok(unlockedRes.newlyUnlocked.some((a) => a.id === 'ach-namaj-days-7'));
  const xpAfterUnlock = unlockedRes.state.forest.xp;
  assert.equal(xpAfterUnlock, xpBefore + 75 + 60);

  // Unmark a prayer so total drops to 49 — badge stays unlocked and XP is not duplicated
  const droppedState = {
    ...unlockedRes.state,
    namajLogs: {
      ...unlockedRes.state.namajLogs,
      [d(0)]: { date: d(0), prayers: { ...full, isha: false } },
    },
  };
  assert.equal(getTotalCompletedPrayers(droppedState.namajLogs), 49);
  const afterDrop = reconcileAchievements(droppedState, d(0));
  assert.equal(afterDrop.newlyUnlocked.length, 0);
  assert.equal(afterDrop.state.forest.achievements.find((a) => a.id === 'ach-namaj-50')?.unlocked, true);
  assert.equal(afterDrop.state.forest.xp, xpAfterUnlock);

  // Re-reach 50 prayers — milestone XP MUST NOT be awarded a second time
  const rereached = {
    ...afterDrop.state,
    namajLogs: {
      ...afterDrop.state.namajLogs,
      [d(0)]: { date: d(0), prayers: { ...full } },
    },
  };
  const afterRereach = reconcileAchievements(rereached, d(0));
  assert.equal(afterRereach.newlyUnlocked.length, 0);
  assert.equal(afterRereach.state.forest.xp, xpAfterUnlock);
});

test('activities: timer and manual minutes derive separately with zero double-counting and update on delete', () => {
  const base = createCleanUniverseState();
  const today = getLocalDateKey();
  const yesterday = getOffsetDateKey(-1);

  base.focusSessions = [
    {
      id: 'fs-walk-1',
      dedupKey: 'k-walk-1',
      date: today,
      startedAt: '2026-12-31T06:00:00Z',
      endedAt: '2026-12-31T06:30:00Z',
      mode: 'stopwatch',
      category: 'Health',
      label: 'Morning walk',
      focusedSeconds: 1800, // 30m
      activityId: 'act-walking',
    },
    {
      id: 'fs-prog-1',
      dedupKey: 'k-prog-1',
      date: yesterday,
      startedAt: '2026-12-30T10:00:00Z',
      endedAt: '2026-12-30T11:00:00Z',
      mode: 'pomodoro',
      category: 'Deep Work',
      label: 'Build UI',
      focusedSeconds: 3600, // 60m
      activityId: 'act-programming',
    },
  ];
  base.manualActivityLogs = [
    {
      id: 'ml-walk-1',
      activityId: 'act-walking',
      date: today,
      durationMinutes: 25,
      createdAt: '2026-12-31T18:00:00Z',
      note: 'Evening walk',
    },
    {
      id: 'ml-orphan-1',
      activityId: 'act-removed',
      date: yesterday,
      durationMinutes: 20,
      createdAt: '2026-12-30T19:00:00Z',
    },
  ];

  const walkToday = getActivityMinutesForDate(base, 'act-walking', today);
  assert.equal(walkToday.timerMinutes, 30);
  assert.equal(walkToday.manualMinutes, 25);
  assert.equal(walkToday.totalMinutes, 55);

  const daily = calculateDailyActivityProgress(base, today);
  const walkingRow = daily.find((r) => r.activity.id === 'act-walking');
  assert.ok(walkingRow);
  assert.equal(walkingRow.progressPercent, 92); // 55 / 60
  assert.equal(walkingRow.targetMet, false);

  // Deleting the Focus Session updates activity progress immediately
  const afterDelete = {
    ...base,
    focusSessions: base.focusSessions.filter((s) => s.id !== 'fs-walk-1'),
  };
  const walkAfterDelete = getActivityMinutesForDate(afterDelete, 'act-walking', today);
  assert.equal(walkAfterDelete.timerMinutes, 0);
  assert.equal(walkAfterDelete.manualMinutes, 25);
  assert.equal(walkAfterDelete.totalMinutes, 25);

  // Period analytics preserves orphaned historical logs cleanly
  const analytics = calculateActivityPeriodAnalytics(base, [yesterday, today], today);
  assert.equal(analytics.totalTimerMinutes, 90);
  assert.equal(analytics.totalManualMinutes, 45);
  assert.equal(analytics.totalMinutes, 135);
  const orphan = analytics.items.find((i) => i.activityId === 'act-removed');
  assert.ok(orphan);
  assert.equal(orphan.orphaned, true);
  assert.equal(orphan.manualMinutes, 20);
});

test('activities: empty analytics reports honest zero/null values without fabrication', () => {
  const empty = createCleanUniverseState();
  empty.focusSessions = [];
  empty.manualActivityLogs = [];
  const today = getLocalDateKey();
  const analytics = calculateActivityPeriodAnalytics(empty, [today], today);
  assert.equal(analytics.hasAnyData, false);
  assert.equal(analytics.totalMinutes, 0);
  assert.equal(analytics.attainmentPercent, 0);
});
