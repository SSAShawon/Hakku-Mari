import type {
  ActiveTimerState,
  ActivityTarget,
  ActivityTone,
  BookItem,
  CalendarEvent,
  CareerProject,
  FocusSession,
  GardenRegionId,
  GardenState,
  Goal,
  Habit,
  JobApplication,
  JournalDraft,
  JournalEntry,
  ManualActivityLog,
  MemoryItem,
  PeaceSession,
  PlantedCrop,
  PlacedObject,
  PrayerName,
  RewardEntry,
  SleepEntry,
  TaskItem,
  Transaction,
  UniverseState,
  UserSettings,
  VisionItem,
  WorkoutEntry,
} from '../types/universe';
import { calculateSleepDurationHours, getLocalDateKey } from './calculations';
import { createCleanUniverseState } from './cleanState';
import {
  GARDEN_CATALOG_MAP,
  GARDEN_REGION_MAP,
} from './gardenCatalog';
import {
  appendGardenTransaction,
  evaluateGardenQuests,
  getGardenLevelInfo,
  getPlantGrowthInfo,
  hasCollision,
  isFootprintUnlocked,
  purchaseGardenItemPure,
  reconcileGardenProgression,
  refundGardenItemPure,
} from './gardenEngine';
import {
  PRAYER_LABELS,
  PRAYER_XP_REWARD,
  getActivityTargetMinutesForDate,
  isPermanentProfileRewardKey,
} from './metrics';
import { reconcileAllRewards, type RewardSyncResult } from './rewardSync';
import { sanitizeActiveTimer } from './schema';
import { buildFocusSessionFromTimer, createIdleTimer } from './timer';

// ---------------------------------------------------------------------------
// Shared Command Context & Outcome Types
// ---------------------------------------------------------------------------

export interface CommandContext {
  requestId: string;
  /** Server-authoritative local calendar date in cloud mode; local date in local mode. */
  todayKey: string;
  nowMs: number;
  nowIso: string;
}

export interface CommandRejection {
  status: number;
  code: string;
  message: string;
}

export interface CommandToast {
  message: string;
  tone?: 'sage' | 'honey' | 'blush' | 'lavender';
}

export interface CommandOutcome<TResult = unknown> {
  state: UniverseState;
  changed: boolean;
  result: TResult;
  toasts: CommandToast[];
  rejected?: CommandRejection;
}

export function createCommandContext(
  requestId: string,
  options?: { todayKey?: string; nowMs?: number }
): CommandContext {
  const nowMs = options?.nowMs ?? Date.now();
  return {
    requestId,
    todayKey: options?.todayKey ?? getLocalDateKey(new Date(nowMs)),
    nowMs,
    nowIso: new Date(nowMs).toISOString(),
  };
}

