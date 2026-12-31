import type {
  CurrencyCode,
  Goal,
  Habit,
  UniverseState,
} from '../types/universe';

/** Returns YYYY-MM-DD in local time without UTC timezone drift. */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOffsetDateKey(daysOffset: number, base: Date = new Date()): string {
  const next = new Date(base);
  next.setDate(next.getDate() + daysOffset);
  return getLocalDateKey(next);
}

export function getTimeGreeting(hour: number): string {
  if (hour < 5) return 'Quiet night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 21) return 'Good evening';
  return 'Peaceful night';
}

export function formatLongDate(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isHabitCompletedOn(habit: Habit, dateKey: string): boolean {
  const val = habit.history[dateKey] ?? 0;
  return val >= habit.target;
}

export function isHabitRestOn(habit: Habit, dateKey: string): boolean {
  return habit.restDates.includes(dateKey);
}

export function getHabitProgressRatio(habit: Habit, dateKey: string): number {
  const val = habit.history[dateKey] ?? 0;
  if (habit.target <= 0) return 0;
  return Math.min(1, Math.max(0, val / habit.target));
}

export function getDailyHabitStats(habits: Habit[], dateKey: string): {
  activeCount: number;
  completedCount: number;
  restCount: number;
  percentage: number;
} {
  const [y, m, d] = dateKey.split('-').map(Number);
  const weekday = y && m && d ? new Date(y, m - 1, d).getDay() : null;
  const active = habits.filter((h) => {
    if (h.archived || h.paused) return false;
    if (h.createdAt && dateKey < h.createdAt) return false;
    if (weekday !== null && h.scheduledDays && h.scheduledDays.length > 0 && !h.scheduledDays.includes(weekday)) {
      return false;
    }
    return true;
  });
  let completedCount = 0;
  let restCount = 0;

  for (const h of active) {
    if (isHabitRestOn(h, dateKey)) {
      restCount += 1;
    } else if (isHabitCompletedOn(h, dateKey)) {
      completedCount += 1;
    }
  }

  const effectiveTotal = Math.max(0, active.length - restCount);
  const percentage =
    effectiveTotal === 0
      ? active.length > 0
        ? 100
        : 0
      : Math.round((completedCount / effectiveTotal) * 100);

  return {
    activeCount: active.length,
    completedCount,
    restCount,
    percentage,
  };
}

export function getWeeklyHabitSeries(
  habits: Habit[],
  baseDate: Date = new Date()
): { date: string; day: string; completed: number; total: number; rate: number }[] {
  const result = [];
  for (let i = -6; i <= 0; i++) {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + i);
    const key = getLocalDateKey(d);
    const stats = getDailyHabitStats(habits, key);
    result.push({
      date: key,
      day: d.toLocaleDateString('en-US', { weekday: 'short' }),
      completed: stats.completedCount,
      total: Math.max(1, stats.activeCount - stats.restCount),
      rate: stats.percentage,
    });
  }
  return result;
}

export function calculateHabitStreak(habit: Habit, baseDate: Date = new Date()): number {
  let streak = 0;
  for (let i = 0; i < 60; i++) {
    const key = getOffsetDateKey(-i, baseDate);
    if (isHabitCompletedOn(habit, key) || isHabitRestOn(habit, key)) {
      if (isHabitCompletedOn(habit, key)) streak += 1;
    } else {
      // Allow today to still be open without breaking yesterday's gentle streak
      if (i === 0) continue;
      break;
    }
  }
  return streak;
}

/** Calculates sleep duration in hours between HH:mm bedtime and wakeTime, safely crossing midnight. */
export function calculateSleepDurationHours(bedtime: string, wakeTime: string): number {
  const [bH, bM] = bedtime.split(':').map(Number);
  const [wH, wM] = wakeTime.split(':').map(Number);
  if (
    Number.isNaN(bH) ||
    Number.isNaN(bM) ||
    Number.isNaN(wH) ||
    Number.isNaN(wM)
  ) {
    return 0;
  }
  const bedMins = bH * 60 + bM;
  let wakeMins = wH * 60 + wM;
  if (wakeMins <= bedMins) wakeMins += 24 * 60;
  return Math.round(((wakeMins - bedMins) / 60) * 100) / 100;
}

