import type {
  ActiveTimerState,
  ActivityTarget,
  ActivityTone,
  DiaryPage,
  FocusSession,
  GardenRegionId,
  GardenState,
  GardenTransaction,
  GardenTransactionKind,
  Goal,
  Habit,
  JournalEntry,
  ManualActivityLog,
  NamajDayLog,
  PlacedObject,
  PlantedCrop,
  PrayerName,
  RewardEntry,
  SeasonType,
  TaskItem,
  Transaction,
  UniverseState,
} from '../types/universe';
import { getLocalDateKey } from './calculations';
import { CURRENT_STATE_VERSION, createCleanUniverseState } from './cleanState';
import { GARDEN_CATALOG_MAP, GARDEN_GRID_SIZE, GARDEN_REGION_MAP, LANDMARK_ITEMS, MAX_VISIBLE_TRANSACTIONS, createInitialGardenState } from './gardenCatalog';
import {
  LEGACY_BASELINE_MARKER,
  evaluateAchievements,
  evaluateDailyCompletionStatus,
  getActivityMinutesForDate,
  getActivityTargetMinutesForDate,
  reconcileAchievements,
} from './metrics';

export { CURRENT_STATE_VERSION };

const KNOWN_TOP_LEVEL_KEYS = new Set<string>([
  'version',
  'settings',
  'habits',
  'tasks',
  'events',
  'waterLogs',
  'sleepLogs',
  'workouts',
  'personalRecords',
  'bodyMetrics',
  'journalEntries',
  'diaryPages',
  'journalDraft',
  'goals',
  'visionItems',
  'forest',
  'finance',
  'learning',
  'career',
  'peaceSessions',
  'memories',
  'focusSessions',
  'activeTimer',
  'focusSessionsCompleted',
  'namajLogs',
  'activityTargets',
  'manualActivityLogs',
  'garden',
  'lastUpdated',
  'exportedAt',
]);

const VALID_GARDEN_TX_KINDS: readonly GardenTransactionKind[] = [
  'activity_reward',
  'quest_reward',
  'purchase',
  'refund',
  'expansion',
];
const VALID_SEASONS: readonly SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];

const VALID_PRAYERS: readonly PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const VALID_ACTIVITY_TONES: readonly ActivityTone[] = ['sage', 'blush', 'lavender', 'honey', 'forest'];

export interface ImportValidationResult {
  ok: boolean;
  state?: UniverseState;
  errors: string[];
  warnings: string[];
  stats: {
    habits: number;
    tasks: number;
    focusSessions: number;
    journalEntries: number;
    diaryPages: number;
    goals: number;
    transactions: number;
    namajDays?: number;
    activityTargets?: number;
    manualActivityLogs?: number;
    dedupedRecords: number;
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isDateKey(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

function isValidIsoTimestamp(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const trimmed = v.trim();
  if (!trimmed) return false;
  const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!isoPattern.test(trimmed)) return false;
  if (!isDateKey(trimmed.slice(0, 10))) return false;
  return Number.isFinite(Date.parse(trimmed));
}

function isPositiveIntInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v >= min && v <= max;
}

function safeFinite(v: unknown, fallback = 0): number {
  const num = Number(v);
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeTimestampMap(
  mapRaw: unknown,
  allowLegacyMarker = false
): { map: Record<string, string>; removed: number } {
  const map: Record<string, string> = {};
  let removed = 0;
  if (!isObject(mapRaw)) return { map, removed };
  for (const [k, v] of Object.entries(mapRaw)) {
    if (!k.trim()) {
      removed += 1;
      continue;
    }
    if (allowLegacyMarker && v === LEGACY_BASELINE_MARKER) {
      map[k] = LEGACY_BASELINE_MARKER;
    } else if (isValidIsoTimestamp(v)) {
      map[k] = v.trim();
    } else {
      removed += 1;
    }
  }
  return { map, removed };
}

function dedupeById<T extends { id: string }>(items: T[]): { list: T[]; removed: number } {
  const seen = new Set<string>();
  const list: T[] = [];
  let removed = 0;
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) {
      removed += 1;
      continue;
    }
    if (seen.has(item.id)) {
      removed += 1;
      continue;
    }
    seen.add(item.id);
    list.push(item);
  }
  return { list, removed };
}

function sanitizeFocusSessions(raw: unknown): { sessions: FocusSession[]; removed: number } {
  if (!Array.isArray(raw)) return { sessions: [], removed: 0 };
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const sessions: FocusSession[] = [];
  let removed = 0;

  for (const item of raw) {
    if (!isObject(item)) {
      removed += 1;
      continue;
    }
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    const focusedSeconds = Math.max(0, Math.floor(safeFinite(item.focusedSeconds, 0)));
    if (!id || focusedSeconds < 1 || !isDateKey(item.date)) {
      removed += 1;
      continue;
    }
    const dedupKey = typeof item.dedupKey === 'string' && item.dedupKey.trim() ? item.dedupKey.trim() : undefined;
    if (seenIds.has(id) || (dedupKey && seenKeys.has(dedupKey))) {
      removed += 1;
      continue;
    }
    seenIds.add(id);
    if (dedupKey) seenKeys.add(dedupKey);
    sessions.push({
      id,
      dedupKey,
      date: item.date,
      startedAt: typeof item.startedAt === 'string' ? item.startedAt : new Date().toISOString(),
      endedAt: typeof item.endedAt === 'string' ? item.endedAt : new Date().toISOString(),
      mode: item.mode === 'stopwatch' ? 'stopwatch' : item.mode === 'target' ? 'target' : 'pomodoro',
      category: typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'Deep Work',
      label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : 'Focus session',
      focusedSeconds,
      linkedTaskId: typeof item.linkedTaskId === 'string' && item.linkedTaskId.trim() ? item.linkedTaskId.trim() : undefined,
      activityId: typeof item.activityId === 'string' && item.activityId.trim() ? item.activityId.trim() : undefined,
      notes: typeof item.notes === 'string' ? item.notes : undefined,
    });
  }

  return { sessions, removed };
}