export function isValidDateKeyString(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/**
 * Detects future-dated reward claims in an imported/synced snapshot.
 * Used by the server to reject future-dated reward data in backups and PUT snapshots.
 */
export function findFutureDatedRewardClaim(state: UniverseState, todayKey: string): string | null {
  const isFuture = (value: unknown): value is string =>
    typeof value === 'string' && isValidDateKeyString(value) && value > todayKey;

  for (const reward of state.forest?.rewardHistory ?? []) {
    if (isFuture(reward.date)) return reward.date;
  }
  for (const habit of state.habits ?? []) {
    for (const [dateKey, value] of Object.entries(habit.history ?? {})) {
      if (isFuture(dateKey) && Number(value) > 0) return dateKey;
    }
  }
  for (const session of state.focusSessions ?? []) {
    if (isFuture(session.date)) return session.date;
  }
  for (const workout of state.workouts ?? []) {
    if (isFuture(workout.date)) return workout.date;
  }
  for (const entry of state.journalEntries ?? []) {
    if (isFuture(entry.date)) return entry.date;
  }
  for (const dateKey of Object.keys(state.namajLogs ?? {})) {
    if (isFuture(dateKey)) return dateKey;
  }
  for (const log of state.manualActivityLogs ?? []) {
    if (isFuture(log.date)) return log.date;
  }
  for (const tx of state.garden?.transactions ?? []) {
    if (isFuture(tx.dateKey)) return tx.dateKey;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rejectFutureRewardDate(dateKey: string, ctx: CommandContext): CommandRejection | null {
  if (dateKey > ctx.todayKey) {
    return {
      status: 422,
      code: 'FUTURE_DATE_REWARD',
      message: `Future-dated reward claims are not allowed (${dateKey} is after server date ${ctx.todayKey}).`,
    };
  }
  return null;
}

function validateRewardDate(raw: unknown, ctx: CommandContext): CommandRejection | null {
  if (!isValidDateKeyString(raw)) {
    return {
      status: 422,
      code: 'INVALID_DATE',
      message: 'A valid calendar date (YYYY-MM-DD) is required.',
    };
  }
  return rejectFutureRewardDate(raw, ctx);
}

// ---------------------------------------------------------------------------
// Canonical Command Payload Map (mirrors docs/phase-c-action-map.md)
// ---------------------------------------------------------------------------

export type HabitSaveInput = Omit<Habit, 'id' | 'history' | 'restDates' | 'createdAt'> & { id?: string };
export type TaskSaveInput = Omit<TaskItem, 'id'> & { id?: string };
export type EventSaveInput = Omit<CalendarEvent, 'id'> & { id?: string };
export type SleepLogInput = Omit<SleepEntry, 'id' | 'durationHours'> & { id?: string };
export type WorkoutAddInput = Omit<WorkoutEntry, 'id'>;
export type JournalSaveInput = Omit<JournalEntry, 'id' | 'createdAt'> & { id?: string };
export type GoalSaveInput = Omit<Goal, 'id'> & { id?: string };
export type VisionSaveInput = Omit<VisionItem, 'id' | 'createdAt'> & { id?: string };
export type TransactionSaveInput = Omit<Transaction, 'id'> & { id?: string };
export type BookAddInput = Omit<BookItem, 'id'>;
export type CareerProjectAddInput = Omit<CareerProject, 'id'>;
export type JobApplicationSaveInput = Omit<JobApplication, 'id'> & { id?: string };
export type MemorySaveInput = Omit<MemoryItem, 'id'> & { id?: string };
export type ActivityTargetSaveInput = {
  id?: string;
  name: string;
  dailyTargetMinutes: number;
  enabled?: boolean;
  tone?: ActivityTone;
  focusCategory?: string;
  supportsManualLog?: boolean;
  archived?: boolean;
};

export interface WorkspaceCommandPayloadMap {
  'settings/update': { patch: Partial<UserSettings> };
  'xp/award-once': { sourceKey: string; label: string; xp: number };
  'workspace/reset-clean': Record<string, never>;

  'habit/set-progress': { habitId: string; value: number; dateKey?: string };
  'habit/toggle-complete': { habitId: string; dateKey?: string };
  'habit/toggle-rest-day': { habitId: string; dateKey?: string };
  'habit/toggle-paused': { habitId: string };
  'habit/archive': { habitId: string };
  'habit/delete': { habitId: string };
  'habit/save': { habit: HabitSaveInput };

  'task/save': { task: TaskSaveInput };
  'task/toggle-complete': { taskId: string };
  'task/delete': { taskId: string };
  'event/save': { event: EventSaveInput };
  'event/delete': { eventId: string };
  'focus/log-quick': Record<string, never>;
  'timer/set': { timer: ActiveTimerState };
  'focus/complete-timer': { notes?: string };
  'timer/discard': Record<string, never>;
  'focus/delete': { id: string };

  'water/pour': { ml?: number };
  'water/remove-last': Record<string, never>;
  'water/settings': { mlPerGlass: number; goalGlasses: number };
  'sleep/log': { entry: SleepLogInput };
  'workout/add': { entry: WorkoutAddInput };
  'workout/delete': { id: string };
  'body-metric/add': { weightKg: number; waistCm?: number; restingHr?: number; notes?: string };

  'journal/save': { entry: JournalSaveInput };
  'journal/delete': { id: string };
  'journal/save-draft': { draft: JournalDraft | null };
  'diary/save': { dateKey: string; content: string };

  'goal/save': { goal: GoalSaveInput };
  'goal/toggle-milestone': { goalId: string; milestoneId: string };
  'goal/toggle-checklist-item': { goalId: string; itemId: string };
  'goal/toggle-completed': { goalId: string };
  'goal/archive': { goalId: string };
  'goal/delete': { id: string };

  'vision/save': { item: VisionSaveInput };
  'vision/toggle-completed': { id: string };
  'vision/delete': { id: string };
  'forest/toggle-decoration': { id: string };

  'finance/save-transaction': { tx: TransactionSaveInput };
  'finance/delete-transaction': { id: string };
  'finance/update-budget': { id: string; monthlyLimitBdt: number };
  'finance/contribute-savings': { id: string; deltaBdt: number };

  'learning/update-book-pages': { id: string; pagesRead: number };
  'learning/add-book': { book: BookAddInput };
  'learning/delete-book': { id: string };
  'learning/advance-lesson': { id: string };
  'learning/add-study-session': { topic: string; durationMinutes: number };

  'career/toggle-goal': { id: string };
  'career/toggle-project-milestone': { projectId: string; milestoneId: string };
  'career/add-project': { project: CareerProjectAddInput };
  'career/save-job-application': { app: JobApplicationSaveInput };
  'career/delete-job-application': { id: string };
  'career/update-interview-notes': { notes: string };

  'peace/log-session': { kind: PeaceSession['kind']; durationMinutes: number; notes?: string };
  'prayer/toggle': { dateKey: string; prayer: PrayerName };

  'activity/save-target': { input: ActivityTargetSaveInput };
  'activity/toggle-enabled': { id: string };
  'activity/archive-target': { id: string };
  'activity/reorder': { orderedIds: string[] };
  'activity/add-manual-log': {
    activityId: string;
    dateKey: string;
    durationMinutes: number;
    note?: string;
  };
  'activity/delete-manual-log': { id: string };

  'memory/save': { memory: MemorySaveInput };
  'memory/delete': { id: string };

  'garden/purchase': { itemId: string; quantity?: number };
  'garden/refund': { itemId: string; quantity?: number };
  'garden/plant': { itemId: string; originX: number; originY: number };
  'garden/collect': { cropId: string };
  'garden/collect-all': Record<string, never>;
  'garden/uproot': { cropId: string };
  'garden/place': { itemId: string; originX: number; originY: number };
  'garden/move': { objectId: string; originX: number; originY: number };
  'garden/pickup': { objectId: string };
  'garden/unlock-region': { regionId: GardenRegionId };
  'garden/claim-quest': { questId: string };
  'garden/update-settings': { patch: Partial<Pick<GardenState, 'seasonOverride' | 'ambientEnabled'>> };
}

export type WorkspaceCommandType = keyof WorkspaceCommandPayloadMap;

export type WorkspaceCommand = {
  [K in WorkspaceCommandType]: { type: K; payload: WorkspaceCommandPayloadMap[K] };
}[WorkspaceCommandType];

export const WORKSPACE_COMMAND_TYPES: readonly WorkspaceCommandType[] = [
  'settings/update',
  'xp/award-once',
  'workspace/reset-clean',
  'habit/set-progress',
  'habit/toggle-complete',
  'habit/toggle-rest-day',
  'habit/toggle-paused',
  'habit/archive',
  'habit/delete',
  'habit/save',
  'task/save',
  'task/toggle-complete',
  'task/delete',
  'event/save',
  'event/delete',
  'focus/log-quick',
  'timer/set',
  'focus/complete-timer',
  'timer/discard',
  'focus/delete',
  'water/pour',
  'water/remove-last',
  'water/settings',
  'sleep/log',
  'workout/add',
  'workout/delete',
  'body-metric/add',
  'journal/save',
  'journal/delete',
  'journal/save-draft',
  'diary/save',
  'goal/save',
  'goal/toggle-milestone',
  'goal/toggle-checklist-item',
  'goal/toggle-completed',
  'goal/archive',
  'goal/delete',
  'vision/save',
  'vision/toggle-completed',
  'vision/delete',
  'forest/toggle-decoration',
  'finance/save-transaction',
  'finance/delete-transaction',
  'finance/update-budget',
  'finance/contribute-savings',
  'learning/update-book-pages',
  'learning/add-book',
  'learning/delete-book',
  'learning/advance-lesson',
  'learning/add-study-session',
  'career/toggle-goal',
  'career/toggle-project-milestone',
  'career/add-project',
  'career/save-job-application',
  'career/delete-job-application',
  'career/update-interview-notes',
  'peace/log-session',
  'prayer/toggle',
  'activity/save-target',
  'activity/toggle-enabled',
  'activity/archive-target',
  'activity/reorder',
  'activity/add-manual-log',
  'activity/delete-manual-log',
  'memory/save',
  'memory/delete',
  'garden/purchase',
  'garden/refund',
  'garden/plant',
  'garden/collect',
  'garden/collect-all',
  'garden/uproot',
  'garden/place',
  'garden/move',
  'garden/pickup',
  'garden/unlock-region',
  'garden/claim-quest',
  'garden/update-settings',
];

// ---------------------------------------------------------------------------
// Shared Pure Helpers
// ---------------------------------------------------------------------------

/** Keeps all permanent reward sourceKeys so duplicate XP can never occur after eviction. */
function trimRewardHistory(rewards: RewardEntry[], limit = 500): RewardEntry[] {
  const permanent = rewards.filter((r) => isPermanentProfileRewardKey(r.sourceKey));
  const other = rewards.filter((r) => !isPermanentProfileRewardKey(r.sourceKey)).slice(0, limit);
  return [...permanent, ...other];
}

function addForestReward(
  state: UniverseState,
  ctx: CommandContext,
  sourceKey: string,
  label: string,
  xp: number,
  date: string,
  rewardId?: string
): UniverseState {
  return {
    ...state,
    forest: {
      ...state.forest,
      xp: state.forest.xp + xp,
      rewardHistory: trimRewardHistory([
        { id: rewardId ?? `rew-${ctx.requestId}`, date, sourceKey, label, xp },
        ...state.forest.rewardHistory,
      ]),
    },
  };
}

function awardOnceInState(
  state: UniverseState,
  ctx: CommandContext,
  sourceKey: string,
  label: string,
  xp: number,
  date: string = ctx.todayKey
): { state: UniverseState; awarded: boolean } {
  if (state.forest.rewardHistory.some((r) => r.sourceKey === sourceKey)) {
    return { state, awarded: false };
  }
  return {
    awarded: true,
    state: addForestReward(state, ctx, sourceKey, label, xp, date),
  };
}

function refundForestReward(
  state: UniverseState,
  sourceKey: string
): { state: UniverseState; refunded: number } {
  const existing = state.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
  if (!existing) return { state, refunded: 0 };
  return {
    refunded: existing.xp,
    state: {
      ...state,
      forest: {
        ...state.forest,
        xp: Math.max(0, state.forest.xp - existing.xp),
        rewardHistory: state.forest.rewardHistory.filter((r) => r.sourceKey !== sourceKey),
      },
    },
  };
}

/**
 * Shared reward-sync toast builder used by command outcomes and reconcile responses.
 * Matches the historical hook's toast copy exactly.
 */
export function buildRewardSyncToasts(
  sync: RewardSyncResult,
  finalState: UniverseState,
  options?: { announceBlockedCap?: boolean; lastBlockedCapKey?: string | null }
): { toasts: CommandToast[]; blockedCapKey: string | null } {
  const toasts: CommandToast[] = [];
  let blockedCapKey: string | null = null;

  if (sync.newlyUnlockedAchievements.length > 0) {
    const first = finalState.forest.achievements.find(
      (a) => a.id === sync.newlyUnlockedAchievements[0]
    );
    if (first) {
      toasts.push({
        message:
          first.xpBonus > 0
            ? `Achievement unlocked: ${first.title} (+${first.xpBonus} XP)`
            : `Badge unlocked: ${first.title}`,
        tone: 'honey',
      });
    }
  }
  if (sync.coinsAwarded > 0) {
    toasts.push({
      message: `Earned +${sync.coinsAwarded} Garden Coins from your rhythm.`,
      tone: 'sage',
    });
  } else if (sync.gardenXpDelta > 0) {
    toasts.push({
      message: `Garden blossomed (+${sync.gardenXpDelta} Garden XP).`,
      tone: 'honey',
    });
  }
  if (options?.announceBlockedCap && sync.blockedByCap.length > 0) {
    const first = sync.blockedByCap[0];
    const key = `${first.dateKey}|${first.activityName}|${first.reward}`;
    blockedCapKey = key;
    if (options.lastBlockedCapKey !== key) {
      toasts.push({
        message: `Daily cap reached (150 Coins) — ${first.activityName} (+${first.reward}) needs more headroom.`,
        tone: 'honey',
      });
    }
  }
  return { toasts, blockedCapKey };
}

// ---------------------------------------------------------------------------
// Internal handler contract
// ---------------------------------------------------------------------------

interface HandlerOutcome<TResult = unknown> {
  state: UniverseState;
  changed: boolean;
  result?: TResult;
  toasts?: CommandToast[];
  postSyncToast?: (sync: RewardSyncResult, finalState: UniverseState) => CommandToast | null;
}

function unchanged<TResult>(state: UniverseState, result: TResult, toasts: CommandToast[] = []): HandlerOutcome<TResult> {
  return { state, changed: false, result, toasts };
}

function reject<TResult = null>(
  original: UniverseState,
  code: string,
  message: string,
  status = 422,
  result: TResult | null = null
): CommandOutcome<TResult | null> {
  return {
    state: original,
    changed: false,
    result,
    toasts: [],
    rejected: { status, code, message },
  };
}

// ---------------------------------------------------------------------------
// Main Pure Reducer
// ---------------------------------------------------------------------------

export function applyWorkspaceCommand(
  original: UniverseState,
  command: WorkspaceCommand,
  ctx: CommandContext
): CommandOutcome {
  let handler: HandlerOutcome;

  switch (command.type) {
    case 'settings/update': {
      const patch = command.payload?.patch;
      if (!isRecord(patch)) {
        return reject(original, 'INVALID_INPUT', 'Settings patch must be an object.', 400);
      }
      const next: UniverseState = {
        ...original,
        settings: {
          ...original.settings,
          ...(patch as Partial<UserSettings>),
          notifications:
            patch.notifications && isRecord(patch.notifications)
              ? { ...original.settings.notifications, ...patch.notifications }
              : original.settings.notifications,
        },
      };
      handler = { state: next, changed: true, result: { ok: true } };
      break;
    }

    case 'xp/award-once': {
      const { sourceKey, label, xp } = command.payload ?? ({} as WorkspaceCommandPayloadMap['xp/award-once']);
      if (typeof sourceKey !== 'string' || !sourceKey.trim() || !Number.isFinite(xp) || xp < 0) {
        return reject(original, 'INVALID_INPUT', 'sourceKey and a non-negative xp value are required.', 400);
      }
      const res = awardOnceInState(original, ctx, sourceKey, typeof label === 'string' ? label : sourceKey, xp);
      handler = {
        state: res.state,
        changed: res.awarded,
        result: { awarded: res.awarded },
      };
      break;
    }

    case 'workspace/reset-clean': {
      const clean = createCleanUniverseState(ctx.nowIso);
      handler = {
        state: clean,
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Workspace reset to a clean sanctuary.', tone: 'sage' }],
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Habits
    // -----------------------------------------------------------------------
    case 'habit/set-progress': {
      const { habitId, value, dateKey } = command.payload;
      const resolvedDate = dateKey ?? ctx.todayKey;
      const dateError = validateRewardDate(resolvedDate, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const habit = original.habits.find((h) => h.id === habitId);
      if (!habit) {
        handler = unchanged(original, { awarded: false, refunded: 0 });
        break;
      }
      const clamped = Math.max(0, Math.round(Number(value) || 0));
      const wasDone = (habit.history[resolvedDate] ?? 0) >= habit.target;
      const isDone = clamped >= habit.target;
      const sourceKey = `habit-${habitId}-${resolvedDate}`;
      const existingReward = original.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      let next = original;
      let toast: CommandToast | null = null;
      let awarded = false;
      let refunded = 0;

      if (!wasDone && isDone && !existingReward) {
        awarded = true;
        next = addForestReward(next, ctx, sourceKey, `${habit.name} bloomed`, habit.xpReward, resolvedDate);
        toast = { message: `${habit.name} bloomed (+${habit.xpReward} XP)`, tone: 'sage' };
      } else if (wasDone && !isDone && existingReward) {
        const refundRes = refundForestReward(next, sourceKey);
        next = refundRes.state;
        refunded = refundRes.refunded;
        toast = {
          message: `${habit.name} undone (-${existingReward.xp} XP reconciled)`,
          tone: 'honey',
        };
      }

      next = {
        ...next,
        habits: next.habits.map((h) =>
          h.id === habitId
            ? {
                ...h,
                restDates: h.restDates.filter((d) => d !== resolvedDate),
                history: { ...h.history, [resolvedDate]: clamped },
              }
            : h
        ),
      };
      handler = {
        state: next,
        changed: true,
        result: { awarded, refunded },
        toasts: toast ? [toast] : [],
      };
      break;
    }

    case 'habit/toggle-complete': {
      const { habitId, dateKey } = command.payload;
      const resolvedDate = dateKey ?? ctx.todayKey;
      const dateError = validateRewardDate(resolvedDate, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const habit = original.habits.find((h) => h.id === habitId);
      if (!habit) {
        handler = unchanged(original, { ok: false });
        break;
      }
      const done = (habit.history[resolvedDate] ?? 0) >= habit.target;
      const value = done ? 0 : habit.target;
      // Delegate to the same canonical progress rules.
      const delegated = applyWorkspaceCommand(
        original,
        { type: 'habit/set-progress', payload: { habitId, value, dateKey: resolvedDate } },
        ctx
      );
      if (delegated.rejected) {
        return reject(original, delegated.rejected.code, delegated.rejected.message, delegated.rejected.status);
      }
      handler = {
        state: delegated.state,
        changed: delegated.changed,
        result: { ok: true, completed: !done },
        toasts: delegated.toasts,
      };
      break;
    }

    case 'habit/toggle-rest-day': {
      const { habitId, dateKey } = command.payload;
      const resolvedDate = dateKey ?? ctx.todayKey;
      if (!isValidDateKeyString(resolvedDate)) {
        return reject(original, 'INVALID_DATE', 'A valid calendar date (YYYY-MM-DD) is required.', 422);
      }
      if (!original.habits.some((h) => h.id === habitId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      const next: UniverseState = {
        ...original,
        habits: original.habits.map((h) => {
          if (h.id !== habitId) return h;
          const isRest = h.restDates.includes(resolvedDate);
          return {
            ...h,
            restDates: isRest
              ? h.restDates.filter((d) => d !== resolvedDate)
              : [...h.restDates, resolvedDate],
          };
        }),
      };
      handler = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Rest day updated gently — no penalty.', tone: 'lavender' }],
      };
      break;
    }

    case 'habit/toggle-paused': {
      const { habitId } = command.payload;
      if (!original.habits.some((h) => h.id === habitId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          habits: original.habits.map((h) => (h.id === habitId ? { ...h, paused: !h.paused } : h)),
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'habit/archive': {
      const { habitId } = command.payload;
      if (!original.habits.some((h) => h.id === habitId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          habits: original.habits.map((h) => (h.id === habitId ? { ...h, archived: !h.archived } : h)),
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Habit archive updated.', tone: 'honey' }],
      };
      break;
    }

    case 'habit/delete': {
      const { habitId } = command.payload;
      if (!original.habits.some((h) => h.id === habitId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          habits: original.habits.filter((h) => h.id !== habitId),
          goals: original.goals.map((g) =>
            g.linkedHabitIds.includes(habitId)
              ? { ...g, linkedHabitIds: g.linkedHabitIds.filter((id) => id !== habitId) }
              : g
          ),
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Habit removed from your garden.', tone: 'blush' }],
      };
      break;
    }

    case 'habit/save': {
      const input = command.payload?.habit;
      if (!isRecord(input) || typeof input.name !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Habit data is required.', 400);
      }
      if (input.id) {
        if (!original.habits.some((h) => h.id === input.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        handler = {
          state: {
            ...original,
            habits: original.habits.map((h) => (h.id === input.id ? { ...h, ...input } : h)),
          },
          changed: true,
          result: { ok: true, id: input.id },
          toasts: [{ message: 'Habit updated.', tone: 'sage' }],
        };
      } else {
        const created: Habit = {
          ...input,
          id: `h-${ctx.requestId}`,
          history: {},
          restDates: [],
          createdAt: ctx.todayKey,
        };
        handler = {
          state: { ...original, habits: [...original.habits, created] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: 'New blossom planted in your garden.', tone: 'sage' }],
        };
      }
      break;
    }

    // -----------------------------------------------------------------------
    // Planner, Calendar & Focus
    // -----------------------------------------------------------------------
    case 'task/save': {
      const task = command.payload?.task;
      if (!isRecord(task) || typeof task.title !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Task data is required.', 400);
      }
      if (task.id) {
        if (!original.tasks.some((t) => t.id === task.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        handler = {
          state: {
            ...original,
            tasks: original.tasks.map((t) => (t.id === task.id ? { ...t, ...task } : t)),
          },
          changed: true,
          result: { ok: true, id: task.id },
          toasts: [{ message: 'Task updated.', tone: 'sage' }],
        };
      } else {
        const created: TaskItem = { ...task, id: `t-${ctx.requestId}` };
        handler = {
          state: { ...original, tasks: [created, ...original.tasks] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: 'Task added to your planner.', tone: 'sage' }],
        };
      }
      break;
    }

    case 'task/toggle-complete': {
      const { taskId } = command.payload;
      const target = original.tasks.find((t) => t.id === taskId);
      if (!target) {
        handler = unchanged(original, { ok: false });
        break;
      }
      const nextDone = !target.completed;
      const sourceKey = `task-${taskId}`;
      let next = original;
      let toast: CommandToast | null = null;
      if (nextDone) {
        const award = awardOnceInState(next, ctx, sourceKey, `Task completed: ${target.title}`, 15, ctx.todayKey);
        next = award.state;
        if (award.awarded) toast = { message: 'Task completed (+15 XP)', tone: 'sage' };
      } else {
        const existing = next.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
        const refundRes = refundForestReward(next, sourceKey);
        next = refundRes.state;
        if (existing) {
          toast = { message: `Task reopened (-${existing.xp} XP reconciled)`, tone: 'honey' };
        }
      }
      next = {
        ...next,
        tasks: next.tasks.map((t) => (t.id === taskId ? { ...t, completed: nextDone } : t)),
      };
      handler = {
        state: next,
        changed: true,
        result: { ok: true, completed: nextDone },
        toasts: toast ? [toast] : [],
      };
      break;
    }

    case 'task/delete': {
      const { taskId } = command.payload;
      if (!original.tasks.some((t) => t.id === taskId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          tasks: original.tasks.filter((t) => t.id !== taskId),
          goals: original.goals.map((g) =>
            g.linkedTaskIds.includes(taskId)
              ? { ...g, linkedTaskIds: g.linkedTaskIds.filter((id) => id !== taskId) }
              : g
          ),
          activeTimer:
            original.activeTimer?.linkedTaskId === taskId
              ? { ...original.activeTimer, linkedTaskId: undefined }
              : original.activeTimer,
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Task removed.', tone: 'blush' }],
      };
      break;
    }

    case 'event/save': {
      const event = command.payload?.event;
      if (!isRecord(event) || typeof event.title !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Event data is required.', 400);
      }
      if (event.id) {
        if (!original.events.some((e) => e.id === event.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        handler = {
          state: {
            ...original,
            events: original.events.map((e) => (e.id === event.id ? { ...e, ...event } : e)),
          },
          changed: true,
          result: { ok: true, id: event.id },
          toasts: [{ message: 'Event updated.', tone: 'sage' }],
        };
      } else {
        const created: CalendarEvent = { ...event, id: `e-${ctx.requestId}` };
        handler = {
          state: { ...original, events: [...original.events, created] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: 'Event added to your calendar.', tone: 'sage' }],
        };
      }
      break;
    }

    case 'event/delete': {
      const { eventId } = command.payload;
      if (!original.events.some((e) => e.id === eventId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: { ...original, events: original.events.filter((e) => e.id !== eventId) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Event removed.', tone: 'blush' }],
      };
      break;
    }

    case 'focus/log-quick': {
      const session: FocusSession = {
        id: `fs-${ctx.requestId}`,
        dedupKey: `quick-${ctx.nowMs}`,
        date: ctx.todayKey,
        startedAt: new Date(ctx.nowMs - 25 * 60_000).toISOString(),
        endedAt: ctx.nowIso,
        mode: 'pomodoro',
        category: 'Deep Work',
        label: 'Focus block',
        focusedSeconds: 25 * 60,
      };
      let next: UniverseState = {
        ...original,
        focusSessions: [session, ...original.focusSessions],
        focusSessionsCompleted: original.focusSessionsCompleted + 1,
      };
      next = addForestReward(next, ctx, `focus-${session.id}`, 'Focus block completed', 25, ctx.todayKey);
      handler = {
        state: next,
        changed: true,
        result: { session },
        toasts: [{ message: 'Focus session complete (+25 XP)', tone: 'honey' }],
      };
      break;
    }

    case 'timer/set': {
      const sanitized = sanitizeActiveTimer(command.payload?.timer);
      if (!sanitized) {
        return reject(original, 'INVALID_INPUT', 'Timer state is invalid.', 400);
      }
      handler = {
        state: { ...original, activeTimer: sanitized },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'focus/complete-timer': {
      const prevTimer = original.activeTimer;
      if (!prevTimer) {
        handler = {
          state: original,
          changed: false,
          result: { session: null },
          toasts: [{ message: 'Focus at least 5 seconds before saving a session.', tone: 'honey' }],
        };
        break;
      }
      const built = buildFocusSessionFromTimer(prevTimer, ctx.nowMs, command.payload?.notes);
      if (!built) {
        handler = {
          state: original,
          changed: false,
          result: { session: null },
          toasts: [{ message: 'Focus at least 5 seconds before saving a session.', tone: 'honey' }],
        };
        break;
      }
      const session: FocusSession = {
        ...built,
        id: `fs-${ctx.requestId}`,
        date: ctx.todayKey,
      };
      const isDup = original.focusSessions.some(
        (s) => s.id === session.id || (session.dedupKey && s.dedupKey === session.dedupKey)
      );
      if (isDup) {
        handler = {
          state: { ...original, activeTimer: null },
          changed: true,
          result: { session: null },
          toasts: [{ message: 'This focus session was already saved.', tone: 'honey' }],
        };
        break;
      }
      const xpAward = Math.min(60, Math.max(10, Math.round(session.focusedSeconds / 60)));
      const addedMinutes = Math.max(1, Math.round(session.focusedSeconds / 60));
      const nextTasks = session.linkedTaskId
        ? original.tasks.map((t) =>
            t.id === session.linkedTaskId
              ? { ...t, actualMinutes: (t.actualMinutes ?? 0) + addedMinutes }
              : t
          )
        : original.tasks;
      // In Target mode, re-arm a fresh idle Target timer for the same
      // activity instead of clearing the timer (Pomodoro/Stopwatch keep the
      // historical activeTimer: null behaviour).
      const nextTimer =
        prevTimer.mode === 'target'
          ? createIdleTimer({
              id: `tm-${ctx.requestId}`,
              mode: 'target',
              focusDurationMinutes: prevTimer.focusDurationMinutes,
              breakDurationMinutes: prevTimer.breakDurationMinutes,
              category: prevTimer.category,
              activityId: prevTimer.activityId,
              linkedTaskId: prevTimer.linkedTaskId,
            })
          : null;
      let next: UniverseState = {
        ...original,
        tasks: nextTasks,
        focusSessions: [session, ...original.focusSessions],
        focusSessionsCompleted: original.focusSessionsCompleted + 1,
        activeTimer: nextTimer,
      };
      next = addForestReward(
        next,
        ctx,
        `focus-${session.id}`,
        `Focus: ${session.label}`,
        xpAward,
        session.date
      );
      const mins = Math.max(1, Math.round(session.focusedSeconds / 60));
      handler = {
        state: next,
        changed: true,
        result: { session },
        toasts: [
          {
            message:
              prevTimer.mode === 'target'
                ? `Target complete! Focus session saved (${mins} min, +${xpAward} XP).`
                : `Focus session saved (${mins} min).`,
            tone: 'sage',
          },
        ],
      };
      break;
    }

    case 'timer/discard': {
      const nextTimer = createIdleTimer({
        id: `tm-${ctx.requestId}`,
        mode: original.activeTimer?.mode ?? 'pomodoro',
        focusDurationMinutes: original.activeTimer?.focusDurationMinutes ?? 25,
        breakDurationMinutes: original.activeTimer?.breakDurationMinutes ?? 5,
        category: original.activeTimer?.category ?? 'Deep Work',
      });
      handler = {
        state: { ...original, activeTimer: nextTimer },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Timer reset — no session saved.', tone: 'honey' }],
      };
      break;
    }

    case 'focus/delete': {
      const { id } = command.payload;
      const target = original.focusSessions.find((s) => s.id === id);
      if (!target) {
        handler = unchanged(original, { ok: false });
        break;
      }
      const nextSessions = original.focusSessions.filter((s) => s.id !== id);
      const sourceKey = `focus-${id}`;
      const existingReward = original.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      const minutesToSubtract = Math.max(1, Math.round(target.focusedSeconds / 60));
      const nextTasks = target.linkedTaskId
        ? original.tasks.map((t) =>
            t.id === target.linkedTaskId
              ? { ...t, actualMinutes: Math.max(0, (t.actualMinutes ?? 0) - minutesToSubtract) }
              : t
          )
        : original.tasks;
      let next: UniverseState = {
        ...original,
        tasks: nextTasks,
        focusSessions: nextSessions,
        focusSessionsCompleted: nextSessions.length,
      };
      if (existingReward) {
        next = refundForestReward(next, sourceKey).state;
      }
      handler = {
        state: next,
        changed: true,
        result: { ok: true, refundedXp: existingReward?.xp ?? 0 },
        postSyncToast: (sync) => {
          const netDelta = (existingReward ? -existingReward.xp : 0) + sync.profileXpDelta;
          return {
            message:
              netDelta < 0
                ? `Focus session removed (${netDelta} XP reconciled).`
                : 'Focus session removed.',
            tone: 'blush',
          };
        },
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Health
    // -----------------------------------------------------------------------
    case 'water/pour': {
      const todayKey = ctx.todayKey;
      const existing = original.waterLogs[todayKey] ?? {
        date: todayKey,
        glasses: 0,
        mlPerGlass: 250,
        goalGlasses: 8,
        entries: [],
      };
      const time = new Date(ctx.nowMs).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const requestedMl = command.payload?.ml;
      const pourMl =
        typeof requestedMl === 'number' && Number.isFinite(requestedMl) && requestedMl > 0
          ? requestedMl
          : existing.mlPerGlass;
      const nextGlasses = existing.glasses + 1;
      const updatedLog = {
        ...existing,
        glasses: nextGlasses,
        entries: [...existing.entries, { id: `w-${ctx.requestId}`, time, ml: pourMl }],
      };
      const nextHabits = original.habits.map((h) =>
        h.id === 'h-water' ? { ...h, history: { ...h.history, [todayKey]: nextGlasses } } : h
      );
      let next: UniverseState = {
        ...original,
        habits: nextHabits,
        waterLogs: { ...original.waterLogs, [todayKey]: updatedLog },
      };
      const sourceKey = `water-goal-${todayKey}`;
      if (
        nextGlasses >= existing.goalGlasses &&
        !next.forest.rewardHistory.some((r) => r.sourceKey === sourceKey)
      ) {
        next = addForestReward(next, ctx, sourceKey, 'Daily hydration goal reached', 25, todayKey);
      }
      handler = {
        state: next,
        changed: true,
        result: { ok: true, glasses: nextGlasses },
        toasts: [{ message: 'Fresh glass poured.', tone: 'sage' }],
      };
      break;
    }

    case 'water/remove-last': {
      const todayKey = ctx.todayKey;
      const existing = original.waterLogs[todayKey];
      if (!existing || existing.glasses <= 0) {
        handler = unchanged(original, { ok: false });
        break;
      }
      const nextGlasses = existing.glasses - 1;
      const sourceKey = `water-goal-${todayKey}`;
      let next: UniverseState = {
        ...original,
        habits: original.habits.map((h) =>
          h.id === 'h-water' ? { ...h, history: { ...h.history, [todayKey]: nextGlasses } } : h
        ),
        waterLogs: {
          ...original.waterLogs,
          [todayKey]: {
            ...existing,
            glasses: nextGlasses,
            entries: existing.entries.slice(0, -1),
          },
        },
      };
      if (nextGlasses < existing.goalGlasses) {
        next = refundForestReward(next, sourceKey).state;
      }
      handler = { state: next, changed: true, result: { ok: true, glasses: nextGlasses } };
      break;
    }

    case 'water/settings': {
      const todayKey = ctx.todayKey;
      const existing = original.waterLogs[todayKey] ?? {
        date: todayKey,
        glasses: 0,
        mlPerGlass: 250,
        goalGlasses: 8,
        entries: [],
      };
      const { mlPerGlass, goalGlasses } = command.payload;
      const next: UniverseState = {
        ...original,
        waterLogs: {
          ...original.waterLogs,
          [todayKey]: {
            ...existing,
            mlPerGlass: Math.max(100, Math.min(1000, Number(mlPerGlass) || 250)),
            goalGlasses: Math.max(1, Math.min(20, Number(goalGlasses) || 8)),
          },
        },
      };
      handler = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Hydration target saved.', tone: 'sage' }],
      };
      break;
    }

    case 'sleep/log': {
      const entry = command.payload?.entry;
      if (!isRecord(entry)) {
        return reject(original, 'INVALID_INPUT', 'Sleep entry is required.', 400);
      }
      const durationHours = calculateSleepDurationHours(entry.bedtime, entry.wakeTime);
      const existsIndex = original.sleepLogs.findIndex(
        (s) => s.date === entry.date || (entry.id && s.id === entry.id)
      );
      const nextEntry: SleepEntry = {
        ...entry,
        id: existsIndex >= 0 ? original.sleepLogs[existsIndex].id : `sl-${ctx.requestId}`,
        durationHours,
      };
      const nextLogs =
        existsIndex >= 0
          ? original.sleepLogs.map((s, idx) => (idx === existsIndex ? nextEntry : s))
          : [nextEntry, ...original.sleepLogs].sort((a, b) => b.date.localeCompare(a.date));
      handler = {
        state: { ...original, sleepLogs: nextLogs },
        changed: true,
        result: { ok: true, id: nextEntry.id },
        toasts: [{ message: 'Sleep log saved.', tone: 'sage' }],
      };
      break;
    }

    case 'workout/add': {
      const entry = command.payload?.entry;
      if (!isRecord(entry)) {
        return reject(original, 'INVALID_INPUT', 'Workout entry is required.', 400);
      }
      const dateError = validateRewardDate(entry.date, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const created: WorkoutEntry = { ...entry, id: `wo-${ctx.requestId}` };
      let next: UniverseState = {
        ...original,
        workouts: [created, ...original.workouts],
      };
      // Apply record + one-time XP atomically (fixes stale-state race in legacy hook).
      next = awardOnceInState(
        next,
        ctx,
        `workout-${entry.date}-${entry.type}`,
        `${entry.type} logged`,
        20,
        ctx.todayKey
      ).state;
      handler = {
        state: next,
        changed: true,
        result: { ok: true, id: created.id },
        toasts: [{ message: 'Workout added to your log.', tone: 'sage' }],
      };
      break;
    }

    case 'workout/delete': {
      const { id } = command.payload;
      if (!original.workouts.some((w) => w.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: { ...original, workouts: original.workouts.filter((w) => w.id !== id) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Workout removed.', tone: 'blush' }],
      };
      break;
    }

    case 'body-metric/add': {
      const { weightKg, waistCm, restingHr, notes } = command.payload;
      if (!Number.isFinite(weightKg)) {
        return reject(original, 'INVALID_INPUT', 'A numeric weight is required.', 400);
      }
      const next: UniverseState = {
        ...original,
        bodyMetrics: [
          ...original.bodyMetrics,
          {
            id: `bm-${ctx.requestId}`,
            date: ctx.todayKey,
            weightKg,
            waistCm,
            restingHr,
            notes,
          },
        ].sort((a, b) => a.date.localeCompare(b.date)),
      };
      handler = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Body measurement recorded.', tone: 'sage' }],
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Journal & Diary
    // -----------------------------------------------------------------------
    case 'journal/save': {
      const entry = command.payload?.entry;
      if (!isRecord(entry)) {
        return reject(original, 'INVALID_INPUT', 'Journal entry is required.', 400);
      }
      if (entry.id) {
        if (!original.journalEntries.some((j) => j.id === entry.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        if (
          entry.date &&
          original.journalEntries.some((j) => j.id !== entry.id && j.date === entry.date)
        ) {
          return reject(
            original,
            'INVALID_INPUT',
            'A note already exists for this day — only one note per day.',
            400
          );
        }
        handler = {
          state: {
            ...original,
            journalEntries: original.journalEntries.map((j) =>
              j.id === entry.id ? { ...j, ...entry } : j
            ),
          },
          changed: true,
          result: { ok: true, id: entry.id, awarded: false },
          toasts: [{ message: 'Entry updated.', tone: 'sage' }],
        };
        break;
      }
      const dateError = validateRewardDate(entry.date, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const sameDay = original.journalEntries.find((j) => j.date === entry.date);
      if (sameDay) {
        handler = {
          state: {
            ...original,
            journalEntries: original.journalEntries.map((j) =>
              j.id === sameDay.id
                ? { ...j, ...entry, id: sameDay.id, createdAt: sameDay.createdAt }
                : j
            ),
          },
          changed: true,
          result: { ok: true, id: sameDay.id, awarded: false },
          toasts: [{ message: 'Entry updated.', tone: 'sage' }],
        };
        break;
      }
      const created: JournalEntry = {
        ...entry,
        id: `j-${ctx.requestId}`,
        createdAt: ctx.nowIso,
      };
      const sourceKey = `journal-date-${entry.date}`;
      let next: UniverseState = {
        ...original,
        journalEntries: [created, ...original.journalEntries],
        journalDraft: null,
      };
      const award = awardOnceInState(
        next,
        ctx,
        sourceKey,
        'Private reflection written',
        20,
        ctx.todayKey
      );
      next = award.state;
      handler = {
        state: next,
        changed: true,
        result: { ok: true, id: created.id, awarded: award.awarded },
        toasts: [
          { message: award.awarded ? 'Reflection saved (+20 XP)' : 'Reflection saved.', tone: 'sage' },
        ],
      };
      break;
    }

    case 'journal/delete': {
      const { id } = command.payload;
      if (!original.journalEntries.some((j) => j.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          journalEntries: original.journalEntries.filter((j) => j.id !== id),
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Journal entry deleted.', tone: 'blush' }],
      };
      break;
    }

    case 'journal/save-draft': {
      const draft = command.payload?.draft;
      if (draft !== null && !isRecord(draft)) {
        return reject(original, 'INVALID_INPUT', 'Journal draft must be an object or null.', 400);
      }
      handler = {
        state: { ...original, journalDraft: draft as JournalDraft | null },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'diary/save': {
      const { dateKey, content } = command.payload;
      if (!isValidDateKeyString(dateKey)) {
        return reject(original, 'INVALID_DATE', 'A valid calendar date (YYYY-MM-DD) is required.', 422);
      }
      if (typeof content !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Diary content must be text.', 400);
      }
      const trimmed = content.trim();
      const nextPages = { ...(original.diaryPages ?? {}) };
      if (!trimmed) {
        if (!nextPages[dateKey]) {
          handler = unchanged(original, { ok: true });
          break;
        }
        delete nextPages[dateKey];
        handler = {
          state: { ...original, diaryPages: nextPages },
          changed: true,
          result: { ok: true },
        };
        break;
      }
      nextPages[dateKey] = { date: dateKey, content, updatedAt: ctx.nowIso };
      handler = {
        state: { ...original, diaryPages: nextPages },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Goals, Vision, Forest
    // -----------------------------------------------------------------------
    case 'goal/save': {
      const goal = command.payload?.goal;
      if (!isRecord(goal) || typeof goal.title !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Goal data is required.', 400);
      }
      if (goal.id) {
        if (!original.goals.some((g) => g.id === goal.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        handler = {
          state: {
            ...original,
            goals: original.goals.map((g) => (g.id === goal.id ? { ...g, ...goal } : g)),
          },
          changed: true,
          result: { ok: true, id: goal.id },
          toasts: [{ message: 'Goal updated.', tone: 'sage' }],
        };
      } else {
        const created: Goal = {
          ...goal,
          status: goal.status ?? 'active',
          priority: goal.priority ?? 'medium',
          checklist: goal.checklist ?? [],
          id: `g-${ctx.requestId}`,
        };
        handler = {
          state: { ...original, goals: [created, ...original.goals] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: 'Goal added to your horizon.', tone: 'sage' }],
        };
      }
      break;
    }

    case 'goal/toggle-milestone': {
      const { goalId, milestoneId } = command.payload;
      const goal = original.goals.find((g) => g.id === goalId);
      if (!goal || !goal.milestones.some((m) => m.id === milestoneId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      let next = original;
      let awarded = false;
      let refunded = 0;
      let milestoneTitle = '';
      const nextGoals = original.goals.map((g) => {
        if (g.id !== goalId) return g;
        return {
          ...g,
          milestones: g.milestones.map((m) => {
            if (m.id !== milestoneId) return m;
            milestoneTitle = m.title;
            const done = !m.completed;
            const sourceKey = `milestone-${goalId}-${milestoneId}`;
            const existingReward = next.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
            if (done && !existingReward) {
              awarded = true;
              next = addForestReward(
                next,
                ctx,
                sourceKey,
                `Milestone: ${m.title}`,
                40,
                ctx.todayKey
              );
            } else if (!done && existingReward) {
              const refundRes = refundForestReward(next, sourceKey);
              refunded += refundRes.refunded;
              next = refundRes.state;
            }
            return { ...m, completed: done };
          }),
        };
      });
      next = { ...next, goals: nextGoals };
      const toasts: CommandToast[] = [];
      if (awarded) toasts.push({ message: 'Milestone reached (+40 XP)', tone: 'honey' });
      else if (refunded > 0) {
        toasts.push({ message: `Milestone undone (-${refunded} XP reconciled)`, tone: 'honey' });
      }
      handler = {
        state: next,
        changed: true,
        result: { ok: true, awarded, refunded, title: milestoneTitle },
        toasts,
      };
      break;
    }

    case 'goal/toggle-checklist-item': {
      const { goalId, itemId } = command.payload;
      const goal = original.goals.find((g) => g.id === goalId);
      if (!goal || !(goal.checklist ?? []).some((c) => c.id === itemId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          goals: original.goals.map((g) =>
            g.id === goalId
              ? {
                  ...g,
                  checklist: (g.checklist ?? []).map((c) =>
                    c.id === itemId ? { ...c, done: !c.done } : c
                  ),
                }
              : g
          ),
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'goal/toggle-completed': {
      const { goalId } = command.payload;
      if (!original.goals.some((g) => g.id === goalId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          goals: original.goals.map((g) => {
            if (g.id !== goalId) return g;
            const nextStatus = g.status === 'completed' ? 'active' : 'completed';
            return { ...g, status: nextStatus };
          }),
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Goal status updated.', tone: 'sage' }],
      };
      break;
    }

    case 'goal/archive': {
      const { goalId } = command.payload;
      if (!original.goals.some((g) => g.id === goalId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          goals: original.goals.map((g) => {
            if (g.id !== goalId) return g;
            return { ...g, status: g.status === 'archived' ? 'active' : 'archived' };
          }),
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Goal archive updated.', tone: 'honey' }],
      };
      break;
    }

    case 'goal/delete': {
      const { id } = command.payload;
      if (!original.goals.some((g) => g.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: { ...original, goals: original.goals.filter((g) => g.id !== id) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Goal removed.', tone: 'blush' }],
      };
      break;
    }

    case 'vision/save': {
      const item = command.payload?.item;
      if (!isRecord(item) || typeof item.title !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Vision card data is required.', 400);
      }
      if (item.id) {
        if (!original.visionItems.some((v) => v.id === item.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        handler = {
          state: {
            ...original,
            visionItems: original.visionItems.map((v) =>
              v.id === item.id ? { ...v, ...item } : v
            ),
          },
          changed: true,
          result: { ok: true, id: item.id },
          toasts: [{ message: 'Vision card updated.', tone: 'sage' }],
        };
      } else {
        const created: VisionItem = {
          ...item,
          id: `v-${ctx.requestId}`,
          createdAt: ctx.todayKey,
        };
        handler = {
          state: { ...original, visionItems: [created, ...original.visionItems] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: 'Added to your vision board.', tone: 'sage' }],
        };
      }
      break;
    }

    case 'vision/toggle-completed': {
      const { id } = command.payload;
      if (!original.visionItems.some((v) => v.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          visionItems: original.visionItems.map((v) =>
            v.id === id ? { ...v, completed: !v.completed } : v
          ),
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'vision/delete': {
      const { id } = command.payload;
      if (!original.visionItems.some((v) => v.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: { ...original, visionItems: original.visionItems.filter((v) => v.id !== id) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Vision item removed.', tone: 'blush' }],
      };
      break;
    }

    case 'forest/toggle-decoration': {
      const { id } = command.payload;
      if (!original.forest.decorations.some((d) => d.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          forest: {
            ...original.forest,
            decorations: original.forest.decorations.map((d) =>
              d.id === id ? { ...d, placed: !d.placed } : d
            ),
          },
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Finance
    // -----------------------------------------------------------------------
    case 'finance/save-transaction': {
      const tx = command.payload?.tx;
      if (!isRecord(tx) || typeof tx.title !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Transaction data is required.', 400);
      }
      if (tx.id) {
        if (!original.finance.transactions.some((t) => t.id === tx.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        handler = {
          state: {
            ...original,
            finance: {
              ...original.finance,
              transactions: original.finance.transactions.map((item) =>
                item.id === tx.id ? { ...item, ...tx } : item
              ),
            },
          },
          changed: true,
          result: { ok: true, id: tx.id },
          toasts: [{ message: 'Transaction updated.', tone: 'sage' }],
        };
      } else {
        const created: Transaction = { ...tx, id: `tx-${ctx.requestId}` };
        handler = {
          state: {
            ...original,
            finance: {
              ...original.finance,
              transactions: [created, ...original.finance.transactions],
            },
          },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: 'Transaction added.', tone: 'sage' }],
        };
      }
      break;
    }

    case 'finance/delete-transaction': {
      const { id } = command.payload;
      if (!original.finance.transactions.some((t) => t.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          finance: {
            ...original.finance,
            transactions: original.finance.transactions.filter((t) => t.id !== id),
          },
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Transaction deleted.', tone: 'blush' }],
      };
      break;
    }

    case 'finance/update-budget': {
      const { id, monthlyLimitBdt } = command.payload;
      if (!original.finance.budgets.some((b) => b.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          finance: {
            ...original.finance,
            budgets: original.finance.budgets.map((b) =>
              b.id === id
                ? { ...b, monthlyLimitBdt: Math.max(0, Number(monthlyLimitBdt) || 0) }
                : b
            ),
          },
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'finance/contribute-savings': {
      const { id, deltaBdt } = command.payload;
      if (!original.finance.savingsGoals.some((g) => g.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          finance: {
            ...original.finance,
            savingsGoals: original.finance.savingsGoals.map((g) =>
              g.id === id
                ? {
                    ...g,
                    savedBdt: Math.min(
                      g.targetBdt * 1.5,
                      Math.max(0, g.savedBdt + (Number(deltaBdt) || 0))
                    ),
                  }
                : g
            ),
          },
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Savings goal updated.', tone: 'sage' }],
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Learning
    // -----------------------------------------------------------------------
    case 'learning/update-book-pages': {
      const { id, pagesRead } = command.payload;
      if (!original.learning.books.some((b) => b.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          learning: {
            ...original.learning,
            books: original.learning.books.map((b) => {
              if (b.id !== id) return b;
              const clamped = Math.max(0, Math.min(b.totalPages, Number(pagesRead) || 0));
              return {
                ...b,
                pagesRead: clamped,
                status: clamped >= b.totalPages ? 'Finished' : clamped > 0 ? 'Reading' : 'Queue',
              };
            }),
          },
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Reading progress updated.', tone: 'sage' }],
      };
      break;
    }

    case 'learning/add-book': {
      const book = command.payload?.book;
      if (!isRecord(book) || typeof book.title !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Book data is required.', 400);
      }
      const created: BookItem = { ...book, id: `bk-${ctx.requestId}` };
      handler = {
        state: {
          ...original,
          learning: { ...original.learning, books: [created, ...original.learning.books] },
        },
        changed: true,
        result: { ok: true, id: created.id },
        toasts: [{ message: 'Book added to your shelf.', tone: 'sage' }],
      };
      break;
    }

    case 'learning/delete-book': {
      const { id } = command.payload;
      if (!original.learning.books.some((b) => b.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          learning: {
            ...original.learning,
            books: original.learning.books.filter((b) => b.id !== id),
          },
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'learning/advance-lesson': {
      const { id } = command.payload;
      if (!original.learning.courses.some((c) => c.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          learning: {
            ...original.learning,
            courses: original.learning.courses.map((c) =>
              c.id === id
                ? { ...c, completedLessons: Math.min(c.totalLessons, c.completedLessons + 1) }
                : c
            ),
          },
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Lesson marked complete.', tone: 'sage' }],
      };
      break;
    }

    case 'learning/add-study-session': {
      const { topic, durationMinutes } = command.payload;
      if (typeof topic !== 'string' || !Number.isFinite(durationMinutes)) {
        return reject(original, 'INVALID_INPUT', 'Study topic and duration are required.', 400);
      }
      let next: UniverseState = {
        ...original,
        learning: {
          ...original.learning,
          studySessions: [
            {
              id: `ss-${ctx.requestId}`,
              date: ctx.todayKey,
              topic,
              durationMinutes,
            },
            ...original.learning.studySessions,
          ],
        },
      };
      next = awardOnceInState(
        next,
        ctx,
        `study-${ctx.todayKey}-${topic}`,
        `Study session: ${topic}`,
        20,
        ctx.todayKey
      ).state;
      handler = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Study session logged.', tone: 'sage' }],
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Career
    // -----------------------------------------------------------------------
    case 'career/toggle-goal': {
      const { id } = command.payload;
      if (!original.career.goals.some((g) => g.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          career: {
            ...original.career,
            goals: original.career.goals.map((g) =>
              g.id === id ? { ...g, done: !g.done } : g
            ),
          },
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'career/toggle-project-milestone': {
      const { projectId, milestoneId } = command.payload;
      const project = original.career.projects.find((p) => p.id === projectId);
      if (!project || !project.milestones.some((m) => m.id === milestoneId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          career: {
            ...original.career,
            projects: original.career.projects.map((p) =>
              p.id === projectId
                ? {
                    ...p,
                    milestones: p.milestones.map((m) =>
                      m.id === milestoneId ? { ...m, done: !m.done } : m
                    ),
                  }
                : p
            ),
          },
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'career/add-project': {
      const project = command.payload?.project;
      if (!isRecord(project) || typeof project.title !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Project data is required.', 400);
      }
      const created: CareerProject = { ...project, id: `cp-${ctx.requestId}` };
      handler = {
        state: {
          ...original,
          career: { ...original.career, projects: [created, ...original.career.projects] },
        },
        changed: true,
        result: { ok: true, id: created.id },
        toasts: [{ message: 'Project added.', tone: 'sage' }],
      };
      break;
    }

    case 'career/save-job-application': {
      const app = command.payload?.app;
      if (!isRecord(app) || typeof app.company !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Application data is required.', 400);
      }
      if (app.id) {
        if (!original.career.applications.some((a) => a.id === app.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        handler = {
          state: {
            ...original,
            career: {
              ...original.career,
              applications: original.career.applications.map((a) =>
                a.id === app.id ? { ...a, ...app } : a
              ),
            },
          },
          changed: true,
          result: { ok: true, id: app.id },
          toasts: [{ message: 'Application updated.', tone: 'sage' }],
        };
      } else {
        const created: JobApplication = { ...app, id: `ja-${ctx.requestId}` };
        handler = {
          state: {
            ...original,
            career: {
              ...original.career,
              applications: [created, ...original.career.applications],
            },
          },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: 'Application tracked.', tone: 'sage' }],
        };
      }
      break;
    }

    case 'career/delete-job-application': {
      const { id } = command.payload;
      if (!original.career.applications.some((a) => a.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          career: {
            ...original.career,
            applications: original.career.applications.filter((a) => a.id !== id),
          },
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'career/update-interview-notes': {
      const { notes } = command.payload;
      handler = {
        state: {
          ...original,
          career: { ...original.career, interviewNotes: typeof notes === 'string' ? notes : '' },
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Peace & Namaj
    // -----------------------------------------------------------------------
    case 'peace/log-session': {
      const { kind, durationMinutes, notes } = command.payload;
      if (
        !['Breathing', 'Meditation', 'Custom Quiet'].includes(kind) ||
        !Number.isFinite(durationMinutes)
      ) {
        return reject(original, 'INVALID_INPUT', 'A valid peace session kind and duration are required.', 400);
      }
      let next: UniverseState = {
        ...original,
        peaceSessions: [
          {
            id: `pc-${ctx.requestId}`,
            date: ctx.todayKey,
            kind,
            durationMinutes,
            notes,
          },
          ...original.peaceSessions,
        ],
      };
      next = addForestReward(
        next,
        ctx,
        `peace-${ctx.requestId}`,
        `${kind} (${durationMinutes} min)`,
        20,
        ctx.todayKey,
        `rew-${ctx.requestId}`
      );
      handler = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Quiet session saved (+20 XP)', tone: 'sage' }],
      };
      break;
    }

    case 'prayer/toggle': {
      const { dateKey, prayer } = command.payload;
      if (!['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].includes(prayer)) {
        return reject(original, 'INVALID_INPUT', 'Unknown prayer name.', 400);
      }
      const dateError = validateRewardDate(dateKey, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const existingDay = original.namajLogs[dateKey];
      const currentPrayers: Record<PrayerName, boolean> = existingDay
        ? { ...existingDay.prayers }
        : { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false };
      const nextDone = !currentPrayers[prayer];
      currentPrayers[prayer] = nextDone;
      const anyCompleted =
        currentPrayers.fajr ||
        currentPrayers.dhuhr ||
        currentPrayers.asr ||
        currentPrayers.maghrib ||
        currentPrayers.isha;
      const nextNamajLogs = { ...original.namajLogs };
      if (anyCompleted) {
        nextNamajLogs[dateKey] = {
          date: dateKey,
          prayers: currentPrayers,
          updatedAt: ctx.nowIso,
        };
      } else {
        delete nextNamajLogs[dateKey];
      }
      const sourceKey = `namaj-${dateKey}-${prayer}`;
      const existingReward = original.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      let next: UniverseState = { ...original, namajLogs: nextNamajLogs };
      let toast: CommandToast | null = null;
      if (nextDone && !existingReward) {
        next = addForestReward(
          next,
          ctx,
          sourceKey,
          `${PRAYER_LABELS[prayer]} prayer completed`,
          PRAYER_XP_REWARD,
          dateKey
        );
        toast = {
          message: `${PRAYER_LABELS[prayer]} marked (+${PRAYER_XP_REWARD} XP)`,
          tone: 'sage',
        };
      } else if (!nextDone && existingReward) {
        next = refundForestReward(next, sourceKey).state;
        toast = {
          message: `${PRAYER_LABELS[prayer]} unmarked (-${existingReward.xp} XP reconciled)`,
          tone: 'honey',
        };
      }
      handler = {
        state: next,
        changed: true,
        result: { ok: true, completed: nextDone },
        toasts: toast ? [toast] : [],
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Activity Targets & Manual Logs
    // -----------------------------------------------------------------------
    case 'activity/save-target': {
      const input = command.payload?.input;
      if (!isRecord(input)) {
        return reject(original, 'INVALID_INPUT', 'Activity target data is required.', 400);
      }
      const cleanName = typeof input.name === 'string' ? input.name.trim() : '';
      const target = Math.floor(Number(input.dailyTargetMinutes));
      if (!cleanName || !Number.isInteger(target) || target < 1 || target > 1440) {
        return reject(
          original,
          'INVALID_INPUT',
          'Please enter a valid name and daily target (1–1440 min).',
          422
        );
      }
      let nextTargets: ActivityTarget[];
      if (input.id) {
        if (!original.activityTargets.some((a) => a.id === input.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        nextTargets = original.activityTargets.map((a) => {
          if (a.id !== input.id) return a;
          let targetHistory = a.targetHistory;
          const previousEffectiveTarget = getActivityTargetMinutesForDate(a, ctx.todayKey);
          if (target !== previousEffectiveTarget) {
            const historyMap = new Map<string, number>();
            for (const entry of a.targetHistory ?? []) {
              if (entry.effectiveFrom !== ctx.todayKey) {
                historyMap.set(entry.effectiveFrom, entry.dailyTargetMinutes);
              }
            }
            const hasEarlierEntry = Array.from(historyMap.keys()).some((dk) => dk < ctx.todayKey);
            if (!hasEarlierEntry) {
              const createdDate = /^\d{4}-\d{2}-\d{2}/.test(a.createdAt)
                ? a.createdAt.slice(0, 10)
                : '';
              const legacyStart =
                /^\d{4}-\d{2}-\d{2}$/.test(createdDate) && createdDate < ctx.todayKey
                  ? createdDate
                  : '1970-01-01';
              historyMap.set(legacyStart, previousEffectiveTarget);
            }
            historyMap.set(ctx.todayKey, target);
            targetHistory = Array.from(historyMap.entries())
              .sort(([x], [y]) => x.localeCompare(y))
              .map(([effectiveFrom, dailyTargetMinutes]) => ({ effectiveFrom, dailyTargetMinutes }));
          }
          return {
            ...a,
            name: cleanName,
            dailyTargetMinutes: target,
            enabled: input.enabled ?? a.enabled,
            tone: (input.tone as ActivityTone | undefined) ?? a.tone,
            focusCategory: typeof input.focusCategory === 'string' ? input.focusCategory : undefined,
            supportsManualLog: input.supportsManualLog ?? a.supportsManualLog,
            archived: input.archived ?? a.archived,
            ...(targetHistory ? { targetHistory } : {}),
          };
        });
      } else {
        const created: ActivityTarget = {
          id: `act-${ctx.requestId}`,
          name: cleanName,
          dailyTargetMinutes: target,
          enabled: input.enabled ?? true,
          order: original.activityTargets.length,
          tone: (input.tone as ActivityTone | undefined) ?? 'lavender',
          focusCategory: typeof input.focusCategory === 'string' ? input.focusCategory : undefined,
          supportsManualLog: input.supportsManualLog ?? false,
          createdAt: ctx.nowIso,
          archived: false,
        };
        nextTargets = [...original.activityTargets, created];
      }
      handler = {
        state: { ...original, activityTargets: nextTargets },
        changed: true,
        result: { ok: true },
        toasts: [
          { message: input.id ? 'Activity updated.' : 'Activity target added.', tone: 'sage' },
        ],
      };
      break;
    }

    case 'activity/toggle-enabled': {
      const { id } = command.payload;
      if (!original.activityTargets.some((a) => a.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          activityTargets: original.activityTargets.map((a) =>
            a.id === id ? { ...a, enabled: !a.enabled } : a
          ),
        },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'activity/archive-target': {
      const { id } = command.payload;
      if (!original.activityTargets.some((a) => a.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          activityTargets: original.activityTargets.map((a) =>
            a.id === id ? { ...a, archived: !a.archived } : a
          ),
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Activity archive updated — history preserved.', tone: 'honey' }],
      };
      break;
    }

    case 'activity/reorder': {
      const orderedIds = Array.isArray(command.payload?.orderedIds) ? command.payload.orderedIds : [];
      const byId = new Map(original.activityTargets.map((a) => [a.id, a]));
      const seen = new Set<string>();
      const nextTargets: ActivityTarget[] = [];
      for (const id of orderedIds) {
        const item = byId.get(id);
        if (item && !seen.has(id)) {
          seen.add(id);
          nextTargets.push({ ...item, order: nextTargets.length });
        }
      }
      for (const item of original.activityTargets) {
        if (!seen.has(item.id)) {
          nextTargets.push({ ...item, order: nextTargets.length });
        }
      }
      handler = {
        state: { ...original, activityTargets: nextTargets },
        changed: true,
        result: { ok: true },
      };
      break;
    }

    case 'activity/add-manual-log': {
      const { activityId, dateKey, durationMinutes, note } = command.payload;
      if (typeof activityId !== 'string' || !activityId.trim()) {
        return reject(original, 'INVALID_INPUT', 'Enter a valid duration between 1 and 1440 minutes.', 422);
      }
      const mins = Math.floor(Number(durationMinutes));
      if (!Number.isInteger(mins) || mins < 1 || mins > 1440) {
        return reject(original, 'INVALID_INPUT', 'Enter a valid duration between 1 and 1440 minutes.', 422);
      }
      const dateError = validateRewardDate(dateKey, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const created: ManualActivityLog = {
        id: `ml-${ctx.requestId}`,
        activityId,
        date: dateKey,
        durationMinutes: mins,
        createdAt: ctx.nowIso,
        note: typeof note === 'string' && note.trim() ? note.trim() : undefined,
      };
      handler = {
        state: {
          ...original,
          manualActivityLogs: [created, ...original.manualActivityLogs],
        },
        changed: true,
        result: { ok: true, id: created.id, durationMinutes: mins },
        toasts: [{ message: `Logged ${mins}m manually.`, tone: 'sage' }],
      };
      break;
    }

    case 'activity/delete-manual-log': {
      const { id } = command.payload;
      if (!original.manualActivityLogs.some((l) => l.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          manualActivityLogs: original.manualActivityLogs.filter((l) => l.id !== id),
        },
        changed: true,
        result: { ok: true },
        postSyncToast: (sync) => ({
          message:
            sync.profileXpDelta < 0
              ? `Manual log removed (${sync.profileXpDelta} XP reconciled).`
              : 'Manual log removed.',
          tone: 'blush',
        }),
      };
      break;
    }

    // -----------------------------------------------------------------------
    // Memories
    // -----------------------------------------------------------------------
    case 'memory/save': {
      const memory = command.payload?.memory;
      if (!isRecord(memory) || typeof memory.title !== 'string') {
        return reject(original, 'INVALID_INPUT', 'Memory data is required.', 400);
      }
      if (memory.id) {
        if (!original.memories.some((m) => m.id === memory.id)) {
          handler = unchanged(original, { ok: false });
          break;
        }
        handler = {
          state: {
            ...original,
            memories: original.memories.map((m) =>
              m.id === memory.id ? { ...m, ...memory } : m
            ),
          },
          changed: true,
          result: { ok: true, id: memory.id },
          toasts: [{ message: 'Memory updated.', tone: 'sage' }],
        };
      } else {
        const created: MemoryItem = { ...memory, id: `m-${ctx.requestId}` };
        handler = {
          state: { ...original, memories: [created, ...original.memories] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: 'Memory preserved in your archive.', tone: 'sage' }],
        };
      }
      break;
    }

    case 'memory/delete': {
      const { id } = command.payload;
      if (!original.memories.some((m) => m.id === id)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: { ...original, memories: original.memories.filter((m) => m.id !== id) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Memory removed.', tone: 'blush' }],
      };
      break;
    }

    // -----------------------------------------------------------------------
    // My Garden
    // -----------------------------------------------------------------------
    case 'garden/purchase': {
      const { itemId, quantity } = command.payload;
      const qty = quantity ?? 1;
      const res = purchaseGardenItemPure(original.garden, itemId, qty, ctx.todayKey, ctx.nowIso);
      if (!res.ok) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: res.error, tone: 'blush' }],
        };
        break;
      }
      let garden = res.garden;
      // Deterministic transaction id for retries/idempotency.
      if (garden.transactions.length > 0 && garden.transactions[0].kind === 'purchase') {
        garden = {
          ...garden,
          transactions: [
            { ...garden.transactions[0], id: `gtx-buy-${ctx.requestId}` },
            ...garden.transactions.slice(1),
          ],
        };
      }
      handler = {
        state: { ...original, garden },
        changed: true,
        result: { ok: true, cost: res.cost },
        toasts: [{ message: `Purchased for ${res.cost} Garden Coins.`, tone: 'sage' }],
      };
      break;
    }

    case 'garden/refund': {
      const { itemId, quantity } = command.payload;
      const qty = quantity ?? 1;
      const res = refundGardenItemPure(original.garden, itemId, qty, ctx.todayKey, ctx.nowIso);
      if (!res.ok) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: res.error, tone: 'blush' }],
        };
        break;
      }
      let garden = res.garden;
      if (garden.transactions.length > 0 && garden.transactions[0].kind === 'refund') {
        garden = {
          ...garden,
          transactions: [
            { ...garden.transactions[0], id: `gtx-ref-${ctx.requestId}` },
            ...garden.transactions.slice(1),
          ],
        };
      }
      handler = {
        state: { ...original, garden },
        changed: true,
        result: { ok: true, refundAmount: res.refundAmount },
        toasts: [
          { message: `Refunded +${res.refundAmount} Garden Coins (60%).`, tone: 'honey' },
        ],
      };
      break;
    }

    case 'garden/plant': {
      const { itemId, originX, originY } = command.payload;
      const def = GARDEN_CATALOG_MAP.get(itemId);
      if (!def || !def.plantable || !def.growthDurationHours) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'This item cannot be planted.', tone: 'blush' }],
        };
        break;
      }
      const owned = original.garden.inventory[itemId] ?? 0;
      if (owned < 1) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: `You have no ${def.name} in your inventory.`, tone: 'blush' }],
        };
        break;
      }
      const fp = { originX, originY, width: def.width, height: def.height };
      if (!isFootprintUnlocked(fp, original.garden.unlockedRegions)) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'That tile is outside your unlocked regions.', tone: 'blush' }],
        };
        break;
      }
      if (hasCollision(original.garden, fp)) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'That spot is already occupied.', tone: 'blush' }],
        };
        break;
      }
      const nextInventory = { ...original.garden.inventory };
      if (owned - 1 > 0) nextInventory[itemId] = owned - 1;
      else delete nextInventory[itemId];
      const crop: PlantedCrop = {
        id: `crop-${ctx.requestId}`,
        itemId,
        originX,
        originY,
        width: def.width,
        height: def.height,
        plantedAtIso: ctx.nowIso,
        growthDurationHours: def.growthDurationHours,
      };
      const progRes = reconcileGardenProgression(
        {
          ...original.garden,
          inventory: nextInventory,
          plantedCrops: [...original.garden.plantedCrops, crop],
        },
        ctx.nowMs,
        ctx.nowIso
      );
      handler = {
        state: { ...original, garden: progRes.garden },
        changed: true,
        result: { ok: true, xpAdded: progRes.xpAdded },
        toasts: [
          {
            message:
              progRes.xpAdded > 0
                ? `Planted ${def.name} (+${progRes.xpAdded} Garden XP discovery).`
                : `Planted ${def.name}.`,
            tone: 'sage',
          },
        ],
      };
      break;
    }

    case 'garden/collect': {
      const { cropId } = command.payload;
      const crop = original.garden.plantedCrops.find((c) => c.id === cropId);
      if (!crop || crop.collectedAtIso) {
        handler = unchanged(original, { ok: false });
        break;
      }
      if (!getPlantGrowthInfo(crop, ctx.nowMs).isMature) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'This plant is still growing.', tone: 'honey' }],
        };
        break;
      }
      handler = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            plantedCrops: original.garden.plantedCrops.map((c) =>
              c.id === cropId ? { ...c, collectedAtIso: ctx.nowIso } : c
            ),
          },
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Collected gently — the bloom remains in your garden.', tone: 'sage' }],
      };
      break;
    }

    case 'garden/collect-all': {
      const readyCrops = original.garden.plantedCrops.filter(
        (c) => !c.collectedAtIso && getPlantGrowthInfo(c, ctx.nowMs).isMature
      );
      if (readyCrops.length === 0) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false, collected: 0 },
          toasts: [{ message: 'No mature crops are ready to collect yet.', tone: 'honey' }],
        };
        break;
      }
      const readyIds = new Set(readyCrops.map((c) => c.id));
      handler = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            plantedCrops: original.garden.plantedCrops.map((c) =>
              readyIds.has(c.id) ? { ...c, collectedAtIso: ctx.nowIso } : c
            ),
          },
        },
        changed: true,
        result: { ok: true, collected: readyCrops.length },
        toasts: [{ message: `Collected ${readyCrops.length} crop${readyCrops.length === 1 ? '' : 's'} gently — the blooms remain in your garden.`, tone: 'sage' }],
      };
      break;
    }

    case 'garden/uproot': {
      const { cropId } = command.payload;
      if (!original.garden.plantedCrops.some((c) => c.id === cropId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      handler = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            plantedCrops: original.garden.plantedCrops.filter((c) => c.id !== cropId),
          },
        },
        changed: true,
        result: { ok: true },
        toasts: [
          { message: 'Plant cleared — all discoveries and XP remain preserved.', tone: 'honey' },
        ],
      };
      break;
    }

    case 'garden/place': {
      const { itemId, originX, originY } = command.payload;
      const def = GARDEN_CATALOG_MAP.get(itemId);
      if (!def || def.plantable) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'Select a decoration, furniture, or structure to place.', tone: 'blush' }],
        };
        break;
      }
      const owned = original.garden.inventory[itemId] ?? 0;
      if (owned < 1) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: `You have no ${def.name} in inventory.`, tone: 'blush' }],
        };
        break;
      }
      const fp = { originX, originY, width: def.width, height: def.height };
      if (!isFootprintUnlocked(fp, original.garden.unlockedRegions)) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'That tile is outside your unlocked regions.', tone: 'blush' }],
        };
        break;
      }
      if (itemId !== 'dec-path' && hasCollision(original.garden, fp)) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'That spot is already occupied.', tone: 'blush' }],
        };
        break;
      }
      const nextInventory = { ...original.garden.inventory };
      if (owned - 1 > 0) nextInventory[itemId] = owned - 1;
      else delete nextInventory[itemId];
      const obj: PlacedObject = {
        id: `gobj-${ctx.requestId}`,
        itemId,
        originX,
        originY,
        width: def.width,
        height: def.height,
        placedAtIso: ctx.nowIso,
      };
      const progRes = reconcileGardenProgression(
        {
          ...original.garden,
          inventory: nextInventory,
          placedObjects: [...original.garden.placedObjects, obj],
        },
        ctx.nowMs,
        ctx.nowIso
      );
      handler = {
        state: { ...original, garden: progRes.garden },
        changed: true,
        result: { ok: true },
        toasts: [{ message: `Placed ${def.name}.`, tone: 'sage' }],
      };
      break;
    }

    case 'garden/move': {
      const { objectId, originX, originY } = command.payload;
      const target = original.garden.placedObjects.find((o) => o.id === objectId);
      if (!target || target.protected) {
        handler = unchanged(original, { ok: false });
        break;
      }
      const fp = { originX, originY, width: target.width, height: target.height };
      if (!isFootprintUnlocked(fp, original.garden.unlockedRegions)) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'Cannot move outside unlocked regions.', tone: 'blush' }],
        };
        break;
      }
      if (target.itemId !== 'dec-path' && hasCollision(original.garden, fp, objectId)) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: 'That spot is already occupied.', tone: 'blush' }],
        };
        break;
      }
      handler = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            placedObjects: original.garden.placedObjects.map((o) =>
              o.id === objectId ? { ...o, originX, originY } : o
            ),
          },
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Moved peacefully.', tone: 'sage' }],
      };
      break;
    }

    case 'garden/pickup': {
      const { objectId } = command.payload;
      const target = original.garden.placedObjects.find((o) => o.id === objectId);
      if (!target || target.protected) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [
            {
              message: target?.protected
                ? 'Protected landmarks cannot be picked up.'
                : 'That object could not be picked up.',
              tone: 'honey',
            },
          ],
        };
        break;
      }
      handler = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            inventory: {
              ...original.garden.inventory,
              [target.itemId]: (original.garden.inventory[target.itemId] ?? 0) + 1,
            },
            placedObjects: original.garden.placedObjects.filter((o) => o.id !== objectId),
          },
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: 'Stored back in your inventory.', tone: 'sage' }],
      };
      break;
    }

    case 'garden/unlock-region': {
      const { regionId } = command.payload;
      const reg = GARDEN_REGION_MAP.get(regionId);
      if (!reg || original.garden.unlockedRegions.includes(regionId)) {
        handler = unchanged(original, { ok: false });
        break;
      }
      const lvl = getGardenLevelInfo(original.garden.xp).level;
      if (lvl < reg.unlockLevel) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: `Requires Garden Level ${reg.unlockLevel}.`, tone: 'blush' }],
        };
        break;
      }
      if (original.garden.coins < reg.coinCost) {
        handler = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: `Need ${reg.coinCost} Coins to expand.`, tone: 'blush' }],
        };
        break;
      }
      const regionXpKey = `g-region-${regionId}`;
      const regionXp = original.garden.claimedXpKeys[regionXpKey] ? 0 : 100;
      const nextClaimedXp = regionXp
        ? { ...original.garden.claimedXpKeys, [regionXpKey]: ctx.nowIso }
        : original.garden.claimedXpKeys;
      const progRes = reconcileGardenProgression(
        {
          ...original.garden,
          coins: original.garden.coins - reg.coinCost,
          xp: original.garden.xp + regionXp,
          unlockedRegions: [...original.garden.unlockedRegions, regionId],
          claimedXpKeys: nextClaimedXp,
          transactions: appendGardenTransaction(original.garden.transactions, {
            id: `gtx-reg-${regionId}`,
            dateKey: ctx.todayKey,
            createdAt: ctx.nowIso,
            kind: 'expansion',
            sourceKey: regionXpKey,
            labelSnapshot: `Unlocked ${reg.name}`,
            amount: -reg.coinCost,
          }),
        },
        ctx.nowMs,
        ctx.nowIso
      );
      handler = {
        state: { ...original, garden: progRes.garden },
        changed: true,
        result: { ok: true, xpAdded: regionXp },
        toasts: [{ message: `${reg.name} unlocked! (+${regionXp} Garden XP)`, tone: 'honey' }],
      };
      break;
    }

    case 'garden/claim-quest': {
      const { questId } = command.payload;
      const preview = evaluateGardenQuests(original.garden, ctx.todayKey, ctx.nowMs).find(
        (q) => q.id === questId
      );
      if (!preview || !preview.completed || preview.claimed) {
        handler = unchanged(original, { ok: false });
        break;
      }
      const next: UniverseState = {
        ...original,
        garden: {
          ...original.garden,
          coins: original.garden.coins + preview.coinReward,
          xp: original.garden.xp + preview.xpReward,
          claimedQuestKeys: {
            ...original.garden.claimedQuestKeys,
            [preview.claimKey]: ctx.nowIso,
          },
          transactions: appendGardenTransaction(original.garden.transactions, {
            id: `gtx-q-${preview.claimKey}`,
            dateKey: ctx.todayKey,
            createdAt: ctx.nowIso,
            kind: 'quest_reward',
            sourceKey: preview.claimKey,
            labelSnapshot: `Quest: ${preview.title}`,
            amount: preview.coinReward,
          }),
        },
      };
      handler = {
        state: next,
        changed: true,
        result: { ok: true, coinReward: preview.coinReward, xpReward: preview.xpReward },
        toasts: [
          {
            message: `Quest claimed: +${preview.coinReward} Coins · +${preview.xpReward} XP`,
            tone: 'honey',
          },
        ],
      };
      break;
    }

    case 'garden/update-settings': {
      const patch = command.payload?.patch;
      if (!isRecord(patch)) {
        return reject(original, 'INVALID_INPUT', 'Garden settings patch must be an object.', 400);
      }
      const nextPatch: Partial<Pick<GardenState, 'seasonOverride' | 'ambientEnabled'>> = {};
      if (typeof patch.seasonOverride === 'string') {
        nextPatch.seasonOverride = patch.seasonOverride as GardenState['seasonOverride'];
      }
      if (typeof patch.ambientEnabled === 'boolean') {
        nextPatch.ambientEnabled = patch.ambientEnabled;
      }
      handler = {
        state: { ...original, garden: { ...original.garden, ...nextPatch } },
        changed: Object.keys(nextPatch).length > 0,
        result: { ok: true },
      };
      break;
    }

    default: {
      return reject(original, 'UNKNOWN_COMMAND', 'Unknown workspace command.', 400);
    }
  }

  if (handler === undefined) {
    return reject(original, 'UNKNOWN_COMMAND', 'Unknown workspace command.', 400);
  }

  // Every accepted command runs the canonical reward reconciliation idempotently.
  const sync = reconcileAllRewards(handler.state, ctx.todayKey, ctx.nowMs);
  const finalState = sync.state;
  const changed = handler.changed || sync.changed;
  const toasts: CommandToast[] = [...(handler.toasts ?? [])];

  if (handler.postSyncToast) {
    const toast = handler.postSyncToast(sync, finalState);
    if (toast) toasts.push(toast);
  }
  const syncToasts = buildRewardSyncToasts(sync, finalState);
  toasts.push(...syncToasts.toasts);

  return {
    state: finalState,
    changed,
    result: handler.result ?? { ok: true },
    toasts,
  };
}
