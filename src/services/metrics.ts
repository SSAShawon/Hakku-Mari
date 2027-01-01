import type {
  Achievement,
  AchievementCategory,
  ActivityTarget,
  ActivityTone,
  FocusSession,
  Goal,
  Habit,
  NamajDayLog,
  PrayerName,
  TaskItem,
  UniverseState,
} from '../types/universe';
import {
  getLocalDateKey,
  getOffsetDateKey,
  isHabitCompletedOn,
  isHabitRestOn,
} from './calculations';

// ---------------------------------------------------------------------------
// Diary & Journal text helpers
// ---------------------------------------------------------------------------

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function estimateReadingMinutes(wordCount: number): number {
  if (wordCount <= 0) return 0;
  return Math.max(1, Math.ceil(wordCount / 200));
}

// ---------------------------------------------------------------------------
// Advanced Habit scheduling, streaks & 28-day consistency (zero-penalty)
// ---------------------------------------------------------------------------

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function getWeekdayFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(y, m - 1, d).getDay();
}

export function isHabitScheduledOn(habit: Habit, dateKey: string): boolean {
  if (!habit.scheduledDays || habit.scheduledDays.length === 0) return true;
  return habit.scheduledDays.includes(getWeekdayFromDateKey(dateKey));
}

/**
 * Current gentle streak: counts consecutive scheduled non-rest days completed,
 * without breaking yesterday's streak while today is still open.
 */
export function calculateCurrentHabitStreak(habit: Habit, baseDate: Date = new Date()): number {
  let streak = 0;
  for (let i = 0; i < 120; i++) {
    const key = getOffsetDateKey(-i, baseDate);
    if (!isHabitScheduledOn(habit, key)) continue;
    if (isHabitRestOn(habit, key)) continue;
    if (isHabitCompletedOn(habit, key)) {
      streak += 1;
    } else {
      if (i === 0) continue;
      break;
    }
  }
  return streak;
}

/**
 * Best streak across the habit's recorded history (up to 180 days window).
 * Never punishes rest or unscheduled days.
 */
export function calculateBestHabitStreak(habit: Habit, baseDate: Date = new Date()): number {
  let best = 0;
  let running = 0;
  for (let i = 179; i >= 0; i--) {
    const key = getOffsetDateKey(-i, baseDate);
    if (!isHabitScheduledOn(habit, key) || isHabitRestOn(habit, key)) continue;
    if (isHabitCompletedOn(habit, key)) {
      running += 1;
      if (running > best) best = running;
    } else {
      running = 0;
    }
  }
  return best;
}

/**
 * 28-day consistency calculated strictly over scheduled, non-rest days on or after createdAt.
 * Returns null if there are zero eligible days (zero-fabrication rule).
 */
export function calculateHabitConsistency28(
  habit: Habit,
  baseDate: Date = new Date()
): { completed: number; eligible: number; rate: number | null } {
  let completed = 0;
  let eligible = 0;
  for (let i = 0; i < 28; i++) {
    const key = getOffsetDateKey(-i, baseDate);
    if (habit.createdAt && key < habit.createdAt) continue;
    if (!isHabitScheduledOn(habit, key) || isHabitRestOn(habit, key)) continue;
    eligible += 1;
    if (isHabitCompletedOn(habit, key)) completed += 1;
  }
  return {
    completed,
    eligible,
    rate: eligible > 0 ? Math.round((completed / eligible) * 100) : null,
  };
}

// ---------------------------------------------------------------------------
// Goal derived progress & overdue awareness
// ---------------------------------------------------------------------------

export function getLinkedTasksForGoal(goal: Goal, allTasks: TaskItem[] = []): TaskItem[] {
  const idSet = new Set(goal.linkedTaskIds ?? []);
  return allTasks.filter((t) => t.goalId === goal.id || idSet.has(t.id));
}

export function calculateDerivedGoalProgress(goal: Goal, linkedTasks?: TaskItem[]): number {
  const milestonesTotal = goal.milestones.length;
  const milestonesDone = goal.milestones.filter((m) => m.completed).length;
  const checklist = goal.checklist ?? [];
  const checklistTotal = checklist.length;
  const checklistDone = checklist.filter((c) => c.done).length;
  const taskList = linkedTasks ?? [];
  const tasksTotal = taskList.length;
  const tasksDone = taskList.filter((t) => t.completed).length;

  const totalItems = milestonesTotal + checklistTotal + tasksTotal;
  if (totalItems === 0) {
    if (goal.status === 'completed') return 100;
    return Math.min(100, Math.max(0, Math.round(goal.manualProgress ?? 0)));
  }
  return Math.round(((milestonesDone + checklistDone + tasksDone) / totalItems) * 100);
}

export function isGoalOverdue(
  goal: Goal,
  todayKey: string = getLocalDateKey(),
  linkedTasks?: TaskItem[]
): boolean {
  if (goal.status === 'completed' || goal.status === 'archived') return false;
  if (!goal.targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(goal.targetDate)) return false;
  const pct = calculateDerivedGoalProgress(goal, linkedTasks);
  return pct < 100 && goal.targetDate < todayKey;
}

// ---------------------------------------------------------------------------
// Weekly Review metrics (Single source of truth — zero fabrication)
// ---------------------------------------------------------------------------

export interface WeeklyDayBreakdown {
  date: string;
  label: string;
  focusedSeconds: number;
  focusedMinutes: number;
  targetMinutes: number;
  habitRate: number | null;
  habitsCompleted: number;
  habitsEligible: number;
  hasActivity: boolean;
}

export interface ActivityBreakdownItem {
  category: string;
  seconds: number;
  minutes: number;
  sharePercent: number;
}

export interface WeeklyReviewMetrics {
  startDate: string;
  endDate: string;
  totalFocusedSeconds: number;
  previousWeekFocusedSeconds: number;
  focusDeltaSeconds: number;
  focusDeltaPercent: number | null;
  dailyTargetMinutes: number;
  averageHabitConsistency: number | null;
  previousWeekHabitConsistency: number | null;
  habitDeltaPercent: number | null;
  bestDay: WeeklyDayBreakdown | null;
  missedDays: string[];
  days: WeeklyDayBreakdown[];
  activityBreakdown: ActivityBreakdownItem[];
  sessions: FocusSession[];
  hasFocusData: boolean;
  hasHabitData: boolean;
}

function getHabitDayCounts(habits: Habit[], dateKey: string): { completed: number; eligible: number; rate: number | null } {
  const active = habits.filter((h) => !h.archived && !h.paused);
  let completed = 0;
  let eligible = 0;
  for (const h of active) {
    if (h.createdAt && dateKey < h.createdAt) continue;
    if (!isHabitScheduledOn(h, dateKey) || isHabitRestOn(h, dateKey)) continue;
    eligible += 1;
    if (isHabitCompletedOn(h, dateKey)) completed += 1;
  }
  return {
    completed,
    eligible,
    rate: eligible > 0 ? Math.round((completed / eligible) * 100) : null,
  };
}