function sanitizeRewards(raw: unknown): { rewards: RewardEntry[]; removed: number } {
  if (!Array.isArray(raw)) return { rewards: [], removed: 0 };
  const seenKeys = new Set<string>();
  const rewards: RewardEntry[] = [];
  let removed = 0;

  for (const item of raw) {
    if (!isObject(item)) {
      removed += 1;
      continue;
    }
    const sourceKey = typeof item.sourceKey === 'string' ? item.sourceKey.trim() : '';
    const xp = Math.max(0, Math.round(safeFinite(item.xp, 0)));
    if (!sourceKey || seenKeys.has(sourceKey)) {
      removed += 1;
      continue;
    }
    seenKeys.add(sourceKey);
    rewards.push({
      id: typeof item.id === 'string' && item.id ? item.id : `rew-${sourceKey}`,
      date: isDateKey(item.date) ? item.date : getLocalDateKey(),
      sourceKey,
      label: typeof item.label === 'string' ? item.label : 'Reward',
      xp,
    });
  }

  return { rewards, removed };
}

function sanitizeTransactions(raw: unknown): { transactions: Transaction[]; removed: number } {
  if (!Array.isArray(raw)) return { transactions: [], removed: 0 };
  const { list, removed: idRemoved } = dedupeById(
    raw.filter((item): item is Transaction => isObject(item) && typeof item.id === 'string')
  );
  let removed = idRemoved;
  const transactions: Transaction[] = [];

  for (const tx of list) {
    const amountBdt = Math.round(safeFinite(tx.amountBdt, NaN) * 100) / 100;
    if (!Number.isFinite(amountBdt) || amountBdt < 0 || !isDateKey(tx.date)) {
      removed += 1;
      continue;
    }
    transactions.push({
      ...tx,
      type: tx.type === 'income' ? 'income' : 'expense',
      title: typeof tx.title === 'string' && tx.title.trim() ? tx.title.trim() : 'Untitled entry',
      category: typeof tx.category === 'string' && tx.category.trim() ? tx.category.trim() : 'General',
      amountBdt,
    });
  }

  return { transactions, removed };
}

function sanitizeDiaryPages(raw: unknown): Record<string, DiaryPage> {
  if (!isObject(raw)) return {};
  const result: Record<string, DiaryPage> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!isDateKey(key) || !isObject(val)) continue;
    const content = typeof val.content === 'string' ? val.content : '';
    if (!content.trim()) continue; // Empty pages must never persist
    result[key] = {
      date: key,
      content,
      updatedAt: typeof val.updatedAt === 'string' ? val.updatedAt : new Date().toISOString(),
    };
  }
  return result;
}

function sanitizeHabits(raw: unknown): { habits: Habit[]; removed: number } {
  if (!Array.isArray(raw)) return { habits: [], removed: 0 };
  const { list, removed } = dedupeById(
    raw.filter((h): h is Habit => isObject(h) && typeof h.id === 'string' && typeof h.name === 'string')
  );
  const habits: Habit[] = list.map((h) => {
    const cleanHistory: Record<string, number> = {};
    if (isObject(h.history)) {
      for (const [dk, v] of Object.entries(h.history)) {
        if (isDateKey(dk)) cleanHistory[dk] = Math.max(0, safeFinite(v, 0));
      }
    }
    const cleanRest = Array.isArray(h.restDates)
      ? Array.from(new Set(h.restDates.filter(isDateKey)))
      : [];
    const scheduledDays = Array.isArray(h.scheduledDays)
      ? Array.from(new Set(h.scheduledDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)))
      : undefined;

    return {
      ...h,
      target: Math.max(1, safeFinite(h.target, 1)),
      xpReward: Math.max(0, Math.min(200, safeFinite(h.xpReward, 20))),
      paused: Boolean(h.paused),
      archived: Boolean(h.archived),
      scheduledDays: scheduledDays && scheduledDays.length > 0 ? scheduledDays : undefined,
      history: cleanHistory,
      restDates: cleanRest,
      createdAt: isDateKey(h.createdAt) ? h.createdAt : getLocalDateKey(),
    };
  });

  return { habits, removed };
}

function sanitizeTasks(raw: unknown): { tasks: TaskItem[]; removed: number } {
  if (!Array.isArray(raw)) return { tasks: [], removed: 0 };
  const { list, removed } = dedupeById(
    raw.filter((t): t is TaskItem => isObject(t) && typeof t.id === 'string' && typeof t.title === 'string')
  );
  const tasks: TaskItem[] = list.map((t) => ({
    ...t,
    date: isDateKey(t.date) ? t.date : getLocalDateKey(),
    durationMinutes: Math.max(5, Math.min(720, Math.round(safeFinite(t.durationMinutes, 30)))),
    actualMinutes:
      t.actualMinutes !== undefined ? Math.max(0, Math.round(safeFinite(t.actualMinutes, 0))) : undefined,
    deadline: isDateKey(t.deadline) ? t.deadline : undefined,
    completed: Boolean(t.completed),
    priority: t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium',
    recurring:
      t.recurring === 'daily' || t.recurring === 'weekly' || t.recurring === 'monthly' ? t.recurring : 'none',
  }));
  return { tasks, removed };
}

function sanitizeGoals(raw: unknown): { goals: Goal[]; removed: number } {
  if (!Array.isArray(raw)) return { goals: [], removed: 0 };
  const { list, removed } = dedupeById(
    raw.filter((g): g is Goal => isObject(g) && typeof g.id === 'string' && typeof g.title === 'string')
  );
  const goals: Goal[] = list.map((g) => ({
    ...g,
    priority: g.priority === 'high' || g.priority === 'low' ? g.priority : 'medium',
    status: g.status === 'completed' || g.status === 'archived' ? g.status : 'active',
    milestones: Array.isArray(g.milestones)
      ? dedupeById(g.milestones.filter((m) => isObject(m) && typeof m.id === 'string')).list
      : [],
    checklist: Array.isArray(g.checklist)
      ? dedupeById(g.checklist.filter((c) => isObject(c) && typeof c.id === 'string')).list
      : [],
    linkedHabitIds: Array.isArray(g.linkedHabitIds) ? Array.from(new Set(g.linkedHabitIds.filter((s) => typeof s === 'string'))) : [],
    linkedTaskIds: Array.isArray(g.linkedTaskIds) ? Array.from(new Set(g.linkedTaskIds.filter((s) => typeof s === 'string'))) : [],
  }));
  return { goals, removed };
}