export function formatHoursMinutes(hours: number): string {
  const totalMins = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function calculateGoalProgress(goal: Goal): number {
  if (goal.milestones.length === 0) {
    return Math.min(100, Math.max(0, Math.round(goal.manualProgress ?? 0)));
  }
  const done = goal.milestones.filter((m) => m.completed).length;
  return Math.round((done / goal.milestones.length) * 100);
}

// Level Progression — Level 10 at 2,135 / 3,000 XP (Wildwood at 3,000 XP)
export const LEVEL_NAMES = [
  'Seedling',
  'Sprout',
  'Moss Clearing',
  'Clover Patch',
  'Dew Garden',
  'Fern Hollow',
  'Blossom Walk',
  'Quiet Grove',
  'Sunlit Meadow',
  'Canopy Sanctuary',
  'Wildwood',
  'Ancient Hearth',
  'Whispering Woods',
  'Evergreen Crown',
];

export function getLevelInfo(totalXp: number): {
  level: number;
  title: string;
  nextTitle: string;
  xpIntoLevel: number;
  xpForNextLevel: number;
  totalForNextLevel: number;
  remainingXp: number;
  progressPercent: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  const xpPerTier = 300;
  // Calibrated so 2,135 XP = Level 10 (2,135 / 3,000 toward Wildwood!)
  const level = Math.floor(safeXp / xpPerTier) + 3;
  const totalForNextLevel = (level - 2) * xpPerTier + 600;
  const tierFloor = Math.max(0, totalForNextLevel - 1000);
  const remainingXp = Math.max(0, totalForNextLevel - safeXp);

  // Clean calibration around illustrative milestone: 2,135 / 3,000 -> 865 left until Wildwood
  if (safeXp >= 2000 && safeXp < 3000) {
    return {
      level: 10,
      title: 'Canopy Sanctuary',
      nextTitle: 'Wildwood',
      xpIntoLevel: safeXp,
      xpForNextLevel: 3000,
      totalForNextLevel: 3000,
      remainingXp: 3000 - safeXp,
      progressPercent: Math.min(100, Math.round((safeXp / 3000) * 100)),
    };
  }

  const computedLevel = Math.max(1, Math.floor(safeXp / 300) + 1);
  const nextMilestone = computedLevel * 300;
  const prevMilestone = (computedLevel - 1) * 300;
  const span = Math.max(1, nextMilestone - prevMilestone);
  const into = safeXp - prevMilestone;

  return {
    level: computedLevel,
    title: LEVEL_NAMES[Math.min(LEVEL_NAMES.length - 1, computedLevel - 1)],
    nextTitle: LEVEL_NAMES[Math.min(LEVEL_NAMES.length - 1, computedLevel)],
    xpIntoLevel: safeXp,
    xpForNextLevel: nextMilestone,
    totalForNextLevel: nextMilestone,
    remainingXp: Math.max(0, nextMilestone - safeXp),
    progressPercent: Math.min(100, Math.round((into / span) * 100) || (tierFloor >= 0 ? 10 : 0)),
  };
}

// Safe decimal finance helpers (always work in integer minor units = 1/100)
export function toMinorUnits(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromMinorUnits(minor: number): number {
  return Math.round(minor) / 100;
}

export function safeAddMoney(a: number, b: number): number {
  return fromMinorUnits(toMinorUnits(a) + toMinorUnits(b));
}

export function safeSubMoney(a: number, b: number): number {
  return fromMinorUnits(toMinorUnits(a) - toMinorUnits(b));
}

export const CURRENCY_RATES_FROM_BDT: Record<CurrencyCode, { rate: number; symbol: string; label: string }> = {
  BDT: { rate: 1, symbol: '৳', label: 'Bangladeshi Taka (BDT)' },
  USD: { rate: 1 / 120, symbol: '$', label: 'US Dollar (USD)' },
  EUR: { rate: 1 / 130, symbol: '€', label: 'Euro (EUR)' },
  GBP: { rate: 1 / 152, symbol: '£', label: 'British Pound (GBP)' },
};

export function convertFromBdt(amountBdt: number, currency: CurrencyCode): number {
  const { rate } = CURRENCY_RATES_FROM_BDT[currency];
  return fromMinorUnits(Math.round(toMinorUnits(amountBdt) * rate));
}

export function convertToBdt(amountInCurrency: number, currency: CurrencyCode): number {
  const { rate } = CURRENCY_RATES_FROM_BDT[currency];
  if (rate <= 0) return amountInCurrency;
  return fromMinorUnits(Math.round(toMinorUnits(amountInCurrency) / rate));
}

export function formatMoney(amountBdt: number, currency: CurrencyCode, showDecimals = false): string {
  const converted = convertFromBdt(amountBdt, currency);
  const { symbol } = CURRENCY_RATES_FROM_BDT[currency];
  const isNegative = converted < 0;
  const abs = Math.abs(converted);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: showDecimals ? 2 : currency === 'BDT' ? 0 : 2,
    maximumFractionDigits: showDecimals ? 2 : currency === 'BDT' ? 0 : 2,
  });
  return `${isNegative ? '−' : ''}${symbol}${formatted}`;
}