export function calculateWeeklyReview(
  state: UniverseState,
  endDate: Date = new Date()
): WeeklyReviewMetrics {
  const dailyTargetMinutes = Math.max(15, state.settings.dailyFocusTargetMinutes ?? 90);
  const currentKeys = Array.from({ length: 7 }, (_, i) => getOffsetDateKey(i - 6, endDate));
  const previousKeys = Array.from({ length: 7 }, (_, i) => getOffsetDateKey(i - 13, endDate));
  const currentSet = new Set(currentKeys);
  const previousSet = new Set(previousKeys);

  const focusByDate: Record<string, number> = {};
  const focusByCategory: Record<string, number> = {};
  let totalFocusedSeconds = 0;
  let previousWeekFocusedSeconds = 0;
  const weekSessions: FocusSession[] = [];

  for (const session of state.focusSessions) {
    const secs = Math.max(0, Math.floor(session.focusedSeconds));
    if (currentSet.has(session.date)) {
      totalFocusedSeconds += secs;
      focusByDate[session.date] = (focusByDate[session.date] ?? 0) + secs;
      const cat = session.category || 'General';
      focusByCategory[cat] = (focusByCategory[cat] ?? 0) + secs;
      weekSessions.push(session);
    } else if (previousSet.has(session.date)) {
      previousWeekFocusedSeconds += secs;
    }
  }

  weekSessions.sort((a, b) => b.endedAt.localeCompare(a.endedAt));

  const days: WeeklyDayBreakdown[] = currentKeys.map((dk) => {
    const d = new Date(`${dk}T00:00:00`);
    const focusedSeconds = focusByDate[dk] ?? 0;
    const hCounts = getHabitDayCounts(state.habits, dk);
    const hasActivity = focusedSeconds > 0 || hCounts.completed > 0;
    return {
      date: dk,
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      focusedSeconds,
      focusedMinutes: Math.round(focusedSeconds / 60),
      targetMinutes: dailyTargetMinutes,
      habitRate: hCounts.rate,
      habitsCompleted: hCounts.completed,
      habitsEligible: hCounts.eligible,
      hasActivity,
    };
  });

  const habitDaysWithData = days.filter((d) => d.habitRate !== null);
  const averageHabitConsistency = habitDaysWithData.length
    ? Math.round(habitDaysWithData.reduce((acc, d) => acc + (d.habitRate ?? 0), 0) / habitDaysWithData.length)
    : null;

  const prevHabitRates = previousKeys
    .map((dk) => getHabitDayCounts(state.habits, dk).rate)
    .filter((r): r is number => r !== null);
  const previousWeekHabitConsistency = prevHabitRates.length
    ? Math.round(prevHabitRates.reduce((acc, r) => acc + r, 0) / prevHabitRates.length)
    : null;

  const activeDays = days.filter((d) => d.hasActivity);
  const bestDay = activeDays.length
    ? [...activeDays].sort(
        (a, b) =>
          (b.focusedMinutes / Math.max(1, dailyTargetMinutes)) +
          (b.habitRate ?? 0) / 100 -
          ((a.focusedMinutes / Math.max(1, dailyTargetMinutes)) + (a.habitRate ?? 0) / 100)
      )[0]
    : null;

  const todayKey = getLocalDateKey(endDate);
  // Today is still in progress and must never be marked as a missed/failed day
  const missedDays = days.filter((d) => d.date < todayKey && !d.hasActivity).map((d) => d.date);

  const activityBreakdown: ActivityBreakdownItem[] = Object.entries(focusByCategory)
    .map(([category, seconds]) => ({
      category,
      seconds,
      minutes: Math.round(seconds / 60),
      sharePercent: totalFocusedSeconds > 0 ? Math.round((seconds / totalFocusedSeconds) * 100) : 0,
    }))
    .sort((a, b) => b.seconds - a.seconds);

  const focusDeltaSeconds = totalFocusedSeconds - previousWeekFocusedSeconds;
  const focusDeltaPercent =
    previousWeekFocusedSeconds > 0
      ? Math.round((focusDeltaSeconds / previousWeekFocusedSeconds) * 100)
      : null;
  const habitDeltaPercent =
    averageHabitConsistency !== null && previousWeekHabitConsistency !== null
      ? averageHabitConsistency - previousWeekHabitConsistency
      : null;

  return {
    startDate: currentKeys[0],
    endDate: currentKeys[currentKeys.length - 1],
    totalFocusedSeconds,
    previousWeekFocusedSeconds,
    focusDeltaSeconds,
    focusDeltaPercent,
    dailyTargetMinutes,
    averageHabitConsistency,
    previousWeekHabitConsistency,
    habitDeltaPercent,
    bestDay,
    missedDays,
    days,
    activityBreakdown,
    sessions: weekSessions,
    hasFocusData: totalFocusedSeconds > 0,
    hasHabitData: habitDaysWithData.length > 0,
  };
}

// ---------------------------------------------------------------------------
// Monthly Analytics (Zero-fabrication calendar heatmap & comparisons)
// ---------------------------------------------------------------------------

export interface MonthlyHeatmapCell {
  date: string;
  day: number;
  habitRate: number | null;
  focusedMinutes: number;
  journaled: boolean;
  /** True only when real user records exist on this local calendar date */
  hasData: boolean;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface MonthlyAnalytics {
  monthKey: string;
  monthLabel: string;
  totalFocusedMinutes: number;
  previousMonthFocusedMinutes: number;
  focusDeltaPercent: number | null;
  averageHabitConsistency: number | null;
  journalDays: number;
  activeDaysCount: number;
  daysInMonth: number;
  heatmapCells: (MonthlyHeatmapCell | null)[];
  focusTrend: { day: string; minutes: number }[];
  activityDistribution: ActivityBreakdownItem[];
  goalsSummary: { id: string; title: string; progress: number; overdue: boolean; status: string }[];
  hasAnyData: boolean;
}

export function calculateMonthlyAnalytics(
  state: UniverseState,
  monthCursor: Date = new Date(),
  todayKey: string = getLocalDateKey()
): MonthlyAnalytics {
  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthLabel = monthCursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startWeekday = new Date(year, month, 1).getDay();

  const prevDate = new Date(year, month - 1, 1);
  const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const focusByDate: Record<string, number> = {};
  const focusByCat: Record<string, number> = {};
  let totalFocusedSeconds = 0;
  let prevFocusedSeconds = 0;

  for (const s of state.focusSessions) {
    if (s.date.startsWith(monthKey)) {
      const secs = Math.max(0, Math.floor(s.focusedSeconds));
      totalFocusedSeconds += secs;
      focusByDate[s.date] = (focusByDate[s.date] ?? 0) + secs;
      const cat = s.category || 'General';
      focusByCat[cat] = (focusByCat[cat] ?? 0) + secs;
    } else if (s.date.startsWith(prevMonthKey)) {
      prevFocusedSeconds += Math.max(0, Math.floor(s.focusedSeconds));
    }
  }

  const journalDateSet = new Set<string>();
  for (const j of state.journalEntries) {
    if (j.date.startsWith(monthKey)) journalDateSet.add(j.date);
  }
  for (const dp of Object.values(state.diaryPages ?? {})) {
    if (dp.date.startsWith(monthKey) && dp.content.trim().length > 0) {
      journalDateSet.add(dp.date);
    }
  }

  const heatmapCells: (MonthlyHeatmapCell | null)[] = Array.from({ length: startWeekday }, () => null);
  const focusTrend: { day: string; minutes: number }[] = [];
  const habitRates: number[] = [];
  let activeDaysCount = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dk = `${monthKey}-${String(day).padStart(2, '0')}`;
    const focusedMinutes = Math.round((focusByDate[dk] ?? 0) / 60);
    const hCounts = getHabitDayCounts(state.habits, dk);
    const journaled = journalDateSet.has(dk);
    const hasData = focusedMinutes > 0 || hCounts.completed > 0 || journaled;

    if (hasData) activeDaysCount += 1;
    if (hCounts.rate !== null && dk <= todayKey) habitRates.push(hCounts.rate);

    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (hasData) {
      const score = (hCounts.rate ?? 0) + Math.min(60, focusedMinutes) + (journaled ? 20 : 0);
      if (score >= 120) intensity = 4;
      else if (score >= 80) intensity = 3;
      else if (score >= 40) intensity = 2;
      else intensity = 1;
    }

    heatmapCells.push({
      date: dk,
      day,
      habitRate: hCounts.rate,
      focusedMinutes,
      journaled,
      hasData,
      intensity,
    });
    focusTrend.push({ day: String(day).padStart(2, '0'), minutes: focusedMinutes });
  }

  const activityDistribution: ActivityBreakdownItem[] = Object.entries(focusByCat)
    .map(([category, seconds]) => ({
      category,
      seconds,
      minutes: Math.round(seconds / 60),
      sharePercent: totalFocusedSeconds > 0 ? Math.round((seconds / totalFocusedSeconds) * 100) : 0,
    }))
    .sort((a, b) => b.seconds - a.seconds);

  const totalFocusedMinutes = Math.round(totalFocusedSeconds / 60);
  const previousMonthFocusedMinutes = Math.round(prevFocusedSeconds / 60);
  const focusDeltaPercent =
    previousMonthFocusedMinutes > 0
      ? Math.round(((totalFocusedMinutes - previousMonthFocusedMinutes) / previousMonthFocusedMinutes) * 100)
      : null;

  const averageHabitConsistency = habitRates.length
    ? Math.round(habitRates.reduce((acc, r) => acc + r, 0) / habitRates.length)
    : null;

  const goalsSummary = state.goals
    .filter((g) => g.status !== 'archived')
    .map((g) => {
      const linked = getLinkedTasksForGoal(g, state.tasks);
      return {
        id: g.id,
        title: g.title,
        progress: calculateDerivedGoalProgress(g, linked),
        overdue: isGoalOverdue(g, todayKey, linked),
        status: g.status ?? 'active',
      };
    });