function sanitizeJournalEntries(raw: unknown): { entries: JournalEntry[]; removed: number } {
  if (!Array.isArray(raw)) return { entries: [], removed: 0 };
  const { list, removed } = dedupeById(
    raw.filter((j): j is JournalEntry => isObject(j) && typeof j.id === 'string')
  );
  const entries: JournalEntry[] = list.map((j) => ({
    ...j,
    date: isDateKey(j.date) ? j.date : getLocalDateKey(),
    energy: ([1, 2, 3, 4, 5].includes(j.energy) ? j.energy : 3) as 1 | 2 | 3 | 4 | 5,
    goodThings: Array.isArray(j.goodThings)
      ? [String(j.goodThings[0] ?? ''), String(j.goodThings[1] ?? ''), String(j.goodThings[2] ?? '')]
      : ['', '', ''],
    tags: Array.isArray(j.tags) ? j.tags.filter((t) => typeof t === 'string') : [],
  }));
  return { entries, removed };
}

export function sanitizeActiveTimer(raw: unknown): ActiveTimerState | null {
  if (!isObject(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const mode =
    raw.mode === 'stopwatch' ? 'stopwatch' : raw.mode === 'target' ? 'target' : 'pomodoro';
  return {
    id: raw.id,
    mode,
    phase: raw.phase === 'break' ? 'break' : 'focus',
    status: raw.status === 'running' || raw.status === 'paused' ? raw.status : 'idle',
    // Target countdowns can span a full day's remaining target (>180m);
    // Pomodoro presets stay capped at 180m as before.
    focusDurationMinutes: Math.max(
      1,
      Math.min(mode === 'target' ? 1440 : 180, safeFinite(raw.focusDurationMinutes, 25))
    ),
    breakDurationMinutes: Math.max(1, Math.min(60, safeFinite(raw.breakDurationMinutes, 5))),
    category: typeof raw.category === 'string' && raw.category.trim() ? raw.category : 'Deep Work',
    label: typeof raw.label === 'string' ? raw.label : '',
    linkedTaskId: typeof raw.linkedTaskId === 'string' && raw.linkedTaskId.trim() ? raw.linkedTaskId.trim() : undefined,
    activityId: typeof raw.activityId === 'string' && raw.activityId.trim() ? raw.activityId.trim() : undefined,
    sessionStartedAtMs: typeof raw.sessionStartedAtMs === 'number' ? raw.sessionStartedAtMs : null,
    segmentStartedAtMs: typeof raw.segmentStartedAtMs === 'number' ? raw.segmentStartedAtMs : null,
    accumulatedFocusMs: Math.max(0, safeFinite(raw.accumulatedFocusMs, 0)),
    accumulatedBreakMs: Math.max(0, safeFinite(raw.accumulatedBreakMs, 0)),
    breakSegmentStartedAtMs: typeof raw.breakSegmentStartedAtMs === 'number' ? raw.breakSegmentStartedAtMs : null,
  };
}

function sanitizeJournalDraft(raw: unknown): UniverseState['journalDraft'] {
  if (!isObject(raw)) return null;
  const goodThings = Array.isArray(raw.goodThings)
    ? ([String(raw.goodThings[0] ?? ''), String(raw.goodThings[1] ?? ''), String(raw.goodThings[2] ?? '')] as [string, string, string])
    : (['', '', ''] as [string, string, string]);
  const validMood = ['rough', 'low', 'okay', 'good', 'great'].includes(String(raw.mood))
    ? (raw.mood as NonNullable<UniverseState['journalDraft']>['mood'])
    : 'good';
  const validEnergy = ([1, 2, 3, 4, 5].includes(Number(raw.energy)) ? Number(raw.energy) : 4) as 1 | 2 | 3 | 4 | 5;
  return {
    date: isDateKey(raw.date) ? raw.date : getLocalDateKey(),
    title: typeof raw.title === 'string' ? raw.title : '',
    mood: validMood,
    energy: validEnergy,
    goodThings,
    areasToImprove: typeof raw.areasToImprove === 'string' ? raw.areasToImprove : '',
    tomorrowPriorities: typeof raw.tomorrowPriorities === 'string' ? raw.tomorrowPriorities : '',
    body: typeof raw.body === 'string' ? raw.body : '',
    tagsInput: typeof raw.tagsInput === 'string' ? raw.tagsInput : '',
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date().toISOString(),
  };
}

function sanitizeAchievements(raw: unknown, fallback: UniverseState['forest']['achievements']): UniverseState['forest']['achievements'] {
  if (!Array.isArray(raw)) return fallback;
  const seen = new Set<string>();
  const out: UniverseState['forest']['achievements'] = [];
  for (const item of raw) {
    if (!isObject(item) || typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({
      id: item.id,
      title: typeof item.title === 'string' ? item.title : item.id,
      description: typeof item.description === 'string' ? item.description : '',
      unlocked: Boolean(item.unlocked),
      unlockedDate: isDateKey(item.unlockedDate) ? item.unlockedDate : undefined,
      xpBonus: Math.max(0, Math.round(safeFinite(item.xpBonus, 50))),
      icon: (typeof item.icon === 'string' ? item.icon : 'sprout') as UniverseState['forest']['achievements'][number]['icon'],
      category: typeof item.category === 'string' ? (item.category as UniverseState['forest']['achievements'][number]['category']) : undefined,
    });
  }
  return out.length > 0 ? out : fallback;
}

function sanitizeNamajLogs(raw: unknown): { logs: Record<string, NamajDayLog>; removed: number } {
  if (!isObject(raw)) return { logs: {}, removed: 0 };
  const logs: Record<string, NamajDayLog> = {};
  let removed = 0;

  for (const [dateKey, val] of Object.entries(raw)) {
    if (!isDateKey(dateKey) || !isObject(val) || !isObject(val.prayers)) {
      removed += 1;
      continue;
    }

    const rawPrayers = val.prayers;
    for (const key of Object.keys(rawPrayers)) {
      if (!(VALID_PRAYERS as readonly string[]).includes(key)) {
        removed += 1;
      } else if (typeof rawPrayers[key] !== 'boolean') {
        removed += 1;
      }
    }

    const prayers: Record<PrayerName, boolean> = {
      fajr: rawPrayers.fajr === true,
      dhuhr: rawPrayers.dhuhr === true,
      asr: rawPrayers.asr === true,
      maghrib: rawPrayers.maghrib === true,
      isha: rawPrayers.isha === true,
    };

    const hasAnyCompleted = VALID_PRAYERS.some((p) => prayers[p]);
    if (!hasAnyCompleted) {
      // Skip completely empty entries so history stays clean and uninflated
      continue;
    }

    logs[dateKey] = {
      date: dateKey,
      prayers,
      updatedAt: isValidIsoTimestamp(val.updatedAt) ? val.updatedAt.trim() : undefined,
    };
  }

  return { logs, removed };
}

function sanitizeActivityTargets(raw: unknown): { targets: ActivityTarget[]; removed: number } {
  if (!Array.isArray(raw)) return { targets: [], removed: 0 };
  const seenIds = new Set<string>();
  const indexed: { target: ActivityTarget; sortOrder: number; originalIndex: number }[] = [];
  let removed = 0;

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isObject(item)) {
      removed += 1;
      continue;
    }
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!id || !name || seenIds.has(id)) {
      removed += 1;
      continue;
    }
    if (!isPositiveIntInRange(item.dailyTargetMinutes, 1, 1440)) {
      removed += 1;
      continue;
    }
    seenIds.add(id);

    const tone =
      typeof item.tone === 'string' && (VALID_ACTIVITY_TONES as readonly string[]).includes(item.tone)
        ? (item.tone as ActivityTone)
        : undefined;

    const sortOrder =
      typeof item.order === 'number' && Number.isFinite(item.order) && Number.isInteger(item.order)
        ? item.order
        : Number.MAX_SAFE_INTEGER;

    const createdAt = isValidIsoTimestamp(item.createdAt)
      ? item.createdAt.trim()
      : new Date().toISOString();

    const historyByDate = new Map<string, number>();
    if (Array.isArray(item.targetHistory)) {
      for (const entry of item.targetHistory) {
        if (
          isObject(entry) &&
          isDateKey(entry.effectiveFrom) &&
          isPositiveIntInRange(entry.dailyTargetMinutes, 1, 1440)
        ) {
          historyByDate.set(entry.effectiveFrom, entry.dailyTargetMinutes);
        } else {
          removed += 1;
        }
      }
    }
    const targetHistory = Array.from(historyByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([effectiveFrom, dailyTargetMinutes]) => ({ effectiveFrom, dailyTargetMinutes }));

    indexed.push({
      sortOrder,
      originalIndex: i,
      target: {
        id,
        name,
        dailyTargetMinutes: item.dailyTargetMinutes,
        enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
        order: 0,
        tone,
        focusCategory:
          typeof item.focusCategory === 'string' && item.focusCategory.trim()
            ? item.focusCategory.trim()
            : undefined,
        supportsManualLog: typeof item.supportsManualLog === 'boolean' ? item.supportsManualLog : undefined,
        createdAt,
        archived: Boolean(item.archived),
        ...(targetHistory.length > 0 ? { targetHistory } : {}),
      },
    });
  }

  indexed.sort((a, b) => a.sortOrder - b.sortOrder || a.originalIndex - b.originalIndex);
  const targets = indexed.map((entry, idx) => ({
    ...entry.target,
    order: idx,
  }));
  return { targets, removed };
}