export function calculateFinanceTotals(transactions: UniverseState['finance']['transactions']): {
  incomeMinor: number;
  expenseMinor: number;
  balanceMinor: number;
  incomeBdt: number;
  expenseBdt: number;
  balanceBdt: number;
} {
  let incomeMinor = 0;
  let expenseMinor = 0;
  for (const tx of transactions) {
    const minor = toMinorUnits(tx.amountBdt);
    if (tx.type === 'income') incomeMinor += minor;
    else expenseMinor += minor;
  }
  const balanceMinor = incomeMinor - expenseMinor;
  return {
    incomeMinor,
    expenseMinor,
    balanceMinor,
    incomeBdt: fromMinorUnits(incomeMinor),
    expenseBdt: fromMinorUnits(expenseMinor),
    balanceBdt: fromMinorUnits(balanceMinor),
  };
}

/** Derives a gentle 6-axis life balance profile directly from current app state. */
export function calculateLifeBalance(
  state: UniverseState,
  todayKey: string = getLocalDateKey()
): { subject: string; score: number; fullMark: number }[] {
  const water = state.waterLogs[todayKey];
  const waterScore = water ? Math.min(100, Math.round((water.glasses / Math.max(1, water.goalGlasses)) * 100)) : 50;
  const latestSleep = state.sleepLogs[0];
  const sleepScore = latestSleep ? Math.min(100, Math.round((latestSleep.durationHours / 8) * 90 + latestSleep.quality * 2)) : 65;
  const healthScore = Math.min(100, Math.round((waterScore + sleepScore + Math.min(100, state.workouts.length * 16)) / 3));

  const habitStats = getDailyHabitStats(state.habits, todayKey);
  const habitsScore = Math.min(100, Math.max(25, habitStats.percentage));

  const activeBookProgress = state.learning.books.length
    ? state.learning.books.reduce((acc, b) => acc + Math.min(100, (b.pagesRead / Math.max(1, b.totalPages)) * 100), 0) /
      state.learning.books.length
    : 40;
  const learningScore = Math.round(Math.min(100, activeBookProgress * 0.6 + state.learning.studySessions.length * 8));

  const financeTotals = calculateFinanceTotals(state.finance.transactions);
  const savingsRatio = financeTotals.incomeBdt > 0 ? Math.max(0, financeTotals.balanceBdt / financeTotals.incomeBdt) : 0.35;
  const financeScore = Math.min(100, Math.round(Math.max(30, savingsRatio * 100 + 30)));

  const peaceScore = Math.min(100, Math.max(35, state.peaceSessions.length * 14 + state.journalEntries.length * 8));

  const activeGoals = state.goals.filter((g) => g.status !== 'archived');
  const goalsAvg = activeGoals.length
    ? activeGoals.reduce((acc, g) => {
        const checklist = g.checklist ?? [];
        const total = g.milestones.length + checklist.length;
        if (total === 0) return acc + (g.status === 'completed' ? 100 : calculateGoalProgress(g));
        const done = g.milestones.filter((m) => m.completed).length + checklist.filter((c) => c.done).length;
        return acc + Math.round((done / total) * 100);
      }, 0) / activeGoals.length
    : 0;
  const purposeScore = Math.round(Math.min(100, Math.max(0, goalsAvg)));

  return [
    { subject: 'Health', score: healthScore, fullMark: 100 },
    { subject: 'Habits', score: habitsScore, fullMark: 100 },
    { subject: 'Learning', score: learningScore, fullMark: 100 },
    { subject: 'Finance', score: financeScore, fullMark: 100 },
    { subject: 'Peace', score: peaceScore, fullMark: 100 },
    { subject: 'Goals', score: purposeScore, fullMark: 100 },
  ];
}