  return {
    monthKey,
    monthLabel,
    totalFocusedMinutes,
    previousMonthFocusedMinutes,
    focusDeltaPercent,
    averageHabitConsistency,
    journalDays: journalDateSet.size,
    activeDaysCount,
    daysInMonth,
    heatmapCells,
    focusTrend,
    activityDistribution,
    goalsSummary,
    hasAnyData: activeDaysCount > 0 || totalFocusedMinutes > 0 || journalDateSet.size > 0,
  };
}

// ---------------------------------------------------------------------------
// Structured Achievements Evaluation (Idempotent, unlock once only)
// ---------------------------------------------------------------------------

export const LEGACY_BASELINE_MARKER = 'legacy-baseline' as const;

export function getActivityTargetMinutesForDate(
  activity: Pick<ActivityTarget, 'dailyTargetMinutes' | 'targetHistory'>,
  dateKey: string
): number {
  const history = (activity.targetHistory ?? [])
    .filter((entry) => entry && entry.effectiveFrom && entry.effectiveFrom <= dateKey && entry.dailyTargetMinutes >= 1)
    .slice()
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  if (history.length > 0) {
    return Math.max(1, Math.round(history[history.length - 1].dailyTargetMinutes));
  }
  const allHistory = (activity.targetHistory ?? [])
    .filter((entry) => entry && entry.effectiveFrom && entry.dailyTargetMinutes >= 1)
    .slice()
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  if (allHistory.length > 0) {
    return Math.max(1, Math.round(allHistory[0].dailyTargetMinutes));
  }
  return Math.max(1, Math.round(activity.dailyTargetMinutes));
}

export function isPermanentProfileRewardKey(key: string): boolean {
  return key.startsWith('ach-') || key.startsWith('act-xp-') || key.startsWith('daily-champ-xp-');
}

export interface AchievementEvaluation {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  icon: Achievement['icon'];
  xpBonus: number;
  current: number;
  target: number;
  met: boolean;
}