function sanitizeManualActivityLogs(raw: unknown): { logs: ManualActivityLog[]; removed: number } {
  if (!Array.isArray(raw)) return { logs: [], removed: 0 };
  const seenIds = new Set<string>();
  const logs: ManualActivityLog[] = [];
  let removed = 0;

  for (const item of raw) {
    if (!isObject(item)) {
      removed += 1;
      continue;
    }
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const activityId = typeof item.activityId === 'string' ? item.activityId.trim() : '';

    if (
      !id ||
      !activityId ||
      seenIds.has(id) ||
      !isDateKey(item.date) ||
      !isPositiveIntInRange(item.durationMinutes, 1, 1440)
    ) {
      removed += 1;
      continue;
    }

    seenIds.add(id);
    logs.push({
      id,
      activityId,
      date: item.date,
      durationMinutes: item.durationMinutes,
      createdAt: isValidIsoTimestamp(item.createdAt)
        ? item.createdAt.trim()
        : new Date().toISOString(),
      note: typeof item.note === 'string' && item.note.trim() ? item.note.trim() : undefined,
    });
  }

  return { logs, removed };
}

function sanitizeGardenState(raw: unknown): { garden: GardenState; removed: number } {
  if (!isObject(raw)) return { garden: createInitialGardenState(), removed: 0 };
  let removed = 0;

  const coins = isPositiveIntInRange(raw.coins, 0, 10_000_000) ? raw.coins : 0;
  const xp = isPositiveIntInRange(raw.xp, 0, 100_000_000) ? raw.xp : 0;

  const unlockedRegions: GardenRegionId[] = Array.isArray(raw.unlockedRegions)
    ? Array.from(
        new Set(
          raw.unlockedRegions.filter(
            (r): r is GardenRegionId => typeof r === 'string' && GARDEN_REGION_MAP.has(r as GardenRegionId)
          )
        )
      )
    : ['starter_meadow'];
  if (!unlockedRegions.includes('starter_meadow')) unlockedRegions.unshift('starter_meadow');

  const inventory: Record<string, number> = {};
  if (isObject(raw.inventory)) {
    for (const [itemId, qty] of Object.entries(raw.inventory)) {
      if (GARDEN_CATALOG_MAP.has(itemId) && isPositiveIntInRange(qty, 1, 9999)) {
        inventory[itemId] = qty;
      } else {
        removed += 1;
      }
    }
  }

  const soilPlots: { x: number; y: number }[] = [];
  if (Array.isArray(raw.soilPlots)) {
    const seen = new Set<string>();
    for (const p of raw.soilPlots) {
      if (isObject(p) && isPositiveIntInRange(p.x, 0, GARDEN_GRID_SIZE - 1) && isPositiveIntInRange(p.y, 0, GARDEN_GRID_SIZE - 1)) {
        const key = `${p.x},${p.y}`;
        if (!seen.has(key)) {
          seen.add(key);
          soilPlots.push({ x: p.x, y: p.y });
        }
      } else {
        removed += 1;
      }
    }
  }

  const seenCropIds = new Set<string>();
  const plantedCrops: PlantedCrop[] = [];
  if (Array.isArray(raw.plantedCrops)) {
    for (const c of raw.plantedCrops) {
      if (!isObject(c)) {
        removed += 1;
        continue;
      }
      const id = typeof c.id === 'string' ? c.id.trim() : '';
      const itemId = typeof c.itemId === 'string' ? c.itemId.trim() : '';
      const def = GARDEN_CATALOG_MAP.get(itemId);
      if (
        !id ||
        !def ||
        seenCropIds.has(id) ||
        !isPositiveIntInRange(c.originX, 0, GARDEN_GRID_SIZE - 1) ||
        !isPositiveIntInRange(c.originY, 0, GARDEN_GRID_SIZE - 1) ||
        !isPositiveIntInRange(c.width, 1, 6) ||
        !isPositiveIntInRange(c.height, 1, 6) ||
        c.originX + c.width > GARDEN_GRID_SIZE ||
        c.originY + c.height > GARDEN_GRID_SIZE ||
        !isValidIsoTimestamp(c.plantedAtIso) ||
        !isPositiveIntInRange(c.growthDurationHours, 1, 24 * 365)
      ) {
        removed += 1;
        continue;
      }
      seenCropIds.add(id);
      plantedCrops.push({
        id,
        itemId,
        originX: c.originX,
        originY: c.originY,
        width: c.width,
        height: c.height,
        plantedAtIso: c.plantedAtIso.trim(),
        growthDurationHours: c.growthDurationHours,
        customName: typeof c.customName === 'string' && c.customName.trim() ? c.customName.trim() : undefined,
        collectedAtIso: isValidIsoTimestamp(c.collectedAtIso) ? c.collectedAtIso.trim() : undefined,
      });
    }
  }

  const seenObjIds = new Set<string>();
  const placedObjects: PlacedObject[] = [];
  if (Array.isArray(raw.placedObjects)) {
    for (const o of raw.placedObjects) {
      if (!isObject(o)) {
        removed += 1;
        continue;
      }
      const id = typeof o.id === 'string' ? o.id.trim() : '';
      const itemId = typeof o.itemId === 'string' ? o.itemId.trim() : '';
      const validItem = GARDEN_CATALOG_MAP.has(itemId) || itemId in LANDMARK_ITEMS;
      if (
        !id ||
        !validItem ||
        seenObjIds.has(id) ||
        !isPositiveIntInRange(o.originX, 0, GARDEN_GRID_SIZE - 1) ||
        !isPositiveIntInRange(o.originY, 0, GARDEN_GRID_SIZE - 1) ||
        !isPositiveIntInRange(o.width, 1, 6) ||
        !isPositiveIntInRange(o.height, 1, 6) ||
        o.originX + o.width > GARDEN_GRID_SIZE ||
        o.originY + o.height > GARDEN_GRID_SIZE ||
        !isValidIsoTimestamp(o.placedAtIso)
      ) {
        removed += 1;
        continue;
      }
      seenObjIds.add(id);
      placedObjects.push({
        id,
        itemId,
        originX: o.originX,
        originY: o.originY,
        width: o.width,
        height: o.height,
        placedAtIso: o.placedAtIso.trim(),
        protected: Boolean(o.protected),
      });
    }
  }

  const strictTimestampMap = (mapRaw: unknown): Record<string, string> => {
    const res = sanitizeTimestampMap(mapRaw, false);
    removed += res.removed;
    return res.map;
  };
  const claimTimestampMap = (mapRaw: unknown): Record<string, string> => {
    const res = sanitizeTimestampMap(mapRaw, true);
    removed += res.removed;
    return res.map;
  };

  const seenTxIds = new Set<string>();
  const seenSourceKeys = new Set<string>();
  const transactions: GardenTransaction[] = [];
  if (Array.isArray(raw.transactions)) {
    for (const tx of raw.transactions) {
      if (!isObject(tx)) {
        removed += 1;
        continue;
      }
      const id = typeof tx.id === 'string' ? tx.id.trim() : '';
      const kind =
        typeof tx.kind === 'string' && (VALID_GARDEN_TX_KINDS as readonly string[]).includes(tx.kind)
          ? (tx.kind as GardenTransactionKind)
          : null;
      const sourceKey = typeof tx.sourceKey === 'string' && tx.sourceKey.trim() ? tx.sourceKey.trim() : undefined;
      const amount = typeof tx.amount === 'number' && Number.isInteger(tx.amount) && Math.abs(tx.amount) <= 1_000_000 ? tx.amount : null;
      if (
        !id ||
        !kind ||
        amount === null ||
        seenTxIds.has(id) ||
        (sourceKey && seenSourceKeys.has(sourceKey)) ||
        !isDateKey(tx.dateKey) ||
        !isValidIsoTimestamp(tx.createdAt)
      ) {
        removed += 1;
        continue;
      }
      seenTxIds.add(id);
      if (sourceKey) seenSourceKeys.add(sourceKey);
      transactions.push({
        id,
        dateKey: tx.dateKey,
        createdAt: tx.createdAt.trim(),
        kind,
        sourceKey,
        labelSnapshot: typeof tx.labelSnapshot === 'string' && tx.labelSnapshot.trim() ? tx.labelSnapshot.trim() : kind,
        amount,
      });
    }
  }

  const seasonOverride: 'auto' | SeasonType =
    typeof raw.seasonOverride === 'string' && (VALID_SEASONS as readonly string[]).includes(raw.seasonOverride)
      ? (raw.seasonOverride as SeasonType)
      : 'auto';

  const dailyCoinTotals: Record<string, number> = {};
  if (isObject(raw.dailyCoinTotals)) {
    for (const [dk, val] of Object.entries(raw.dailyCoinTotals)) {
      if (isDateKey(dk) && isPositiveIntInRange(val, 0, 10_000)) {
        dailyCoinTotals[dk] = val;
      } else {
        removed += 1;
      }
    }
  }

  return {
    removed,
    garden: {
      version: 1,
      starterGrantVersion: 1,
      coins,
      xp,
      unlockedRegions,
      inventory,
      soilPlots,
      plantedCrops,
      placedObjects,
      discoveredSpecies: strictTimestampMap(raw.discoveredSpecies),
      claimedRewardKeys: claimTimestampMap(raw.claimedRewardKeys),
      dailyCoinTotals,
      claimedXpKeys: strictTimestampMap(raw.claimedXpKeys),
      claimedQuestKeys: strictTimestampMap(raw.claimedQuestKeys),
      unlockedAchievements: strictTimestampMap(raw.unlockedAchievements),
      transactions: transactions.slice(0, MAX_VISIBLE_TRANSACTIONS),
      seasonOverride,
      ambientEnabled: typeof raw.ambientEnabled === 'boolean' ? raw.ambientEnabled : true,
    },
  };
}