export function evaluateAchievements(
  state: UniverseState,
  todayKey: string = getLocalDateKey()
): AchievementEvaluation[] {
  const activeHabits = state.habits.filter((h) => !h.archived);
  const completedHabitEvents = activeHabits.reduce((sum, h) => {
    return (
      sum +
      Object.values(h.history).filter((val) => val >= h.target).length
    );
  }, 0);

  const bestOverallStreak = activeHabits.reduce(
    (max, h) => Math.max(max, calculateBestHabitStreak(h)),
    0
  );

  const pastFocusSessions = state.focusSessions.filter((s) => s.date <= todayKey);
  const totalFocusMinutes = Math.round(
    pastFocusSessions.reduce((sum, s) => sum + Math.max(0, s.focusedSeconds), 0) / 60
  );
  const focusCount = pastFocusSessions.length;

  const hydrationGoalDays = Object.entries(state.waterLogs).filter(
    ([dateKey, w]) => dateKey <= todayKey && w.glasses >= w.goalGlasses
  ).length;
  const sleepCount = state.sleepLogs.filter((s) => s.date <= todayKey).length;

  const pagesRead = state.learning.books.reduce((sum, b) => sum + Math.max(0, b.pagesRead), 0);

  const reflectionDates = new Set<string>([
    ...state.journalEntries.filter((j) => j.date <= todayKey).map((j) => j.date),
    ...Object.values(state.diaryPages ?? {})
      .filter((d) => d.date <= todayKey && d.content.trim().length > 0)
      .map((d) => d.date),
  ]);
  const journalDays = reflectionDates.size;

  const activeGoals = state.goals.filter((g) => g.status !== 'archived');
  const completedGoals = activeGoals.filter(
    (g) => g.status === 'completed' || calculateDerivedGoalProgress(g, getLinkedTasksForGoal(g, state.tasks)) >= 100
  ).length;
  const completedMilestones = activeGoals.reduce(
    (sum, g) => sum + g.milestones.filter((m) => m.completed).length,
    0
  );

  const uniqueActiveDays = new Set<string>();
  for (const h of activeHabits) {
    for (const [dk, val] of Object.entries(h.history)) {
      if (dk <= todayKey && val >= h.target) uniqueActiveDays.add(dk);
    }
  }
  for (const s of pastFocusSessions) uniqueActiveDays.add(s.date);
  for (const d of reflectionDates) uniqueActiveDays.add(d);
  for (const [dk, log] of Object.entries(state.namajLogs ?? {})) {
    if (dk <= todayKey && getNamajDayCount(log) > 0) uniqueActiveDays.add(dk);
  }
  for (const ml of state.manualActivityLogs ?? []) {
    if (ml.date <= todayKey) uniqueActiveDays.add(ml.date);
  }

  const totalPrayers = getTotalCompletedPrayers(state.namajLogs ?? {}, todayKey);
  const fullNamajDays = getNamajFullDaysCount(state.namajLogs ?? {}, todayKey);
  const completedDaysMap = getCompletedTargetDaysByActivity(state, todayKey);
  const dailyStatus = evaluateDailyCompletionStatus(state, todayKey);

  // Daily achievements are permanent: detect any historical qualifying day on or before today.
  const dailyCandidateDates = new Set<string>([todayKey]);
  for (const s of state.focusSessions) {
    if (s.activityId && s.date <= todayKey) dailyCandidateDates.add(s.date);
  }
  for (const ml of state.manualActivityLogs ?? []) {
    if (ml.date <= todayKey) dailyCandidateDates.add(ml.date);
  }
  for (const dk of Object.keys(state.namajLogs ?? {})) {
    if (dk <= todayKey) dailyCandidateDates.add(dk);
  }
  for (const d of reflectionDates) dailyCandidateDates.add(d);
  for (const t of state.tasks) {
    if (t.completed && t.date <= todayKey) dailyCandidateDates.add(t.date);
  }
  let hasEverDailyChampion = false;
  let hasEverPerfectDay = false;
  let hasEverGoldenDay = false;
  for (const dk of dailyCandidateDates) {
    const status = evaluateDailyCompletionStatus(state, dk);
    if (status.isDailyChampion) hasEverDailyChampion = true;
    if (status.isPerfectDay) hasEverPerfectDay = true;
    if (status.isGoldenDay) hasEverGoldenDay = true;
  }

  const activityBadgeEvals: AchievementEvaluation[] = ACTIVITY_BADGE_DEFINITIONS.flatMap((group) => {
    const completedDays = completedDaysMap.get(group.activityId) ?? 0;
    return group.tiers.map((tier) => ({
      id: tier.id,
      title: `${group.label}: ${tier.title}`,
      description: `Reach your ${group.label} daily target on ${tier.daysRequired} days.`,
      category: 'Focus' as AchievementCategory,
      icon: tier.icon,
      xpBonus: tier.xpBonus,
      current: Math.min(tier.daysRequired, completedDays),
      target: tier.daysRequired,
      met: completedDays >= tier.daysRequired,
    }));
  });

  const namajFullDayEvals: AchievementEvaluation[] = NAMAJ_FULL_DAY_MILESTONES.map((ms) => ({
    id: ms.id,
    title: ms.title,
    description: `Complete all 5 daily prayers on ${ms.daysRequired} full days.`,
    category: 'Consistency' as AchievementCategory,
    icon: ms.icon,
    xpBonus: ms.xpBonus,
    current: Math.min(ms.daysRequired, fullNamajDays),
    target: ms.daysRequired,
    met: fullNamajDays >= ms.daysRequired,
  }));

  const dailyAchievementEvals: AchievementEvaluation[] = [
    {
      id: 'ach-daily-champion',
      title: 'Daily Champion',
      description: 'Complete all active default daily activity targets on the same day.',
      category: 'Focus',
      icon: 'sun',
      // Daily Champion badge itself grants no one-time XP; its +30 XP / +20 Coins are daily once-per-date rewards.
      xpBonus: 0,
      current: hasEverDailyChampion ? dailyStatus.activitiesTotal : dailyStatus.activitiesDone,
      target: dailyStatus.activitiesTotal,
      met: hasEverDailyChampion,
    },
    {
      id: 'ach-perfect-day',
      title: 'Perfect Day',
      description: 'Complete all active default daily activities and all 5 Namaj prayers in one day.',
      category: 'Consistency',
      icon: 'sparkles',
      xpBonus: 75,
      current: hasEverPerfectDay
        ? dailyStatus.activitiesTotal + 5
        : dailyStatus.activitiesDone + dailyStatus.prayersDone,
      target: dailyStatus.activitiesTotal + 5,
      met: hasEverPerfectDay,
    },
    {
      id: 'ach-golden-day',
      title: 'Golden Day',
      description: 'Achieve a Perfect Day plus a Journal/Diary reflection or completed Planner task on the same local date.',
      category: 'Consistency',
      icon: 'heart',
      xpBonus: 100,
      current: hasEverGoldenDay
        ? dailyStatus.activitiesTotal + 6
        : dailyStatus.activitiesDone +
          dailyStatus.prayersDone +
          (dailyStatus.hasReflectionOrTask ? 1 : 0),
      target: dailyStatus.activitiesTotal + 6,
      met: hasEverGoldenDay,
    },
  ];

  return [
    {
      id: 'ach-first-sprout',
      title: 'First Sprout',
      description: 'Complete your first habit check-in in the garden.',
      category: 'Habits',
      icon: 'sprout',
      xpBonus: 50,
      current: Math.min(1, completedHabitEvents),
      target: 1,
      met: completedHabitEvents >= 1,
    },
    {
      id: 'ach-gentle-streak',
      title: 'Gentle Consistency',
      description: 'Maintain a 7-day habit streak without penalty for rest days.',
      category: 'Consistency',
      icon: 'sun',
      xpBonus: 100,
      current: Math.min(7, bestOverallStreak),
      target: 7,
      met: bestOverallStreak >= 7,
    },
    {
      id: 'ach-first-focus',
      title: 'Quiet Focus',
      description: 'Save 3 dedicated focus sessions in your planner.',
      category: 'Focus',
      icon: 'compass',
      xpBonus: 75,
      current: Math.min(3, focusCount),
      target: 3,
      met: focusCount >= 3,
    },
    {
      id: 'ach-deep-hours',
      title: 'Deep Hourglass',
      description: 'Accumulate 180 focused minutes (3 hours) of recorded flow.',
      category: 'Focus',
      icon: 'sparkles',
      xpBonus: 120,
      current: Math.min(180, totalFocusMinutes),
      target: 180,
      met: totalFocusMinutes >= 180,
    },
    {
      id: 'ach-clear-spring',
      title: 'Clear Spring',
      description: 'Reach your daily hydration target 5 times.',
      category: 'Health',
      icon: 'droplet',
      xpBonus: 75,
      current: Math.min(5, hydrationGoalDays),
      target: 5,
      met: hydrationGoalDays >= 5,
    },
    {
      id: 'ach-moonlit-rest',
      title: 'Moonlit Rest',
      description: 'Record 7 nights of sleep in My Health.',
      category: 'Health',
      icon: 'moon',
      xpBonus: 80,
      current: Math.min(7, sleepCount),
      target: 7,
      met: sleepCount >= 7,
    },
    {
      id: 'ach-quiet-reader',
      title: 'Quiet Reader',
      description: 'Read 500 pages across your personal shelf.',
      category: 'Learning',
      icon: 'book',
      xpBonus: 90,
      current: Math.min(500, pagesRead),
      target: 500,
      met: pagesRead >= 500,
    },
    {
      id: 'ach-open-heart',
      title: 'Open Heart',
      description: 'Record reflections across 5 distinct days in Journal or Diary.',
      category: 'Journal',
      icon: 'heart',
      xpBonus: 100,
      current: Math.min(5, journalDays),
      target: 5,
      met: journalDays >= 5,
    },
    {
      id: 'ach-stepping-stones',
      title: 'Stepping Stones',
      description: 'Complete 5 goal milestones across your horizon.',
      category: 'Goals',
      icon: 'compass',
      xpBonus: 100,
      current: Math.min(5, completedMilestones),
      target: 5,
      met: completedMilestones >= 5,
    },
    {
      id: 'ach-horizon-reached',
      title: 'Horizon Reached',
      description: 'Complete an entire goal chapter.',
      category: 'Goals',
      icon: 'sparkles',
      xpBonus: 150,
      current: Math.min(1, completedGoals),
      target: 1,
      met: completedGoals >= 1,
    },
    {
      id: 'ach-active-constellation',
      title: 'Steady Rhythm',
      description: 'Show up across 14 unique days in any realm.',
      category: 'Consistency',
      icon: 'sun',
      xpBonus: 125,
      current: Math.min(14, uniqueActiveDays.size),
      target: 14,
      met: uniqueActiveDays.size >= 14,
    },
    {
      id: 'ach-namaj-50',
      title: 'Dawn Devotion',
      description: 'Complete 50 daily prayers in My Peace.',
      category: 'Consistency',
      icon: 'moon',
      xpBonus: 75,
      current: Math.min(50, totalPrayers),
      target: 50,
      met: totalPrayers >= 50,
    },
    {
      id: 'ach-namaj-125',
      title: 'Quiet Sanctuary',
      description: 'Complete 125 daily prayers in My Peace.',
      category: 'Consistency',
      icon: 'sparkles',
      xpBonus: 100,
      current: Math.min(125, totalPrayers),
      target: 125,
      met: totalPrayers >= 125,
    },
    {
      id: 'ach-namaj-250',
      title: 'Steadfast Light',
      description: 'Complete 250 daily prayers in My Peace.',
      category: 'Consistency',
      icon: 'sun',
      xpBonus: 150,
      current: Math.min(250, totalPrayers),
      target: 250,
      met: totalPrayers >= 250,
    },
    {
      id: 'ach-namaj-500',
      title: 'Fivefold Horizon',
      description: 'Complete 500 daily prayers in My Peace.',
      category: 'Consistency',
      icon: 'compass',
      xpBonus: 220,
      current: Math.min(500, totalPrayers),
      target: 500,
      met: totalPrayers >= 500,
    },
    {
      id: 'ach-namaj-1000',
      title: 'Thousand Reflections',
      description: 'Complete 1,000 daily prayers in My Peace.',
      category: 'Consistency',
      icon: 'heart',
      xpBonus: 350,
      current: Math.min(1000, totalPrayers),
      target: 1000,
      met: totalPrayers >= 1000,
    },
    ...activityBadgeEvals,
    ...namajFullDayEvals,
    ...dailyAchievementEvals,
  ];
}

/**
 * Reconciles achievements idempotently: newly satisfied achievements unlock ONCE,
 * adding their xpBonus once via a unique `ach-${id}` rewardHistory sourceKey.
 */
export function reconcileAchievements(
  state: UniverseState,
  todayKey: string = getLocalDateKey()
): { state: UniverseState; newlyUnlocked: Achievement[] } {
  const evals = evaluateAchievements(state, todayKey);
  const existingById = new Map(state.forest.achievements.map((a) => [a.id, a]));
  const rewardedKeys = new Set(state.forest.rewardHistory.map((r) => r.sourceKey));
  const claimedXpKeys: Record<string, string> = { ...(state.forest.claimedXpKeys ?? {}) };
  const nowIso = new Date().toISOString();

  const newlyUnlocked: Achievement[] = [];
  let xpToAdd = 0;
  let claimsChanged = false;
  const newRewards = [...state.forest.rewardHistory];

  const ensureClaim = (sourceKey: string) => {
    if (!claimedXpKeys[sourceKey]) {
      claimedXpKeys[sourceKey] = nowIso;
      claimsChanged = true;
    }
  };

  const nextAchievements: Achievement[] = evals.map((ev) => {
    const prev = existingById.get(ev.id);
    if (prev?.unlocked) {
      ensureClaim(`ach-${ev.id}`);
      return {
        ...prev,
        title: ev.title,
        description: ev.description,
        category: ev.category,
        icon: ev.icon,
        xpBonus: ev.xpBonus,
      };
    }

    if (ev.met) {
      const unlocked: Achievement = {
        id: ev.id,
        title: ev.title,
        description: ev.description,
        category: ev.category,
        icon: ev.icon,
        xpBonus: ev.xpBonus,
        unlocked: true,
        unlockedDate: todayKey,
      };
      newlyUnlocked.push(unlocked);
      const sourceKey = `ach-${ev.id}`;
      const alreadyClaimed = Boolean(claimedXpKeys[sourceKey] || rewardedKeys.has(sourceKey));
      if (!alreadyClaimed) {
        claimedXpKeys[sourceKey] = nowIso;
        claimsChanged = true;
        rewardedKeys.add(sourceKey);
        if (ev.xpBonus > 0) {
          xpToAdd += ev.xpBonus;
          newRewards.unshift({
            id: `rew-ach-${ev.id}`,
            date: todayKey,
            sourceKey,
            label: `Achievement unlocked: ${ev.title}`,
            xp: ev.xpBonus,
          });
        }
      } else {
        ensureClaim(sourceKey);
      }
      return unlocked;
    }

    return {
      id: ev.id,
      title: ev.title,
      description: ev.description,
      category: ev.category,
      icon: ev.icon,
      xpBonus: ev.xpBonus,
      unlocked: false,
    };
  });

  if (
    newlyUnlocked.length === 0 &&
    !claimsChanged &&
    nextAchievements.length === state.forest.achievements.length &&
    nextAchievements.every((a, i) => a.id === state.forest.achievements[i]?.id && a.category === state.forest.achievements[i]?.category)
  ) {
    return { state, newlyUnlocked: [] };
  }

  const permanentRewards = newRewards.filter((r) => isPermanentProfileRewardKey(r.sourceKey));
  const otherRewards = newRewards.filter((r) => !isPermanentProfileRewardKey(r.sourceKey)).slice(0, 500);

  return {
    newlyUnlocked,
    state: {
      ...state,
      forest: {
        ...state.forest,
        xp: state.forest.xp + xpToAdd,
        achievements: nextAchievements,
        claimedXpKeys,
        rewardHistory: [...permanentRewards, ...otherRewards],
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Namaj Tracker (5 daily prayers, streaks, periods & milestones)
// ---------------------------------------------------------------------------

export const PRAYER_ORDER: readonly PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_LABELS: Record<PrayerName, string> = {
  fajr: 'Fajr',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
};

export const PRAYER_XP_REWARD = 10;

export const NAMAJ_MILESTONES = [50, 125, 250, 500, 1000] as const;

export function getNamajDayCount(log?: NamajDayLog): number {
  if (!log) return 0;
  return PRAYER_ORDER.reduce((sum, prayer) => sum + (log.prayers[prayer] ? 1 : 0), 0);
}

export function getTotalCompletedPrayers(
  namajLogs: Record<string, NamajDayLog>,
  todayKey: string = getLocalDateKey()
): number {
  let total = 0;
  for (const [dateKey, log] of Object.entries(namajLogs)) {
    if (dateKey > todayKey) continue;
    total += getNamajDayCount(log);
  }
  return total;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function isNextCalendarDay(prevKey: string, nextKey: string): boolean {
  const prev = parseDateKeyLocal(prevKey);
  prev.setDate(prev.getDate() + 1);
  return getLocalDateKey(prev) === nextKey;
}

/**
 * Current & best Namaj streaks counted strictly over complete 5/5 prayer days.
 * Today may remain open without breaking yesterday's current streak.
 */
export function calculateNamajStreaks(
  namajLogs: Record<string, NamajDayLog>,
  baseDate: Date = new Date()
): { current: number; best: number } {
  const todayKey = getLocalDateKey(baseDate);
  const perfectDates = Object.entries(namajLogs)
    .filter(([dk, log]) => dk <= todayKey && getNamajDayCount(log) === 5)
    .map(([dk]) => dk)
    .sort();

  let best = 0;
  let running = 0;
  let prevKey: string | null = null;
  for (const dk of perfectDates) {
    if (prevKey && isNextCalendarDay(prevKey, dk)) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > best) best = running;
    prevKey = dk;
  }

  let current = 0;
  const cursor = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  for (let i = 0; i < 3650; i++) {
    const dk = getLocalDateKey(cursor);
    const done = getNamajDayCount(namajLogs[dk]) === 5;
    if (done) {
      current += 1;
    } else if (i === 0) {
      // Allow today to still be in progress
      cursor.setDate(cursor.getDate() - 1);
      continue;
    } else {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }

  return { current, best };
}

export interface NamajMilestoneStatus {
  threshold: number;
  remaining: number;
  progressPercent: number;
  met: boolean;
}

export function getNamajMilestoneStatuses(totalCompleted: number): NamajMilestoneStatus[] {
  const safe = Math.max(0, totalCompleted);
  return NAMAJ_MILESTONES.map((threshold) => ({
    threshold,
    remaining: Math.max(0, threshold - safe),
    progressPercent: Math.min(100, Math.round((safe / threshold) * 100)),
    met: safe >= threshold,
  }));
}

export interface NamajPeriodSummary {
  days: { date: string; count: number; prayers: Record<PrayerName, boolean> }[];
  totalCompleted: number;
  totalPossible: number;
  completionRate: number | null;
  perfectDays: number;
  recordedDays: number;
}

export function getNamajPeriodSummary(
  namajLogs: Record<string, NamajDayLog>,
  dateKeys: string[],
  todayKey: string = getLocalDateKey()
): NamajPeriodSummary {
  let totalCompleted = 0;
  let totalPossible = 0;
  let perfectDays = 0;
  let recordedDays = 0;

  const days = dateKeys.map((dk) => {
    const log = namajLogs[dk];
    const prayers: Record<PrayerName, boolean> = log
      ? log.prayers
      : { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false };
    const count = getNamajDayCount(log);
    if (count > 0) recordedDays += 1;
    if (count === 5) perfectDays += 1;
    totalCompleted += count;
    if (dk <= todayKey) {
      totalPossible += 5;
    }
    return { date: dk, count, prayers };
  });

  return {
    days,
    totalCompleted,
    totalPossible,
    completionRate: totalPossible > 0 ? Math.round((totalCompleted / totalPossible) * 100) : null,
    perfectDays,
    recordedDays,
  };
}

// ---------------------------------------------------------------------------
// Activity Target System (derived strictly from focusSessions + manualActivityLogs)
// ---------------------------------------------------------------------------

export interface ActivityDayBreakdown {
  activity: ActivityTarget;
  timerSeconds: number;
  timerMinutes: number;
  manualMinutes: number;
  totalMinutes: number;
  targetMinutes: number;
  progressPercent: number;
  targetMet: boolean;
}

export function getActivityMinutesForDate(
  state: Pick<UniverseState, 'focusSessions' | 'manualActivityLogs'>,
  activityId: string,
  dateKey: string
): { timerSeconds: number; timerMinutes: number; manualMinutes: number; totalMinutes: number } {
  let timerSeconds = 0;
  for (const s of state.focusSessions) {
    if (s.date === dateKey && s.activityId === activityId) {
      timerSeconds += Math.max(0, Math.floor(s.focusedSeconds));
    }
  }
  let manualMinutes = 0;
  for (const ml of state.manualActivityLogs ?? []) {
    if (ml.date === dateKey && ml.activityId === activityId) {
      manualMinutes += Math.max(0, Math.floor(ml.durationMinutes));
    }
  }
  const timerMinutes = Math.round(timerSeconds / 60);
  return {
    timerSeconds,
    timerMinutes,
    manualMinutes,
    totalMinutes: timerMinutes + manualMinutes,
  };
}

export function calculateDailyActivityProgress(
  state: Pick<UniverseState, 'activityTargets' | 'focusSessions' | 'manualActivityLogs'>,
  dateKey: string,
  options?: { includeDisabled?: boolean; includeArchived?: boolean }
): ActivityDayBreakdown[] {
  const ordered = [...(state.activityTargets ?? [])].sort((a, b) => a.order - b.order);
  const filtered = ordered.filter((a) => {
    if (!options?.includeArchived && a.archived) return false;
    if (!options?.includeDisabled && !a.enabled) return false;
    return true;
  });

  return filtered.map((activity) => {
    const mins = getActivityMinutesForDate(state, activity.id, dateKey);
    const targetMinutes = getActivityTargetMinutesForDate(activity, dateKey);
    return {
      activity,
      ...mins,
      targetMinutes,
      progressPercent: Math.min(100, Math.round((mins.totalMinutes / targetMinutes) * 100)),
      targetMet: mins.totalMinutes >= targetMinutes,
    };
  });
}

export interface ActivityPeriodItem {
  activityId: string;
  name: string;
  tone: ActivityTone;
  enabled: boolean;
  archived: boolean;
  orphaned: boolean;
  dailyTargetMinutes: number;
  periodTargetMinutes: number;
  timerMinutes: number;
  manualMinutes: number;
  totalMinutes: number;
  daysMetTarget: number;
  eligibleDays: number;
  consistencyPercent: number | null;
}

export interface ActivityDailyTrendPoint {
  date: string;
  label: string;
  timerMinutes: number;
  manualMinutes: number;
  totalMinutes: number;
  targetMinutes: number;
}

export interface ActivityPeriodAnalytics {
  totalTimerMinutes: number;
  totalManualMinutes: number;
  totalMinutes: number;
  totalTargetMinutes: number;
  attainmentPercent: number | null;
  hasAnyData: boolean;
  items: ActivityPeriodItem[];
  dailyTrend: ActivityDailyTrendPoint[];
}

export function calculateActivityPeriodAnalytics(
  state: Pick<UniverseState, 'activityTargets' | 'focusSessions' | 'manualActivityLogs'>,
  dateKeys: string[],
  todayKey: string = getLocalDateKey()
): ActivityPeriodAnalytics {
  const dateSet = new Set(dateKeys);
  const elapsedKeys = dateKeys.filter((dk) => dk <= todayKey);
  const elapsedCount = elapsedKeys.length;
  const targets = [...(state.activityTargets ?? [])].sort((a, b) => a.order - b.order);
  const targetById = new Map(targets.map((a) => [a.id, a]));

  const perActTimerSec = new Map<string, Map<string, number>>();
  const perActManualMin = new Map<string, Map<string, number>>();
  const seenActivityIds = new Set<string>(targets.map((a) => a.id));

  const dailyTimerSec: Record<string, number> = {};
  const dailyManualMin: Record<string, number> = {};

  for (const s of state.focusSessions) {
    if (!dateSet.has(s.date) || !s.activityId) continue;
    const secs = Math.max(0, Math.floor(s.focusedSeconds));
    seenActivityIds.add(s.activityId);
    let byDate = perActTimerSec.get(s.activityId);
    if (!byDate) {
      byDate = new Map();
      perActTimerSec.set(s.activityId, byDate);
    }
    byDate.set(s.date, (byDate.get(s.date) ?? 0) + secs);
    dailyTimerSec[s.date] = (dailyTimerSec[s.date] ?? 0) + secs;
  }

  for (const ml of state.manualActivityLogs ?? []) {
    if (!dateSet.has(ml.date)) continue;
    const mins = Math.max(0, Math.floor(ml.durationMinutes));
    seenActivityIds.add(ml.activityId);
    let byDate = perActManualMin.get(ml.activityId);
    if (!byDate) {
      byDate = new Map();
      perActManualMin.set(ml.activityId, byDate);
    }
    byDate.set(ml.date, (byDate.get(ml.date) ?? 0) + mins);
    dailyManualMin[ml.date] = (dailyManualMin[ml.date] ?? 0) + mins;
  }

  const getDailyTargetSum = (dk: string): number =>
    targets
      .filter((a) => a.enabled && !a.archived)
      .reduce((sum, a) => sum + getActivityTargetMinutesForDate(a, dk), 0);

  let totalTimerMinutes = 0;
  let totalManualMinutes = 0;
  const items: ActivityPeriodItem[] = [];

  for (const activityId of seenActivityIds) {
    const def = targetById.get(activityId);
    const byTimer = perActTimerSec.get(activityId);
    const byManual = perActManualMin.get(activityId);

    let actTimerSec = 0;
    let actManualMin = 0;
    let daysMetTarget = 0;
    let periodTargetMinutes = 0;

    for (const dk of dateKeys) {
      const ds = byTimer?.get(dk) ?? 0;
      const dm = byManual?.get(dk) ?? 0;
      actTimerSec += ds;
      actManualMin += dm;
      if (def && !def.archived && dk <= todayKey) {
        const dayTotal = Math.round(ds / 60) + dm;
        if (dayTotal >= getActivityTargetMinutesForDate(def, dk)) daysMetTarget += 1;
        if (def.enabled) periodTargetMinutes += getActivityTargetMinutesForDate(def, dk);
      }
    }

    const actTimerMin = Math.round(actTimerSec / 60);
    const actTotalMin = actTimerMin + actManualMin;

    // Skip archived/orphaned items with zero activity in this period to keep analytics clean
    if ((!def || def.archived || !def.enabled) && actTotalMin === 0) continue;

    totalTimerMinutes += actTimerMin;
    totalManualMinutes += actManualMin;

    const dailyTarget = def ? Math.max(1, def.dailyTargetMinutes) : 0;
    const eligibleDays = def && def.enabled && !def.archived ? elapsedCount : 0;

    items.push({
      activityId,
      name: def ? def.name : 'Archived activity',
      tone: def?.tone ?? 'lavender',
      enabled: def ? def.enabled : false,
      archived: def ? def.archived : true,
      orphaned: !def,
      dailyTargetMinutes: dailyTarget,
      periodTargetMinutes,
      timerMinutes: actTimerMin,
      manualMinutes: actManualMin,
      totalMinutes: actTotalMin,
      daysMetTarget,
      eligibleDays,
      consistencyPercent: eligibleDays > 0 ? Math.round((daysMetTarget / eligibleDays) * 100) : null,
    });
  }

  const dailyTrend: ActivityDailyTrendPoint[] = dateKeys.map((dk) => {
    const tMin = Math.round((dailyTimerSec[dk] ?? 0) / 60);
    const mMin = dailyManualMin[dk] ?? 0;
    const d = parseDateKeyLocal(dk);
    return {
      date: dk,
      label: dateKeys.length <= 7
        ? d.toLocaleDateString('en-US', { weekday: 'short' })
        : String(d.getDate()).padStart(2, '0'),
      timerMinutes: tMin,
      manualMinutes: mMin,
      totalMinutes: tMin + mMin,
      targetMinutes: getDailyTargetSum(dk),
    };
  });

  const totalMinutes = totalTimerMinutes + totalManualMinutes;
  const totalTargetMinutes = elapsedKeys.reduce((sum, dk) => sum + getDailyTargetSum(dk), 0);

  return {
    totalTimerMinutes,
    totalManualMinutes,
    totalMinutes,
    totalTargetMinutes,
    attainmentPercent: totalTargetMinutes > 0 ? Math.round((totalMinutes / totalTargetMinutes) * 100) : null,
    hasAnyData: totalMinutes > 0,
    items,
    dailyTrend,
  };
}

// ---------------------------------------------------------------------------
// Activity Profile XP, Activity Badges, Namaj Full-Day Badges & Daily Bonuses
// ---------------------------------------------------------------------------

export const DEFAULT_ACTIVITY_PROFILE_XP: Record<string, number> = {
  'act-english': 20,
  'act-academic': 35,
  'act-programming': 40,
  'act-walking': 20,
  'act-workout': 15,
};

export const DAILY_CHAMPION_XP_BONUS = 30;
export const DAILY_CHAMPION_COIN_BONUS = 20;

export const DEFAULT_FIVE_ACTIVITY_IDS = [
  'act-english',
  'act-academic',
  'act-programming',
  'act-walking',
  'act-workout',
] as const;

export function getActivityProfileXpReward(activity: { id: string; dailyTargetMinutes: number }): number {
  const preset = DEFAULT_ACTIVITY_PROFILE_XP[activity.id];
  if (preset !== undefined) return preset;
  return Math.max(10, Math.min(50, Math.round(activity.dailyTargetMinutes / 3)));
}

export interface ActivityBadgeTier {
  id: string;
  tier: 1 | 2 | 3 | 4;
  title: string;
  daysRequired: number;
  xpBonus: number;
  icon: Achievement['icon'];
}

export interface ActivityBadgeGroup {
  activityId: string;
  label: string;
  tiers: readonly ActivityBadgeTier[];
}

export const ACTIVITY_BADGE_DEFINITIONS: readonly ActivityBadgeGroup[] = [
  {
    activityId: 'act-english',
    label: 'English',
    tiers: [
      { id: 'ach-act-english-1', tier: 1, title: 'Beginner', daysRequired: 3, xpBonus: 30, icon: 'book' },
      { id: 'ach-act-english-2', tier: 2, title: 'Fluent Path', daysRequired: 14, xpBonus: 75, icon: 'sparkles' },
      { id: 'ach-act-english-3', tier: 3, title: 'Wordsmith', daysRequired: 30, xpBonus: 140, icon: 'compass' },
      { id: 'ach-act-english-4', tier: 4, title: 'Master', daysRequired: 90, xpBonus: 250, icon: 'sun' },
    ],
  },
  {
    activityId: 'act-academic',
    label: 'Academic Study',
    tiers: [
      { id: 'ach-act-academic-1', tier: 1, title: 'Learner', daysRequired: 3, xpBonus: 35, icon: 'book' },
      { id: 'ach-act-academic-2', tier: 2, title: 'Scholar', daysRequired: 14, xpBonus: 85, icon: 'compass' },
      { id: 'ach-act-academic-3', tier: 3, title: 'Academic Star', daysRequired: 30, xpBonus: 160, icon: 'sparkles' },
      { id: 'ach-act-academic-4', tier: 4, title: 'Grand Scholar', daysRequired: 90, xpBonus: 300, icon: 'sun' },
    ],
  },
  {
    activityId: 'act-programming',
    label: 'Programming',
    tiers: [
      { id: 'ach-act-programming-1', tier: 1, title: 'Coder', daysRequired: 3, xpBonus: 40, icon: 'compass' },
      { id: 'ach-act-programming-2', tier: 2, title: 'Builder', daysRequired: 14, xpBonus: 95, icon: 'sprout' },
      { id: 'ach-act-programming-3', tier: 3, title: 'Developer', daysRequired: 30, xpBonus: 180, icon: 'sparkles' },
      { id: 'ach-act-programming-4', tier: 4, title: 'Code Master', daysRequired: 90, xpBonus: 320, icon: 'sun' },
    ],
  },
  {
    activityId: 'act-walking',
    label: 'Walking',
    tiers: [
      { id: 'ach-act-walking-1', tier: 1, title: 'Walker', daysRequired: 3, xpBonus: 30, icon: 'sprout' },
      { id: 'ach-act-walking-2', tier: 2, title: 'Explorer', daysRequired: 14, xpBonus: 75, icon: 'compass' },
      { id: 'ach-act-walking-3', tier: 3, title: 'Trailblazer', daysRequired: 30, xpBonus: 140, icon: 'sun' },
      { id: 'ach-act-walking-4', tier: 4, title: 'Marathon Spirit', daysRequired: 90, xpBonus: 260, icon: 'sparkles' },
    ],
  },
  {
    activityId: 'act-workout',
    label: 'Workout',
    tiers: [
      { id: 'ach-act-workout-1', tier: 1, title: 'Starter', daysRequired: 3, xpBonus: 30, icon: 'sprout' },
      { id: 'ach-act-workout-2', tier: 2, title: 'Stronger', daysRequired: 14, xpBonus: 75, icon: 'sun' },
      { id: 'ach-act-workout-3', tier: 3, title: 'Athlete', daysRequired: 30, xpBonus: 140, icon: 'compass' },
      { id: 'ach-act-workout-4', tier: 4, title: 'Iron Spirit', daysRequired: 90, xpBonus: 260, icon: 'heart' },
    ],
  },
];

export const NAMAJ_FULL_DAY_MILESTONES: readonly {
  id: string;
  daysRequired: number;
  title: string;
  xpBonus: number;
  icon: Achievement['icon'];
}[] = [
  { id: 'ach-namaj-days-7', daysRequired: 7, title: 'Consistent Heart', xpBonus: 60, icon: 'moon' },
  { id: 'ach-namaj-days-30', daysRequired: 30, title: 'Steady Soul', xpBonus: 120, icon: 'sparkles' },
  { id: 'ach-namaj-days-50', daysRequired: 50, title: 'Faithful Routine', xpBonus: 180, icon: 'sun' },
  { id: 'ach-namaj-days-100', daysRequired: 100, title: 'Devoted Journey', xpBonus: 250, icon: 'compass' },
  { id: 'ach-namaj-days-250', daysRequired: 250, title: 'Lasting Commitment', xpBonus: 400, icon: 'heart' },
  { id: 'ach-namaj-days-500', daysRequired: 500, title: 'Timeless Dedication', xpBonus: 600, icon: 'sparkles' },
];

export function getNamajFullDaysCount(
  namajLogs: Record<string, NamajDayLog>,
  todayKey: string = getLocalDateKey()
): number {
  let count = 0;
  for (const [dateKey, log] of Object.entries(namajLogs)) {
    if (dateKey > todayKey) continue;
    if (getNamajDayCount(log) === 5) count += 1;
  }
  return count;
}

/**
 * Counts verified completed target-days per activity from actual Focus Sessions + Manual Logs.
 * - Aggregates focused seconds per activity/date before rounding to minutes.
 * - Uses effective-dated target history for each calendar date.
 * - Excludes future-dated activity and never rewrites historical logs.
 */
export function getCompletedTargetDaysByActivity(
  state: Pick<UniverseState, 'activityTargets' | 'focusSessions' | 'manualActivityLogs'>,
  todayKey: string = getLocalDateKey()
): Map<string, number> {
  const targetById = new Map((state.activityTargets ?? []).map((a) => [a.id, a]));
  const secondsByActDate = new Map<string, Map<string, number>>();
  const manualByActDate = new Map<string, Map<string, number>>();

  const add = (
    store: Map<string, Map<string, number>>,
    actId: string,
    dk: string,
    value: number
  ) => {
    if (!actId || !dk || value <= 0 || dk > todayKey) return;
    let map = store.get(actId);
    if (!map) {
      map = new Map();
      store.set(actId, map);
    }
    map.set(dk, (map.get(dk) ?? 0) + value);
  };

  for (const s of state.focusSessions) {
    if (s.activityId) {
      add(secondsByActDate, s.activityId, s.date, Math.max(0, s.focusedSeconds));
    }
  }
  for (const ml of state.manualActivityLogs ?? []) {
    add(manualByActDate, ml.activityId, ml.date, Math.max(0, Math.floor(ml.durationMinutes)));
  }

  const completedDays = new Map<string, number>();
  for (const [actId, act] of targetById.entries()) {
    const secondsMap = secondsByActDate.get(actId);
    const manualMap = manualByActDate.get(actId);
    const dateKeys = new Set<string>([
      ...(secondsMap ? secondsMap.keys() : []),
      ...(manualMap ? manualMap.keys() : []),
    ]);
    let days = 0;
    for (const dk of dateKeys) {
      const mins =
        Math.round((secondsMap?.get(dk) ?? 0) / 60) + (manualMap?.get(dk) ?? 0);
      const target = getActivityTargetMinutesForDate(act, dk);
      if (target > 0 && mins >= target) days += 1;
    }
    completedDays.set(actId, days);
  }
  return completedDays;
}

export function getActivityBadgeProgress(
  state: Pick<UniverseState, 'activityTargets' | 'focusSessions' | 'manualActivityLogs' | 'forest'>,
  activityId: string
): {
  completedDays: number;
  currentTier: ActivityBadgeTier | null;
  nextTier: ActivityBadgeTier | null;
  progressPercent: number;
} {
  const group = ACTIVITY_BADGE_DEFINITIONS.find((g) => g.activityId === activityId);
  if (!group) {
    return { completedDays: 0, currentTier: null, nextTier: null, progressPercent: 0 };
  }
  const completedDays = getCompletedTargetDaysByActivity(state).get(activityId) ?? 0;
  const unlockedSet = new Set(
    state.forest.achievements.filter((a) => a.unlocked).map((a) => a.id)
  );

  let currentTier: ActivityBadgeTier | null = null;
  let nextTier: ActivityBadgeTier | null = null;
  for (const tier of group.tiers) {
    if (unlockedSet.has(tier.id) || completedDays >= tier.daysRequired) {
      currentTier = tier;
    } else if (!nextTier) {
      nextTier = tier;
    }
  }
  const progressPercent = nextTier
    ? Math.min(100, Math.round((completedDays / nextTier.daysRequired) * 100))
    : 100;
  return { completedDays, currentTier, nextTier, progressPercent };
}

export function evaluateDailyCompletionStatus(
  state: Pick<
    UniverseState,
    'activityTargets' | 'focusSessions' | 'manualActivityLogs' | 'namajLogs' | 'journalEntries' | 'diaryPages' | 'tasks'
  >,
  dateKey: string
): {
  activitiesDone: number;
  activitiesTotal: number;
  prayersDone: number;
  hasReflectionOrTask: boolean;
  isDailyChampion: boolean;
  isPerfectDay: boolean;
  isGoldenDay: boolean;
} {
  // Consistent documented rule: only enabled, non-archived default commitments count.
  // Disabling/archiving a default excuses it instead of making Daily Champion/Perfect Day impossible.
  // Custom activities never count toward these daily milestones.
  const activeDefaults = DEFAULT_FIVE_ACTIVITY_IDS.map((id) =>
    (state.activityTargets ?? []).find((a) => a.id === id)
  ).filter((a): a is NonNullable<typeof a> => Boolean(a && !a.archived && a.enabled));

  let activitiesDone = 0;
  for (const act of activeDefaults) {
    const mins = getActivityMinutesForDate(state, act.id, dateKey);
    if (mins.totalMinutes >= getActivityTargetMinutesForDate(act, dateKey)) activitiesDone += 1;
  }
  const activitiesTotal = activeDefaults.length;
  const prayersDone = getNamajDayCount((state.namajLogs ?? {})[dateKey]);

  const hasJournal =
    state.journalEntries.some((j) => j.date === dateKey) ||
    Boolean(state.diaryPages?.[dateKey]?.content.trim());
  const hasCompletedTask = state.tasks.some((t) => t.date === dateKey && t.completed);
  const hasReflectionOrTask = hasJournal || hasCompletedTask;

  const isDailyChampion = activitiesTotal > 0 && activitiesDone === activitiesTotal;
  const isPerfectDay = isDailyChampion && prayersDone === 5;
  const isGoldenDay = isPerfectDay && hasReflectionOrTask;

  return {
    activitiesDone,
    activitiesTotal,
    prayersDone,
    hasReflectionOrTask,
    isDailyChampion,
    isPerfectDay,
    isGoldenDay,
  };
}

/**
 * Collects all local dates that may hold activity reward state (logs, durable keys, reward history).
 * Shared by Profile XP and Garden Coin reconciliation so historical corrections always settle.
 */
export function collectActivityRewardCandidateDates(
  state: Pick<UniverseState, 'focusSessions' | 'manualActivityLogs' | 'forest' | 'garden'>
): string[] {
  const dates = new Set<string>();
  const addFromKey = (key: string) => {
    const match = /-(\d{4}-\d{2}-\d{2})$/.exec(key);
    if (match) dates.add(match[1]);
  };
  for (const s of state.focusSessions) {
    if (s.date) dates.add(s.date);
  }
  for (const ml of state.manualActivityLogs ?? []) {
    if (ml.date) dates.add(ml.date);
  }
  for (const reward of state.forest.rewardHistory) {
    if (reward.sourceKey.startsWith('act-xp-') || reward.sourceKey.startsWith('daily-champ-xp-')) {
      addFromKey(reward.sourceKey);
    }
  }
  for (const key of Object.keys(state.forest.claimedXpKeys ?? {})) {
    if (key.startsWith('act-xp-') || key.startsWith('daily-champ-xp-')) {
      addFromKey(key);
    }
  }
  for (const key of Object.keys(state.garden?.claimedRewardKeys ?? {})) {
    if (key.startsWith('coin-act-') || key.startsWith('coin-daily-champ-')) {
      addFromKey(key);
    }
  }
  return Array.from(dates).sort();
}

/**
 * Idempotently grants & reconciles Profile XP for completed daily Activity Targets
 * and the Daily Champion Profile XP bonus (+30 XP) for one calendar date.
 * - Never touches Garden XP (`state.garden.xp`).
 * - Uses effective-dated targets, durable `claimedXpKeys`, and future-date guards.
 * - Refunds exact XP if a Focus Session/manual log is deleted or target is corrected upward.
 * - Respects `legacy-baseline` suppression markers seeded by schema migration.
 */
export function reconcileActivityProfileXp(
  state: UniverseState,
  dateKey: string = getLocalDateKey(),
  todayKey: string = getLocalDateKey()
): { state: UniverseState; xpDelta: number } {
  if (dateKey > todayKey) {
    return { state, xpDelta: 0 };
  }

  let nextXp = state.forest.xp;
  let nextHistory = [...state.forest.rewardHistory];
  const nextClaimedKeys: Record<string, string> = { ...(state.forest.claimedXpKeys ?? {}) };
  const nowIso = new Date().toISOString();
  const existingByKey = new Map(nextHistory.map((r) => [r.sourceKey, r]));
  let historyChanged = false;
  let claimsChanged = false;

  const addReward = (sourceKey: string, label: string, xp: number) => {
    nextXp += xp;
    const reward = {
      id: `rew-${sourceKey}`,
      date: dateKey,
      sourceKey,
      label,
      xp,
    };
    nextHistory.unshift(reward);
    existingByKey.set(sourceKey, reward);
    nextClaimedKeys[sourceKey] = nowIso;
    historyChanged = true;
    claimsChanged = true;
  };

  const refundReward = (sourceKey: string) => {
    const existing = existingByKey.get(sourceKey);
    if (!existing) return;
    nextXp = Math.max(0, nextXp - existing.xp);
    nextHistory = nextHistory.filter((r) => r.sourceKey !== sourceKey);
    existingByKey.delete(sourceKey);
    historyChanged = true;
    if (nextClaimedKeys[sourceKey] && nextClaimedKeys[sourceKey] !== LEGACY_BASELINE_MARKER) {
      delete nextClaimedKeys[sourceKey];
      claimsChanged = true;
    }
  };

  for (const act of state.activityTargets ?? []) {
    const sourceKey = `act-xp-${act.id}-${dateKey}`;
    const rawClaim = nextClaimedKeys[sourceKey];
    if (rawClaim === LEGACY_BASELINE_MARKER) continue;

    const existingReward = existingByKey.get(sourceKey);
    const hasClaim = Boolean(rawClaim || existingReward);
    const eligible = !act.archived && act.enabled;
    const targetMinutes = getActivityTargetMinutesForDate(act, dateKey);
    const mins = getActivityMinutesForDate(state, act.id, dateKey);
    const met = eligible && mins.totalMinutes >= targetMinutes;

    if (met) {
      if (!hasClaim) {
        addReward(
          sourceKey,
          `Daily target reached: ${act.name}`,
          getActivityProfileXpReward(act)
        );
      } else if (!rawClaim) {
        nextClaimedKeys[sourceKey] = nowIso;
        claimsChanged = true;
      }
    } else if (existingReward) {
      refundReward(sourceKey);
    }
  }

  const champKey = `daily-champ-xp-${dateKey}`;
  const rawChampClaim = nextClaimedKeys[champKey];
  if (rawChampClaim !== LEGACY_BASELINE_MARKER) {
    const existingChamp = existingByKey.get(champKey);
    const hasChampClaim = Boolean(rawChampClaim || existingChamp);
    const dailyStatus = evaluateDailyCompletionStatus(state, dateKey);

    if (dailyStatus.isDailyChampion) {
      if (!hasChampClaim) {
        addReward(
          champKey,
          'Daily Champion bonus (active default targets)',
          DAILY_CHAMPION_XP_BONUS
        );
      } else if (!rawChampClaim) {
        nextClaimedKeys[champKey] = nowIso;
        claimsChanged = true;
      }
    } else if (existingChamp) {
      refundReward(champKey);
    }
  }

  if (!historyChanged && !claimsChanged && nextXp === state.forest.xp) {
    return { state, xpDelta: 0 };
  }

  const permanent = nextHistory.filter((r) => isPermanentProfileRewardKey(r.sourceKey));
  const other = nextHistory
    .filter((r) => !isPermanentProfileRewardKey(r.sourceKey))
    .slice(0, 500);

  return {
    xpDelta: nextXp - state.forest.xp,
    state: {
      ...state,
      forest: {
        ...state.forest,
        xp: nextXp,
        claimedXpKeys: nextClaimedKeys,
        rewardHistory: [...permanent, ...other],
      },
    },
  };
}

/**
 * Reconciles Profile XP for every candidate date on or before today (historical corrections included).
 */
export function reconcileAllActivityProfileXp(
  state: UniverseState,
  todayKey: string = getLocalDateKey()
): { state: UniverseState; xpDelta: number } {
  const candidateDates = collectActivityRewardCandidateDates(state).filter((dk) => dk <= todayKey);
  let current = state;
  let totalDelta = 0;
  for (const dk of candidateDates) {
    const res = reconcileActivityProfileXp(current, dk, todayKey);
    if (res.state !== current) {
      current = res.state;
      totalDelta += res.xpDelta;
    }
  }
  return { state: current, xpDelta: totalDelta };
}