export interface MigrateStateOptions {
  /** Local calendar cutoff for v<6 migrations (defaults to local today) */
  migrationDate?: string;
  /** Timestamp used for regular claim writes during migration */
  nowIso?: string;
}

/**
 * Safely migrates a persisted v1–v5 object into a clean v6 UniverseState,
 * preserving all existing user records without overwriting or fabricating data.
 * v6 inputs are sanitized idempotently without applying legacy reward baselines.
 */
export function migrateAndSanitizeState(
  raw: unknown,
  _legacyFallback?: () => UniverseState,
  options?: MigrateStateOptions
): ImportValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const migrationDate = isDateKey(options?.migrationDate) ? options.migrationDate : getLocalDateKey();
  const migrationNowIso = isValidIsoTimestamp(options?.nowIso) ? options.nowIso.trim() : new Date().toISOString();
  const emptyStats = {
    habits: 0,
    tasks: 0,
    focusSessions: 0,
    journalEntries: 0,
    diaryPages: 0,
    goals: 0,
    transactions: 0,
    namajDays: 0,
    activityTargets: 0,
    manualActivityLogs: 0,
    dedupedRecords: 0,
  };

  if (!isObject(raw)) {
    return {
      ok: false,
      errors: ['Backup file must be a valid JSON object.'],
      warnings,
      stats: emptyStats,
    };
  }

  const version = safeFinite(raw.version, 0);
  if (version !== 1 && version !== 2 && version !== 3 && version !== 4 && version !== 5 && version !== 6) {
    return {
      ok: false,
      errors: [`Unsupported backup schema version (${String(raw.version)}). Expected version 1, 2, 3, 4, 5, or 6.`],
      warnings,
      stats: emptyStats,
    };
  }

  if (version < CURRENT_STATE_VERSION) {
    warnings.push(`Migrated schema from v${version} to v6 — all existing records preserved.`);
  }

  // Never silently drop unknown top-level legacy fields without reporting them
  const unknownKeys = Object.keys(raw).filter((k) => !KNOWN_TOP_LEVEL_KEYS.has(k));
  if (unknownKeys.length > 0) {
    warnings.push(
      `Unknown top-level field${unknownKeys.length === 1 ? '' : 's'} detected (${unknownKeys.join(', ')}) — preserved verbatim in the versioned backup snapshot when present.`
    );
  }

  // Missing fields are always filled from clean defaults — never from a caller's
  // factory, which could silently inject fabricated history or achievements.
  const base = createCleanUniverseState(migrationNowIso);
  const hasExplicitHabits = Array.isArray(raw.habits);
  const hasExplicitTasks = Array.isArray(raw.tasks);
  const hasExplicitGoals = Array.isArray(raw.goals);
  const hasExplicitJournal = Array.isArray(raw.journalEntries);
  const hasExplicitFocus = Array.isArray(raw.focusSessions);
  const hasExplicitFinance = isObject(raw.finance) && Array.isArray(raw.finance.transactions);
  const hasExplicitNamaj = isObject(raw.namajLogs);
  const hasExplicitActivityTargets = Array.isArray(raw.activityTargets);
  const hasExplicitManualActivityLogs = Array.isArray(raw.manualActivityLogs);
  const hasExplicitGardenKey = Object.prototype.hasOwnProperty.call(raw, 'garden');
  const hasExplicitGarden = isObject(raw.garden);

  // FIX 6: Do NOT silently replace a corrupted v4/v5 `garden` field with a fresh 75-Coin Starter Garden
  if (version >= 4 && hasExplicitGardenKey && !hasExplicitGarden) {
    return {
      ok: false,
      errors: [
        'Corrupted v4 Garden state detected (expected a valid object). Existing data was not overwritten.',
      ],
      warnings,
      stats: emptyStats,
    };
  }
  if (version >= 4 && hasExplicitGarden) {
    const g = raw.garden as Record<string, unknown>;
    const hasInvalidCoins = Object.prototype.hasOwnProperty.call(g, 'coins') && !isPositiveIntInRange(g.coins, 0, 10_000_000);
    const hasInvalidXp = Object.prototype.hasOwnProperty.call(g, 'xp') && !isPositiveIntInRange(g.xp, 0, 100_000_000);
    if (hasInvalidCoins || hasInvalidXp) {
      return {
        ok: false,
        errors: [
          'Corrupted v4 Garden state detected (invalid coins or XP). Existing data was not overwritten.',
        ],
        warnings,
        stats: emptyStats,
      };
    }
  }

  const habitRes = hasExplicitHabits ? sanitizeHabits(raw.habits) : { habits: base.habits, removed: 0 };
  const taskRes = hasExplicitTasks ? sanitizeTasks(raw.tasks) : { tasks: base.tasks, removed: 0 };
  const goalRes = hasExplicitGoals ? sanitizeGoals(raw.goals) : { goals: base.goals, removed: 0 };
  const journalRes = hasExplicitJournal
    ? sanitizeJournalEntries(raw.journalEntries)
    : { entries: base.journalEntries, removed: 0 };
  const focusRes = hasExplicitFocus
    ? sanitizeFocusSessions(raw.focusSessions)
    : { sessions: version === 1 ? [] : base.focusSessions, removed: 0 };
  const txRes = hasExplicitFinance
    ? sanitizeTransactions((raw.finance as Record<string, unknown>).transactions)
    : { transactions: base.finance.transactions, removed: 0 };
  const rewardRes = isObject(raw.forest) && Array.isArray(raw.forest.rewardHistory)
    ? sanitizeRewards(raw.forest.rewardHistory)
    : { rewards: base.forest.rewardHistory, removed: 0 };
  const namajRes = hasExplicitNamaj ? sanitizeNamajLogs(raw.namajLogs) : { logs: {}, removed: 0 };
  const activityTargetRes = hasExplicitActivityTargets
    ? sanitizeActivityTargets(raw.activityTargets)
    : { targets: base.activityTargets, removed: 0 };

  // v6 migration: Programming default target 240 -> 120 effective from migrationDate,
  // while every earlier calendar date keeps the legacy 240-minute target via history.
  if (version < 6) {
    activityTargetRes.targets = activityTargetRes.targets.map((act) => {
      if (act.id !== 'act-programming') return act;
      if (act.dailyTargetMinutes !== 240 && act.dailyTargetMinutes !== 120) return act;
      const historyByDate = new Map<string, number>();
      for (const entry of act.targetHistory ?? []) {
        historyByDate.set(entry.effectiveFrom, entry.dailyTargetMinutes);
      }
      const hasEarlierHistory = Array.from(historyByDate.keys()).some((dk) => dk < migrationDate);
      if (!hasEarlierHistory) {
        const createdDate = isValidIsoTimestamp(act.createdAt) ? act.createdAt.slice(0, 10) : '';
        const legacyStart = isDateKey(createdDate) && createdDate < migrationDate ? createdDate : '1970-01-01';
        historyByDate.set(legacyStart, 240);
      }
      historyByDate.set(migrationDate, 120);
      const targetHistory = Array.from(historyByDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([effectiveFrom, dailyTargetMinutes]) => ({ effectiveFrom, dailyTargetMinutes }));
      return { ...act, dailyTargetMinutes: 120, targetHistory };
    });
  }
  const manualActivityRes = hasExplicitManualActivityLogs
    ? sanitizeManualActivityLogs(raw.manualActivityLogs)
    : { logs: [], removed: 0 };
  const gardenRes = hasExplicitGarden
    ? sanitizeGardenState(raw.garden)
    : { garden: base.garden, removed: 0 };

  const dedupedRecords =
    habitRes.removed +
    taskRes.removed +
    goalRes.removed +
    journalRes.removed +
    focusRes.removed +
    txRes.removed +
    rewardRes.removed +
    namajRes.removed +
    activityTargetRes.removed +
    manualActivityRes.removed +
    gardenRes.removed;

  if (dedupedRecords > 0) {
    warnings.push(`Removed ${dedupedRecords} invalid or duplicate record${dedupedRecords === 1 ? '' : 's'} during validation.`);
  }

  const diaryPages = isObject(raw.diaryPages) ? sanitizeDiaryPages(raw.diaryPages) : {};
  const rawSettings = isObject(raw.settings) ? raw.settings : {};
  const rawNotifications = isObject(rawSettings.notifications) ? rawSettings.notifications : {};
  const rawForest = isObject(raw.forest) ? raw.forest : {};
  const rawFinance = isObject(raw.finance) ? raw.finance : {};
  const rawLearning = isObject(raw.learning) ? raw.learning : {};
  const rawCareer = isObject(raw.career) ? raw.career : {};
  const forestClaimRes = sanitizeTimestampMap(rawForest.claimedXpKeys, true);

  let merged: UniverseState = {
    ...base,
    version: CURRENT_STATE_VERSION,
    settings: {
      ...base.settings,
      ...(rawSettings as Partial<UniverseState['settings']>),
      dailyFocusTargetMinutes: Math.max(
        15,
        Math.min(480, safeFinite(rawSettings.dailyFocusTargetMinutes, base.settings.dailyFocusTargetMinutes ?? 90))
      ),
      notifications: {
        ...base.settings.notifications,
        ...(rawNotifications as Partial<UniverseState['settings']['notifications']>),
      },
    },
    habits: habitRes.habits,
    tasks: taskRes.tasks,
    events: Array.isArray(raw.events) ? dedupeById(raw.events as UniverseState['events']).list : base.events,
    waterLogs: isObject(raw.waterLogs) ? (raw.waterLogs as UniverseState['waterLogs']) : base.waterLogs,
    sleepLogs: Array.isArray(raw.sleepLogs) ? (raw.sleepLogs as UniverseState['sleepLogs']) : base.sleepLogs,
    workouts: Array.isArray(raw.workouts) ? (raw.workouts as UniverseState['workouts']) : base.workouts,
    personalRecords: Array.isArray(raw.personalRecords)
      ? (raw.personalRecords as UniverseState['personalRecords'])
      : base.personalRecords,
    bodyMetrics: Array.isArray(raw.bodyMetrics) ? (raw.bodyMetrics as UniverseState['bodyMetrics']) : base.bodyMetrics,
    journalEntries: journalRes.entries,
    diaryPages,
    journalDraft: sanitizeJournalDraft(raw.journalDraft),
    goals: goalRes.goals,
    visionItems: Array.isArray(raw.visionItems) ? (raw.visionItems as UniverseState['visionItems']) : base.visionItems,
    forest: {
      ...base.forest,
      xp: Math.max(0, Math.round(safeFinite(rawForest.xp, base.forest.xp))),
      rewardHistory: rewardRes.rewards,
      claimedXpKeys: forestClaimRes.map,
      achievements: sanitizeAchievements(rawForest.achievements, base.forest.achievements),
      decorations: Array.isArray(rawForest.decorations)
        ? (rawForest.decorations as UniverseState['forest']['decorations'])
        : base.forest.decorations,
      collectedFlowers: Array.isArray(rawForest.collectedFlowers)
        ? (rawForest.collectedFlowers as UniverseState['forest']['collectedFlowers'])
        : base.forest.collectedFlowers,
    },
    finance: {
      ...base.finance,
      transactions: txRes.transactions,
      budgets: Array.isArray(rawFinance.budgets) ? (rawFinance.budgets as UniverseState['finance']['budgets']) : base.finance.budgets,
      savingsGoals: Array.isArray(rawFinance.savingsGoals)
        ? (rawFinance.savingsGoals as UniverseState['finance']['savingsGoals'])
        : base.finance.savingsGoals,
    },
    learning: {
      ...base.learning,
      ...(rawLearning as Partial<UniverseState['learning']>),
    },
    career: {
      ...base.career,
      ...(rawCareer as Partial<UniverseState['career']>),
    },
    peaceSessions: Array.isArray(raw.peaceSessions)
      ? (raw.peaceSessions as UniverseState['peaceSessions'])
      : base.peaceSessions,
    memories: Array.isArray(raw.memories) ? (raw.memories as UniverseState['memories']) : base.memories,
    focusSessions: focusRes.sessions,
    activeTimer: sanitizeActiveTimer(raw.activeTimer),
    focusSessionsCompleted: Math.max(
      focusRes.sessions.length,
      Math.round(safeFinite(raw.focusSessionsCompleted, focusRes.sessions.length))
    ),
    namajLogs: namajRes.logs,
    activityTargets: activityTargetRes.targets,
    manualActivityLogs: manualActivityRes.logs,
    garden: gardenRes.garden,
    lastUpdated: typeof raw.lastUpdated === 'string' ? raw.lastUpdated : new Date().toISOString(),
  };

  if (version < CURRENT_STATE_VERSION) {
    // Harvest already-paid legacy claims so existing ledger/rewards are never re-classified as baseline.
    const forestClaimMap: Record<string, string> = { ...(merged.forest.claimedXpKeys ?? {}) };
    for (const reward of merged.forest.rewardHistory) {
      if (!forestClaimMap[reward.sourceKey]) forestClaimMap[reward.sourceKey] = migrationNowIso;
    }
    const gardenClaimMap: Record<string, string> = { ...merged.garden.claimedRewardKeys };
    for (const tx of merged.garden.transactions) {
      if (tx.kind === 'activity_reward' && tx.sourceKey && !gardenClaimMap[tx.sourceKey]) {
        gardenClaimMap[tx.sourceKey] = tx.createdAt;
      }
    }

    // Suppress retroactive Profile XP / Garden Coins for pre-existing completed activity dates.
    for (const act of merged.activityTargets) {
      const logDates = new Set<string>();
      for (const s of merged.focusSessions) {
        if (s.activityId === act.id && s.date <= migrationDate) logDates.add(s.date);
      }
      for (const ml of merged.manualActivityLogs) {
        if (ml.activityId === act.id && ml.date <= migrationDate) logDates.add(ml.date);
      }
      for (const dk of logDates) {
        const mins = getActivityMinutesForDate(merged, act.id, dk);
        const target = getActivityTargetMinutesForDate(act, dk);
        if (mins.totalMinutes < target) continue;
        const xpKey = `act-xp-${act.id}-${dk}`;
        if (!forestClaimMap[xpKey]) forestClaimMap[xpKey] = LEGACY_BASELINE_MARKER;
        const coinKey = `coin-act-${act.id}-${dk}`;
        if (!gardenClaimMap[coinKey]) gardenClaimMap[coinKey] = LEGACY_BASELINE_MARKER;
      }
    }

    // Suppress retroactive Daily Champion daily rewards for pre-existing qualifying dates.
    const candidateDates = new Set<string>();
    for (const s of merged.focusSessions) if (s.date <= migrationDate) candidateDates.add(s.date);
    for (const ml of merged.manualActivityLogs) if (ml.date <= migrationDate) candidateDates.add(ml.date);
    for (const dk of Object.keys(merged.namajLogs)) if (dk <= migrationDate) candidateDates.add(dk);
    for (const j of merged.journalEntries) if (j.date <= migrationDate) candidateDates.add(j.date);
    for (const dk of Object.keys(merged.diaryPages ?? {})) if (dk <= migrationDate) candidateDates.add(dk);
    for (const t of merged.tasks) if (t.date <= migrationDate) candidateDates.add(t.date);
    for (const dk of candidateDates) {
      const status = evaluateDailyCompletionStatus(merged, dk);
      if (!status.isDailyChampion) continue;
      const xpKey = `daily-champ-xp-${dk}`;
      if (!forestClaimMap[xpKey]) forestClaimMap[xpKey] = LEGACY_BASELINE_MARKER;
      const coinKey = `coin-daily-champ-${dk}`;
      if (!gardenClaimMap[coinKey]) gardenClaimMap[coinKey] = LEGACY_BASELINE_MARKER;
    }

    merged = {
      ...merged,
      forest: { ...merged.forest, claimedXpKeys: forestClaimMap },
      garden: { ...merged.garden, claimedRewardKeys: gardenClaimMap },
    };

    // Historical badges may unlock, but never pay retroactive one-time XP.
    for (const ev of evaluateAchievements(merged, migrationDate)) {
      if (!ev.met) continue;
      const key = `ach-${ev.id}`;
      if (!forestClaimMap[key]) forestClaimMap[key] = LEGACY_BASELINE_MARKER;
    }
    for (const saved of merged.forest.achievements) {
      if (!saved.unlocked) continue;
      const key = `ach-${saved.id}`;
      if (!forestClaimMap[key]) forestClaimMap[key] = LEGACY_BASELINE_MARKER;
    }
    merged = {
      ...merged,
      forest: { ...merged.forest, claimedXpKeys: forestClaimMap },
    };
    const achReconciled = reconcileAchievements(merged, migrationDate);
    merged = achReconciled.state;
  }

  return {
    ok: true,
    state: merged,
    errors,
    warnings,
    stats: {
      habits: merged.habits.length,
      tasks: merged.tasks.length,
      focusSessions: merged.focusSessions.length,
      journalEntries: merged.journalEntries.length,
      diaryPages: Object.keys(merged.diaryPages).length,
      goals: merged.goals.length,
      transactions: merged.finance.transactions.length,
      namajDays: Object.keys(merged.namajLogs).length,
      activityTargets: merged.activityTargets.length,
      manualActivityLogs: merged.manualActivityLogs.length,
      dedupedRecords,
    },
  };
}

export function validateImportJson(
  jsonText: string,
  legacyFallback?: () => UniverseState,
  options?: MigrateStateOptions
): ImportValidationResult {
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    return migrateAndSanitizeState(parsed, legacyFallback, options);
  } catch (err) {
    return {
      ok: false,
      errors: [`Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse file.'}`],
      warnings: [],
      stats: {
        habits: 0,
        tasks: 0,
        focusSessions: 0,
        journalEntries: 0,
        diaryPages: 0,
        goals: 0,
        transactions: 0,
        namajDays: 0,
        activityTargets: 0,
        manualActivityLogs: 0,
        dedupedRecords: 0,
      },
    };
  }
}
