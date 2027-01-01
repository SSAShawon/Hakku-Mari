import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
  MemoryItem,
  PeaceSession,
  PersistenceStatus,
  PlacedObject,
  PrayerName,
  RouteId,
  SleepEntry,
  TaskItem,
  Transaction,
  UniverseState,
  UserSettings,
  VisionItem,
  WorkoutEntry,
} from '../types/universe';
import { WORKSPACE_STORAGE_KEY, defaultLocalRepository, runWithCrossTabLock } from '../services/repository';
import { validateImportJson, type ImportValidationResult } from '../services/schema';
import { createCleanUniverseState } from '../services/cleanState';
import { reconcileAllRewards } from '../services/rewardSync';
import { getLevelInfo, getLocalDateKey } from '../services/calculations';
import { createIdleTimer } from '../services/timer';
import {
  applyWorkspaceCommand,
  buildRewardSyncToasts,
  createCommandContext,
  findFutureDatedRewardClaim,
  type CommandOutcome,
  type WorkspaceCommand,
} from '../services/workspaceCommands';
import { ApiError, extractConflictSnapshot, type WorkspaceMutationResponse } from '../services/apiClient';
import type { ApiRepository } from '../services/apiRepository';

export interface ToastMessage {
  id: string;
  message: string;
  tone?: 'sage' | 'honey' | 'blush' | 'lavender';
}

export type UniverseStorageMode = 'cloud' | 'local';

interface UniverseContextValue {
  state: UniverseState;
  route: RouteId;
  setRoute: (route: RouteId) => void;
  todayKey: string;
  toasts: ToastMessage[];
  pushToast: (message: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  levelInfo: ReturnType<typeof getLevelInfo>;
  persistenceStatus: PersistenceStatus;
  lastSavedAt: string | null;
  persistenceError: string | null;
  migrationAborted: boolean;
  migrationError: string | null;
  storageMode: UniverseStorageMode;
  revision: number | null;

  // Settings & backup
  updateSettings: (patch: Partial<UserSettings>) => void;
  resetWorkspaceData: () => void;
  importUniverseState: (jsonText: string) => ImportValidationResult;

  // XP helper (duplicate-protected via sourceKey)
  awardXpOnce: (sourceKey: string, label: string, xp: number) => boolean;

  // Habits
  setHabitProgress: (habitId: string, value: number, dateKey?: string) => void;
  toggleHabitComplete: (habitId: string, dateKey?: string) => void;
  toggleHabitRestDay: (habitId: string, dateKey?: string) => void;
  toggleHabitPaused: (habitId: string) => void;
  archiveHabit: (habitId: string) => void;
  deleteHabit: (habitId: string) => void;
  saveHabit: (habit: Omit<Habit, 'id' | 'history' | 'restDates' | 'createdAt'> & { id?: string }) => void;

  // Planner & Calendar
  saveTask: (task: Omit<TaskItem, 'id'> & { id?: string }) => void;
  toggleTaskComplete: (taskId: string) => void;
  deleteTask: (taskId: string) => void;
  saveEvent: (event: Omit<CalendarEvent, 'id'> & { id?: string }) => void;
  deleteEvent: (eventId: string) => void;
  logFocusSession: () => void;
  updateActiveTimer: (updater: (prev: ActiveTimerState) => ActiveTimerState) => void;
  completeAndSaveFocusSession: (notes?: string) => FocusSession | null;
  discardActiveTimer: () => void;
  deleteFocusSession: (id: string) => void;

  // Health
  pourWaterGlass: (ml?: number) => void;
  setWaterSettings: (mlPerGlass: number, goalGlasses: number) => void;
  removeLastWaterGlass: () => void;
  logSleep: (entry: Omit<SleepEntry, 'id' | 'durationHours'> & { id?: string }) => void;
  addWorkout: (entry: Omit<WorkoutEntry, 'id'>) => void;
  deleteWorkout: (id: string) => void;
  addBodyMetric: (weightKg: number, waistCm?: number, restingHr?: number, notes?: string) => void;

  // Journal & Diary
  saveJournalEntry: (entry: Omit<JournalEntry, 'id' | 'createdAt'> & { id?: string }) => void;
  deleteJournalEntry: (id: string) => void;
  saveJournalDraft: (draft: JournalDraft | null) => void;
  saveDiaryPage: (dateKey: string, content: string) => void;

  // Goals
  saveGoal: (goal: Omit<Goal, 'id'> & { id?: string }) => void;
  toggleGoalMilestone: (goalId: string, milestoneId: string) => void;
  toggleGoalChecklistItem: (goalId: string, itemId: string) => void;
  toggleGoalCompleted: (goalId: string) => void;
  archiveGoal: (goalId: string) => void;
  deleteGoal: (id: string) => void;

  // Vision
  saveVisionItem: (item: Omit<VisionItem, 'id' | 'createdAt'> & { id?: string }) => void;
  toggleVisionCompleted: (id: string) => void;
  deleteVisionItem: (id: string) => void;

  // Forest
  toggleDecorationPlaced: (id: string) => void;

  // Finance
  saveTransaction: (tx: Omit<Transaction, 'id'> & { id?: string }) => void;
  deleteTransaction: (id: string) => void;
  updateBudgetLimit: (id: string, monthlyLimitBdt: number) => void;
  contributeSavings: (id: string, deltaBdt: number) => void;

  // Learning
  updateBookPages: (id: string, pagesRead: number) => void;
  addBook: (book: Omit<BookItem, 'id'>) => void;
  deleteBook: (id: string) => void;
  advanceCourseLesson: (id: string) => void;
  addStudySession: (topic: string, durationMinutes: number) => void;

  // Career
  toggleCareerGoal: (id: string) => void;
  toggleProjectMilestone: (projectId: string, milestoneId: string) => void;
  addCareerProject: (project: Omit<CareerProject, 'id'>) => void;
  saveJobApplication: (app: Omit<JobApplication, 'id'> & { id?: string }) => void;
  deleteJobApplication: (id: string) => void;
  updateInterviewNotes: (notes: string) => void;

  // Peace & Namaj Tracker
  logPeaceSession: (kind: PeaceSession['kind'], durationMinutes: number, notes?: string) => void;
  togglePrayer: (dateKey: string, prayer: PrayerName) => void;

  // Activity Target System
  saveActivityTarget: (input: {
    id?: string;
    name: string;
    dailyTargetMinutes: number;
    enabled?: boolean;
    tone?: ActivityTone;
    focusCategory?: string;
    supportsManualLog?: boolean;
    archived?: boolean;
  }) => void;
  toggleActivityTargetEnabled: (id: string) => void;
  archiveActivityTarget: (id: string) => void;
  reorderActivityTargets: (orderedIds: string[]) => void;
  addManualActivityLog: (activityId: string, dateKey: string, durationMinutes: number, note?: string) => void;
  deleteManualActivityLog: (id: string) => void;

  // Memories
  saveMemory: (memory: Omit<MemoryItem, 'id'> & { id?: string }) => void;
  deleteMemory: (id: string) => void;

  // My Garden (Cozy Fantasy Game)
  syncGardenRewardsAndProgression: () => void;
  purchaseGardenItem: (itemId: string, quantity?: number) => boolean;
  refundGardenItem: (itemId: string, quantity?: number) => boolean;
  plantGardenSeed: (itemId: string, originX: number, originY: number) => boolean;
  collectGardenCrop: (cropId: string) => boolean;
  collectAllGardenCrops: () => boolean;
  uprootGardenCrop: (cropId: string) => void;
  placeGardenObject: (itemId: string, originX: number, originY: number) => boolean;
  moveGardenObject: (objectId: string, originX: number, originY: number) => boolean;
  pickupGardenObject: (objectId: string) => boolean;
  unlockGardenRegion: (regionId: GardenRegionId) => boolean;
  claimGardenQuest: (questId: string) => boolean;
  updateGardenSettings: (patch: Partial<Pick<GardenState, 'seasonOverride' | 'ambientEnabled'>>) => void;
}

const VALID_ROUTES: RouteId[] = [
  'home', 'garden', 'planner', 'health', 'journal', 'diary',
  'peace', 'memories', 'badges', 'growth', 'calendar', 'settings',
];

function getInitialRoute(): RouteId {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash.replace(/^#\/?/, '').trim() as RouteId;
  return VALID_ROUTES.includes(hash) ? hash : 'home';
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

type QueueOperation =
  | { kind: 'command'; requestId: string; command: WorkspaceCommand; epoch: number }
  | { kind: 'reconcile'; requestId: string; announceBlockedCap: boolean; epoch: number }
  | { kind: 'reset'; requestId: string; epoch: number }
  | { kind: 'import'; requestId: string; jsonText: string; epoch: number };

export interface UniverseProviderProps {
  children: React.ReactNode;
  /** Server-authoritative workspace state loaded by WorkspaceGate (cloud mode). */
  initialState?: UniverseState;
  initialTodayKey?: string;
  initialRevision?: number;
  initialUpdatedAt?: string | null;
  repository?: ApiRepository | null;
  onSessionExpired?: () => void;
}

const UniverseContext = createContext<UniverseContextValue | null>(null);

export function UniverseProvider({
  children,
  initialState,
  initialTodayKey,
  initialRevision,
  initialUpdatedAt,
  repository,
  onSessionExpired,
}: UniverseProviderProps) {
  const cloudMode = Boolean(repository && initialState);
  const storageMode: UniverseStorageMode = cloudMode ? 'cloud' : 'local';

  const [state, setState] = useState<UniverseState>(() => {
    if (cloudMode && initialState) return initialState;
    const loaded = defaultLocalRepository.load();
    return reconcileAllRewards(loaded, getLocalDateKey()).state;
  });
  const stateRef = useRef<UniverseState>(state);
  const confirmedStateRef = useRef<UniverseState>(cloudMode && initialState ? initialState : state);
  const confirmedRevisionRef = useRef<number>(cloudMode ? initialRevision ?? 1 : 0);
  const [revision, setRevision] = useState<number | null>(
    cloudMode ? initialRevision ?? null : null
  );

  const skipNextPersistRef = useRef(false);
  const pendingPersistRef = useRef<Promise<unknown>>(Promise.resolve());
  const lastBlockedCapToastRef = useRef<string>('');
  const mountedRef = useRef(true);

  const [route, setRouteState] = useState<RouteId>(getInitialRoute);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>(
    cloudMode ? 'saved' : 'idle'
  );
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    cloudMode ? initialUpdatedAt ?? null : () => state.lastUpdated ?? null
  );
  const [persistenceError, setPersistenceError] = useState<string | null>(
    cloudMode ? null : () => defaultLocalRepository.getMigrationError()
  );
  const [migrationAborted, setMigrationAborted] = useState<boolean>(
    cloudMode ? false : () => defaultLocalRepository.isMigrationAborted()
  );
  const [migrationError, setMigrationError] = useState<string | null>(
    cloudMode ? null : () => defaultLocalRepository.getMigrationError()
  );
  const [todayKey, setTodayKey] = useState<string>(() =>
    cloudMode ? initialTodayKey ?? getLocalDateKey() : getLocalDateKey()
  );
  const todayKeyRef = useRef(todayKey);

  const queueRef = useRef<QueueOperation[]>([]);
  const drainingRef = useRef(false);
  const epochRef = useRef(0);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    todayKeyRef.current = todayKey;
  }, [todayKey]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      queueRef.current = [];
      epochRef.current += 1;
    };
  }, []);

  const setRoute = useCallback((next: RouteId) => {
    setRouteState(next);
    if (typeof window !== 'undefined') {
      window.location.hash = next === 'home' ? '' : `#/${next}`;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    const onHash = () => setRouteState(getInitialRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((message: string, tone: ToastMessage['tone'] = 'sage') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // -------------------------------------------------------------------------
  // Cloud workspace command queue (shared reducer + server-authoritative sync)
  // -------------------------------------------------------------------------

  const adoptServerSnapshot = useCallback(
    (snapshot: {
      revision: number;
      state: UniverseState;
      todayKey: string;
      updatedAt?: string | null;
    }) => {
      confirmedStateRef.current = snapshot.state;
      confirmedRevisionRef.current = snapshot.revision;
      setRevision(snapshot.revision);
      if (typeof snapshot.todayKey === 'string' && snapshot.todayKey) {
        todayKeyRef.current = snapshot.todayKey;
        setTodayKey(snapshot.todayKey);
      }
      if (snapshot.updatedAt) {
        setLastSavedAt(snapshot.updatedAt);
      }
    },
    []
  );

  const applyServerToasts = useCallback(
    (
      response: WorkspaceMutationResponse,
      op: QueueOperation
    ) => {
      let skipBlockedToast = false;
      if (op.kind === 'reconcile' && op.announceBlockedCap) {
        const result = response.result as
          | {
              blockedByCap?: Array<{ dateKey: string; activityName: string; reward: number }>;
              coinsAwarded?: number;
            }
          | undefined;
        const first = result?.blockedByCap?.[0];
        if (first) {
          const key = `${first.dateKey}|${first.activityName}|${first.reward}`;
          if (lastBlockedCapToastRef.current === key) skipBlockedToast = true;
          else lastBlockedCapToastRef.current = key;
        } else if ((result?.coinsAwarded ?? 0) > 0) {
          lastBlockedCapToastRef.current = '';
        }
      }
      for (const toast of response.toasts ?? []) {
        if (skipBlockedToast && toast.message.startsWith('Daily cap reached')) continue;
        pushToast(toast.message, toast.tone);
      }
      if (op.kind === 'import') {
        pushToast('Backup restored successfully.', 'sage');
      }
    },
    [pushToast]
  );

  const drainQueue = useCallback(async () => {
    if (!repository || !cloudMode) return;
    if (drainingRef.current) return;
    drainingRef.current = true;
    try {
      while (queueRef.current.length > 0) {
        const op = queueRef.current[0];
        const epoch = epochRef.current;
        if (!mountedRef.current || op.epoch !== epoch) {
          queueRef.current.shift();
          continue;
        }
        try {
          let response: WorkspaceMutationResponse;
          if (op.kind === 'command') {
            response = await repository.applyCommand({
              requestId: op.requestId,
              expectedRevision: confirmedRevisionRef.current,
              command: op.command,
            });
          } else if (op.kind === 'reconcile') {
            response = await repository.reconcileWorkspace({
              requestId: op.requestId,
              expectedRevision: confirmedRevisionRef.current,
              announceBlockedCap: op.announceBlockedCap,
            });
          } else if (op.kind === 'reset') {
            response = await repository.resetWorkspace({
              requestId: op.requestId,
              expectedRevision: confirmedRevisionRef.current,
            });
          } else {
            response = await repository.importWorkspace({
              requestId: op.requestId,
              expectedRevision: confirmedRevisionRef.current,
              jsonText: op.jsonText,
            });
          }

          if (!mountedRef.current || epochRef.current !== epoch) return;
          queueRef.current.shift();
          adoptServerSnapshot({
            revision: response.revision,
            state: response.state,
            todayKey: response.todayKey,
            updatedAt: response.updatedAt,
          });
          if (queueRef.current.length === 0) {
            stateRef.current = response.state;
            setState(response.state);
            setPersistenceStatus('saved');
            setPersistenceError(null);
          }
          applyServerToasts(response, op);
        } catch (error) {
          if (!mountedRef.current) return;
          queueRef.current = [];
          epochRef.current += 1;

          if (error instanceof ApiError && error.status === 401) {
            const fallback = confirmedStateRef.current;
            stateRef.current = fallback;
            setState(fallback);
            setPersistenceStatus('error');
            setPersistenceError('Your session expired. Please sign in again.');
            onSessionExpired?.();
            return;
          }

          const conflict = extractConflictSnapshot(error);
          if (conflict) {
            adoptServerSnapshot({
              revision: conflict.revision,
              state: conflict.state,
              todayKey: conflict.todayKey,
              updatedAt: conflict.updatedAt,
            });
            stateRef.current = conflict.state;
            setState(conflict.state);
            setPersistenceStatus('saved');
            setPersistenceError(null);
            pushToast('Workspace changed elsewhere — latest server state loaded.', 'honey');
            return;
          }

          const message =
            error instanceof Error && error.message
              ? error.message
              : 'Unable to sync with the workspace server.';
          const fallback = confirmedStateRef.current;
          stateRef.current = fallback;
          setState(fallback);
          setPersistenceStatus('error');
          setPersistenceError(message);
          pushToast(message, 'blush');
          return;
        }
      }
    } finally {
      drainingRef.current = false;
    }
  }, [
    cloudMode,
    repository,
    adoptServerSnapshot,
    applyServerToasts,
    onSessionExpired,
    pushToast,
  ]);

  const enqueueOperation = useCallback(
    (op: QueueOperation) => {
      queueRef.current.push(op);
      setPersistenceStatus('saving');
      void drainQueue();
    },
    [drainQueue]
  );

  const executeCommand = useCallback(
    <TResult = unknown,>(command: WorkspaceCommand): CommandOutcome<TResult> => {
      const requestId = makeRequestId();
      const ctx = createCommandContext(requestId, {
        todayKey: todayKeyRef.current,
        nowMs: Date.now(),
      });
      const outcome = applyWorkspaceCommand(stateRef.current, command, ctx) as CommandOutcome<TResult>;

      if (outcome.rejected) {
        pushToast(outcome.rejected.message, 'blush');
        return outcome;
      }

      if (!cloudMode) {
        if (outcome.changed) {
          stateRef.current = outcome.state;
          setState(outcome.state);
        }
        for (const toast of outcome.toasts) pushToast(toast.message, toast.tone);
        return outcome;
      }

      if (!outcome.changed) {
        // Business-rule rejection/no-op (e.g. insufficient Coins, duplicate claim):
        // report honestly without sending an unnecessary server command.
        for (const toast of outcome.toasts) pushToast(toast.message, toast.tone);
        return outcome;
      }

      stateRef.current = outcome.state;
      setState(outcome.state);
      enqueueOperation({
        kind: 'command',
        requestId,
        command,
        epoch: epochRef.current,
      });
      return outcome;
    },
    [cloudMode, enqueueOperation, pushToast]
  );

  // -------------------------------------------------------------------------
  // Persistence status subscription & legacy local mode only effects
  // -------------------------------------------------------------------------

  useEffect(() => {
    if (cloudMode) return;
    return defaultLocalRepository.subscribeStatus((status, detail) => {
      setPersistenceStatus(status);
      if (status === 'saved' && detail) {
        setLastSavedAt(detail);
        setPersistenceError(null);
      } else if (status === 'error') {
        setPersistenceError(detail ?? 'Unable to persist data locally.');
        setMigrationAborted(defaultLocalRepository.isMigrationAborted());
        setMigrationError(defaultLocalRepository.getMigrationError());
      }
    });
  }, [cloudMode]);

  // Cross-tab synchronization (legacy local mode only)
  useEffect(() => {
    if (cloudMode) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== WORKSPACE_STORAGE_KEY || !e.newValue) return;
      try {
        const res = validateImportJson(e.newValue, () => createCleanUniverseState());
        if (res.ok && res.state) {
          const synced = reconcileAllRewards(res.state, getLocalDateKey()).state;
          skipNextPersistRef.current = true;
          stateRef.current = synced;
          setState(synced);
          setLastSavedAt(synced.lastUpdated ?? new Date().toISOString());
        }
      } catch {
        // Ignore malformed external tab updates safely
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [cloudMode]);

  // Persist sequentially to LocalRepository only in legacy local mode
  useEffect(() => {
    if (cloudMode) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    pendingPersistRef.current = defaultLocalRepository.save(state);
  }, [state, cloudMode]);

  // Apply theme & reduced motion cleanly on <html>
  useEffect(() => {
    const root = document.documentElement;
    const apply = (isDark: boolean) => {
      root.classList.toggle('dark', isDark);
    };

    if (state.settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      apply(mq.matches);
      const handler = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    apply(state.settings.theme === 'dark');
  }, [state.settings.theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', state.settings.reducedMotion);
  }, [state.settings.reducedMotion]);

  // -------------------------------------------------------------------------
  // Reward reconciliation / Garden progression sync
  // -------------------------------------------------------------------------

  const runRewardSync = useCallback(
    async (announce: boolean): Promise<void> => {
      if (cloudMode) {
        if (!repository) return;
        if (
          queueRef.current.some(
            (op) => op.kind === 'reconcile' && op.announceBlockedCap === announce
          )
        ) {
          return;
        }
        const requestId = makeRequestId();
        enqueueOperation({
          kind: 'reconcile',
          requestId,
          announceBlockedCap: announce,
          epoch: epochRef.current,
        });
        return;
      }

      if (defaultLocalRepository.isMigrationAborted()) return;
      try {
        await pendingPersistRef.current;
      } catch {
        // Persistence errors are reported by the repository status listener.
      }
      await runWithCrossTabLock('hakku-mari-garden-rewards', () => {
        let latest = stateRef.current;
        const latestRaw = defaultLocalRepository.readLatestRaw();
        if (latestRaw) {
          const parsed = validateImportJson(latestRaw, () => createCleanUniverseState());
          if (parsed.ok && parsed.state) latest = parsed.state;
        }
        const currentToday = getLocalDateKey();
        const result = reconcileAllRewards(latest, currentToday, Date.now());
        if (result.changed) {
          const saved = defaultLocalRepository.saveImmediate(result.state);
          if (!saved.ok) {
            if (announce) pushToast(saved.error ?? 'Could not save synchronized rewards.', 'blush');
            return;
          }
          skipNextPersistRef.current = true;
          stateRef.current = result.state;
          setState(result.state);
        }
        const { toasts: syncToasts, blockedCapKey } = buildRewardSyncToasts(
          result,
          result.state,
          {
            announceBlockedCap: announce,
            lastBlockedCapKey: lastBlockedCapToastRef.current,
          }
        );
        if (blockedCapKey) lastBlockedCapToastRef.current = blockedCapKey;
        else if (result.coinsAwarded > 0) lastBlockedCapToastRef.current = '';
        for (const toast of syncToasts) pushToast(toast.message, toast.tone);
      });
    },
    [cloudMode, repository, enqueueOperation, pushToast]
  );

  // Cloud: reconcile on mount only (not on every state change).
  useEffect(() => {
    if (!cloudMode) return;
    const timer = window.setTimeout(() => {
      void runRewardSync(false);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [cloudMode, runRewardSync]);

  // Legacy local: automatic reconciliation on mount and state/day changes.
  useEffect(() => {
    if (cloudMode) return;
    const timer = window.setTimeout(() => {
      void runRewardSync(false);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [cloudMode, state, todayKey, runRewardSync]);

  // Reconcile promptly when the tab regains focus or becomes visible again.
  useEffect(() => {
    if (!cloudMode) return;
    const onFocus = () => {
      void runRewardSync(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void runRewardSync(false);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [cloudMode, runRewardSync]);

  // Fast cross-device sync: while this tab is visible, poll the lightweight
  // revision endpoint every 3 seconds. If another device (phone/PC) saved in
  // the meantime, pull the full snapshot and adopt it silently — no refresh
  // or refocus needed. Typing in a form field or a pending save pauses the
  // pull for that tick so in-progress edits are never clobbered; the next
  // tick (<=3s later) retries.
  useEffect(() => {
    if (!cloudMode || !repository) return;
    let cancelled = false;
    let inFlight = false;

    const isTyping = () => {
      const el = document.activeElement as HTMLElement | null;
      return Boolean(
        el &&
          (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.tagName === 'SELECT' ||
            el.isContentEditable)
      );
    };

    const check = async () => {
      if (cancelled || inFlight) return;
      if (document.visibilityState !== 'visible') return;
      if (queueRef.current.length > 0 || drainingRef.current || isTyping()) return;
      inFlight = true;
      try {
        const remote = await repository.fetchRevision();
        if (cancelled || remote.revision <= confirmedRevisionRef.current) return;
        const snapshot = await repository.loadWorkspace();
        if (cancelled) return;
        if (queueRef.current.length > 0 || drainingRef.current || isTyping()) return;
        if (snapshot.revision <= confirmedRevisionRef.current) return;
        adoptServerSnapshot({
          revision: snapshot.revision,
          state: snapshot.state,
          todayKey: snapshot.todayKey,
          updatedAt: snapshot.updatedAt,
        });
        stateRef.current = snapshot.state;
        setState(snapshot.state);
        setPersistenceStatus('saved');
        setPersistenceError(null);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpired?.();
          return;
        }
        // Silent otherwise: the next tick retries, and mount/focus reconcile
        // plus the command queue still surface genuine sync failures.
      } finally {
        inFlight = false;
      }
    };

    const interval = window.setInterval(() => {
      void check();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [cloudMode, repository, adoptServerSnapshot, onSessionExpired]);

  useEffect(() => {
    if (cloudMode) return;
    const onFocus = () => {
      void runRewardSync(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void runRewardSync(false);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [cloudMode, runRewardSync]);

  // Date rollover handling: local mode rolls todayKey locally; cloud mode keeps
  // the server-provided todayKey and only requests a server reconcile when the
  // local calendar day changes.
  useEffect(() => {
    if (cloudMode) {
      let lastLocalDate = getLocalDateKey();
      const check = () => {
        const current = getLocalDateKey();
        if (current !== lastLocalDate) {
          lastLocalDate = current;
          void runRewardSync(false);
        }
      };
      const interval = window.setInterval(check, 60_000);
      window.addEventListener('focus', check);
      document.addEventListener('visibilitychange', check);
      return () => {
        window.clearInterval(interval);
        window.removeEventListener('focus', check);
        document.removeEventListener('visibilitychange', check);
      };
    }

    const checkDate = () => {
      const current = getLocalDateKey();
      setTodayKey((prev) => (prev === current ? prev : current));
    };
    const interval = window.setInterval(checkDate, 60_000);
    window.addEventListener('focus', checkDate);
    document.addEventListener('visibilitychange', checkDate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkDate);
      document.removeEventListener('visibilitychange', checkDate);
    };
  }, [cloudMode, runRewardSync]);

  const levelInfo = useMemo(() => getLevelInfo(state.forest.xp), [state.forest.xp]);

  // -------------------------------------------------------------------------
  // Settings, reset, import & XP helper
  // -------------------------------------------------------------------------

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      void executeCommand({ type: 'settings/update', payload: { patch } });
    },
    [executeCommand]
  );

  const resetWorkspaceData = useCallback(() => {
    const requestId = makeRequestId();
    if (!cloudMode) {
      void defaultLocalRepository.clear();
      const outcome = applyWorkspaceCommand(
        stateRef.current,
        { type: 'workspace/reset-clean', payload: {} },
        createCommandContext(requestId, { todayKey: todayKeyRef.current, nowMs: Date.now() })
      );
      if (outcome.rejected) {
        pushToast(outcome.rejected.message, 'blush');
        return;
      }
      stateRef.current = outcome.state;
      setState(outcome.state);
      for (const toast of outcome.toasts) pushToast(toast.message, toast.tone);
      return;
    }

    const outcome = applyWorkspaceCommand(
      stateRef.current,
      { type: 'workspace/reset-clean', payload: {} },
      createCommandContext(requestId, { todayKey: todayKeyRef.current, nowMs: Date.now() })
    );
    if (outcome.rejected) {
      pushToast(outcome.rejected.message, 'blush');
      return;
    }
    stateRef.current = outcome.state;
    setState(outcome.state);
    enqueueOperation({
      kind: 'reset',
      requestId,
      epoch: epochRef.current,
    });
  }, [cloudMode, enqueueOperation, pushToast]);

  const importUniverseState = useCallback(
    (jsonText: string): ImportValidationResult => {
      const result = cloudMode
        ? validateImportJson(jsonText, () => createCleanUniverseState(), {
            migrationDate: todayKeyRef.current,
            nowIso: new Date().toISOString(),
          })
        : validateImportJson(jsonText, () => createCleanUniverseState());

      if (!result.ok || !result.state) {
        pushToast(result.errors[0] ?? 'Backup validation failed.', 'blush');
        return result;
      }

      if (!cloudMode) {
        const reconciled = reconcileAllRewards(result.state, todayKeyRef.current, Date.now()).state;
        stateRef.current = reconciled;
        setState(reconciled);
        pushToast('Backup restored successfully.', 'sage');
        return { ...result, state: reconciled };
      }

      const futureClaimDate = findFutureDatedRewardClaim(result.state, todayKeyRef.current);
      if (futureClaimDate) {
        const message = `Backup contains future-dated reward data (${futureClaimDate} is after server date ${todayKeyRef.current}).`;
        pushToast(message, 'blush');
        return {
          ...result,
          ok: false,
          state: undefined,
          errors: [message, ...result.errors],
        };
      }

      const requestId = makeRequestId();
      const reconciled = reconcileAllRewards(result.state, todayKeyRef.current, Date.now()).state;
      stateRef.current = reconciled;
      setState(reconciled);
      enqueueOperation({
        kind: 'import',
        requestId,
        jsonText,
        epoch: epochRef.current,
      });
      return { ...result, state: reconciled };
    },
    [cloudMode, enqueueOperation, pushToast]
  );

  const awardXpOnce = useCallback(
    (sourceKey: string, label: string, xp: number): boolean => {
      const outcome = executeCommand<{ awarded?: boolean }>({
        type: 'xp/award-once',
        payload: { sourceKey, label, xp },
      });
      return Boolean(outcome.result?.awarded);
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Habits
  // -------------------------------------------------------------------------

  const setHabitProgress = useCallback(
    (habitId: string, value: number, dateKey?: string) => {
      void executeCommand({ type: 'habit/set-progress', payload: { habitId, value, dateKey } });
    },
    [executeCommand]
  );

  const toggleHabitComplete = useCallback(
    (habitId: string, dateKey?: string) => {
      void executeCommand({ type: 'habit/toggle-complete', payload: { habitId, dateKey } });
    },
    [executeCommand]
  );

  const toggleHabitRestDay = useCallback(
    (habitId: string, dateKey?: string) => {
      void executeCommand({ type: 'habit/toggle-rest-day', payload: { habitId, dateKey } });
    },
    [executeCommand]
  );

  const toggleHabitPaused = useCallback(
    (habitId: string) => {
      void executeCommand({ type: 'habit/toggle-paused', payload: { habitId } });
    },
    [executeCommand]
  );

  const archiveHabit = useCallback(
    (habitId: string) => {
      void executeCommand({ type: 'habit/archive', payload: { habitId } });
    },
    [executeCommand]
  );

  const deleteHabit = useCallback(
    (habitId: string) => {
      void executeCommand({ type: 'habit/delete', payload: { habitId } });
    },
    [executeCommand]
  );

  const saveHabit = useCallback(
    (habit: Omit<Habit, 'id' | 'history' | 'restDates' | 'createdAt'> & { id?: string }) => {
      void executeCommand({ type: 'habit/save', payload: { habit } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Planner, Calendar & Focus
  // -------------------------------------------------------------------------

  const saveTask = useCallback(
    (task: Omit<TaskItem, 'id'> & { id?: string }) => {
      void executeCommand({ type: 'task/save', payload: { task } });
    },
    [executeCommand]
  );

  const toggleTaskComplete = useCallback(
    (taskId: string) => {
      void executeCommand({ type: 'task/toggle-complete', payload: { taskId } });
    },
    [executeCommand]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      void executeCommand({ type: 'task/delete', payload: { taskId } });
    },
    [executeCommand]
  );

  const saveEvent = useCallback(
    (event: Omit<CalendarEvent, 'id'> & { id?: string }) => {
      void executeCommand({ type: 'event/save', payload: { event } });
    },
    [executeCommand]
  );

  const deleteEvent = useCallback(
    (eventId: string) => {
      void executeCommand({ type: 'event/delete', payload: { eventId } });
    },
    [executeCommand]
  );

  const logFocusSession = useCallback(() => {
    void executeCommand({ type: 'focus/log-quick', payload: {} });
  }, [executeCommand]);

  const updateActiveTimer = useCallback(
    (updater: (prev: ActiveTimerState) => ActiveTimerState) => {
      const prev = stateRef.current;
      const current = prev.activeTimer ?? createIdleTimer();
      const nextTimer = updater(current);
      void executeCommand({ type: 'timer/set', payload: { timer: nextTimer } });
    },
    [executeCommand]
  );

  const completeAndSaveFocusSession = useCallback(
    (notes?: string): FocusSession | null => {
      const outcome = executeCommand<{ session?: FocusSession | null }>({
        type: 'focus/complete-timer',
        payload: notes !== undefined ? { notes } : {},
      });
      return outcome.result?.session ?? null;
    },
    [executeCommand]
  );

  const discardActiveTimer = useCallback(() => {
    void executeCommand({ type: 'timer/discard', payload: {} });
  }, [executeCommand]);

  const deleteFocusSession = useCallback(
    (id: string) => {
      void executeCommand({ type: 'focus/delete', payload: { id } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Health
  // -------------------------------------------------------------------------

  const pourWaterGlass = useCallback(
    (ml?: number) => {
      void executeCommand({ type: 'water/pour', payload: ml !== undefined ? { ml } : {} });
    },
    [executeCommand]
  );

  const removeLastWaterGlass = useCallback(() => {
    void executeCommand({ type: 'water/remove-last', payload: {} });
  }, [executeCommand]);

  const setWaterSettings = useCallback(
    (mlPerGlass: number, goalGlasses: number) => {
      void executeCommand({ type: 'water/settings', payload: { mlPerGlass, goalGlasses } });
    },
    [executeCommand]
  );

  const logSleep = useCallback(
    (entry: Omit<SleepEntry, 'id' | 'durationHours'> & { id?: string }) => {
      void executeCommand({ type: 'sleep/log', payload: { entry } });
    },
    [executeCommand]
  );

  const addWorkout = useCallback(
    (entry: Omit<WorkoutEntry, 'id'>) => {
      void executeCommand({ type: 'workout/add', payload: { entry } });
    },
    [executeCommand]
  );

  const deleteWorkout = useCallback(
    (id: string) => {
      void executeCommand({ type: 'workout/delete', payload: { id } });
    },
    [executeCommand]
  );

  const addBodyMetric = useCallback(
    (weightKg: number, waistCm?: number, restingHr?: number, notes?: string) => {
      void executeCommand({
        type: 'body-metric/add',
        payload: { weightKg, waistCm, restingHr, notes },
      });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Journal & Diary
  // -------------------------------------------------------------------------

  const saveJournalEntry = useCallback(
    (entry: Omit<JournalEntry, 'id' | 'createdAt'> & { id?: string }) => {
      void executeCommand({ type: 'journal/save', payload: { entry } });
    },
    [executeCommand]
  );

  const deleteJournalEntry = useCallback(
    (id: string) => {
      void executeCommand({ type: 'journal/delete', payload: { id } });
    },
    [executeCommand]
  );

  const saveJournalDraft = useCallback(
    (draft: JournalDraft | null) => {
      void executeCommand({ type: 'journal/save-draft', payload: { draft } });
    },
    [executeCommand]
  );

  const saveDiaryPage = useCallback(
    (dateKey: string, content: string) => {
      void executeCommand({ type: 'diary/save', payload: { dateKey, content } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Goals
  // -------------------------------------------------------------------------

  const saveGoal = useCallback(
    (goal: Omit<Goal, 'id'> & { id?: string }) => {
      void executeCommand({ type: 'goal/save', payload: { goal } });
    },
    [executeCommand]
  );

  const toggleGoalMilestone = useCallback(
    (goalId: string, milestoneId: string) => {
      void executeCommand({
        type: 'goal/toggle-milestone',
        payload: { goalId, milestoneId },
      });
    },
    [executeCommand]
  );

  const toggleGoalChecklistItem = useCallback(
    (goalId: string, itemId: string) => {
      void executeCommand({
        type: 'goal/toggle-checklist-item',
        payload: { goalId, itemId },
      });
    },
    [executeCommand]
  );

  const toggleGoalCompleted = useCallback(
    (goalId: string) => {
      void executeCommand({ type: 'goal/toggle-completed', payload: { goalId } });
    },
    [executeCommand]
  );

  const archiveGoal = useCallback(
    (goalId: string) => {
      void executeCommand({ type: 'goal/archive', payload: { goalId } });
    },
    [executeCommand]
  );

  const deleteGoal = useCallback(
    (id: string) => {
      void executeCommand({ type: 'goal/delete', payload: { id } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Vision & Forest
  // -------------------------------------------------------------------------

  const saveVisionItem = useCallback(
    (item: Omit<VisionItem, 'id' | 'createdAt'> & { id?: string }) => {
      void executeCommand({ type: 'vision/save', payload: { item } });
    },
    [executeCommand]
  );

  const toggleVisionCompleted = useCallback(
    (id: string) => {
      void executeCommand({ type: 'vision/toggle-completed', payload: { id } });
    },
    [executeCommand]
  );

  const deleteVisionItem = useCallback(
    (id: string) => {
      void executeCommand({ type: 'vision/delete', payload: { id } });
    },
    [executeCommand]
  );

  const toggleDecorationPlaced = useCallback(
    (id: string) => {
      void executeCommand({ type: 'forest/toggle-decoration', payload: { id } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Finance
  // -------------------------------------------------------------------------

  const saveTransaction = useCallback(
    (tx: Omit<Transaction, 'id'> & { id?: string }) => {
      void executeCommand({ type: 'finance/save-transaction', payload: { tx } });
    },
    [executeCommand]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      void executeCommand({ type: 'finance/delete-transaction', payload: { id } });
    },
    [executeCommand]
  );

  const updateBudgetLimit = useCallback(
    (id: string, monthlyLimitBdt: number) => {
      void executeCommand({
        type: 'finance/update-budget',
        payload: { id, monthlyLimitBdt },
      });
    },
    [executeCommand]
  );

  const contributeSavings = useCallback(
    (id: string, deltaBdt: number) => {
      void executeCommand({ type: 'finance/contribute-savings', payload: { id, deltaBdt } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Learning
  // -------------------------------------------------------------------------

  const updateBookPages = useCallback(
    (id: string, pagesRead: number) => {
      void executeCommand({ type: 'learning/update-book-pages', payload: { id, pagesRead } });
    },
    [executeCommand]
  );

  const addBook = useCallback(
    (book: Omit<BookItem, 'id'>) => {
      void executeCommand({ type: 'learning/add-book', payload: { book } });
    },
    [executeCommand]
  );

  const deleteBook = useCallback(
    (id: string) => {
      void executeCommand({ type: 'learning/delete-book', payload: { id } });
    },
    [executeCommand]
  );

  const advanceCourseLesson = useCallback(
    (id: string) => {
      void executeCommand({ type: 'learning/advance-lesson', payload: { id } });
    },
    [executeCommand]
  );

  const addStudySession = useCallback(
    (topic: string, durationMinutes: number) => {
      void executeCommand({
        type: 'learning/add-study-session',
        payload: { topic, durationMinutes },
      });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Career
  // -------------------------------------------------------------------------

  const toggleCareerGoal = useCallback(
    (id: string) => {
      void executeCommand({ type: 'career/toggle-goal', payload: { id } });
    },
    [executeCommand]
  );

  const toggleProjectMilestone = useCallback(
    (projectId: string, milestoneId: string) => {
      void executeCommand({
        type: 'career/toggle-project-milestone',
        payload: { projectId, milestoneId },
      });
    },
    [executeCommand]
  );

  const addCareerProject = useCallback(
    (project: Omit<CareerProject, 'id'>) => {
      void executeCommand({ type: 'career/add-project', payload: { project } });
    },
    [executeCommand]
  );

  const saveJobApplication = useCallback(
    (app: Omit<JobApplication, 'id'> & { id?: string }) => {
      void executeCommand({ type: 'career/save-job-application', payload: { app } });
    },
    [executeCommand]
  );

  const deleteJobApplication = useCallback(
    (id: string) => {
      void executeCommand({ type: 'career/delete-job-application', payload: { id } });
    },
    [executeCommand]
  );

  const updateInterviewNotes = useCallback(
    (notes: string) => {
      void executeCommand({ type: 'career/update-interview-notes', payload: { notes } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Peace & Namaj Tracker
  // -------------------------------------------------------------------------

  const logPeaceSession = useCallback(
    (kind: PeaceSession['kind'], durationMinutes: number, notes?: string) => {
      void executeCommand({
        type: 'peace/log-session',
        payload: { kind, durationMinutes, notes },
      });
    },
    [executeCommand]
  );

  const togglePrayer = useCallback(
    (dateKey: string, prayer: PrayerName) => {
      void executeCommand({ type: 'prayer/toggle', payload: { dateKey, prayer } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Activity Target System
  // -------------------------------------------------------------------------

  const saveActivityTarget = useCallback(
    (input: {
      id?: string;
      name: string;
      dailyTargetMinutes: number;
      enabled?: boolean;
      tone?: ActivityTone;
      focusCategory?: string;
      supportsManualLog?: boolean;
      archived?: boolean;
    }) => {
      void executeCommand({ type: 'activity/save-target', payload: { input } });
    },
    [executeCommand]
  );

  const toggleActivityTargetEnabled = useCallback(
    (id: string) => {
      void executeCommand({ type: 'activity/toggle-enabled', payload: { id } });
    },
    [executeCommand]
  );

  const archiveActivityTarget = useCallback(
    (id: string) => {
      void executeCommand({ type: 'activity/archive-target', payload: { id } });
    },
    [executeCommand]
  );

  const reorderActivityTargets = useCallback(
    (orderedIds: string[]) => {
      void executeCommand({ type: 'activity/reorder', payload: { orderedIds } });
    },
    [executeCommand]
  );

  const addManualActivityLog = useCallback(
    (activityId: string, dateKey: string, durationMinutes: number, note?: string) => {
      void executeCommand({
        type: 'activity/add-manual-log',
        payload: { activityId, dateKey, durationMinutes, note },
      });
    },
    [executeCommand]
  );

  const deleteManualActivityLog = useCallback(
    (id: string) => {
      void executeCommand({ type: 'activity/delete-manual-log', payload: { id } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // Memories
  // -------------------------------------------------------------------------

  const saveMemory = useCallback(
    (memory: Omit<MemoryItem, 'id'> & { id?: string }) => {
      void executeCommand({ type: 'memory/save', payload: { memory } });
    },
    [executeCommand]
  );

  const deleteMemory = useCallback(
    (id: string) => {
      void executeCommand({ type: 'memory/delete', payload: { id } });
    },
    [executeCommand]
  );

  // -------------------------------------------------------------------------
  // My Garden (Cozy Fantasy Game)
  // -------------------------------------------------------------------------

  const syncGardenRewardsAndProgression = useCallback(() => {
    void runRewardSync(true);
  }, [runRewardSync]);

  const purchaseGardenItem = useCallback(
    (itemId: string, quantity: number = 1): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/purchase',
        payload: { itemId, quantity },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const refundGardenItem = useCallback(
    (itemId: string, quantity: number = 1): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/refund',
        payload: { itemId, quantity },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const plantGardenSeed = useCallback(
    (itemId: string, originX: number, originY: number): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/plant',
        payload: { itemId, originX, originY },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const collectGardenCrop = useCallback(
    (cropId: string): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/collect',
        payload: { cropId },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const collectAllGardenCrops = useCallback((): boolean => {
    const outcome = executeCommand<{ ok?: boolean }>({
      type: 'garden/collect-all',
      payload: {},
    });
    return Boolean(outcome.result?.ok);
  }, [executeCommand]);

  const uprootGardenCrop = useCallback(
    (cropId: string) => {
      void executeCommand({ type: 'garden/uproot', payload: { cropId } });
    },
    [executeCommand]
  );

  const placeGardenObject = useCallback(
    (itemId: string, originX: number, originY: number): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/place',
        payload: { itemId, originX, originY },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const moveGardenObject = useCallback(
    (objectId: string, originX: number, originY: number): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/move',
        payload: { objectId, originX, originY },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const pickupGardenObject = useCallback(
    (objectId: string): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/pickup',
        payload: { objectId },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const unlockGardenRegion = useCallback(
    (regionId: GardenRegionId): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/unlock-region',
        payload: { regionId },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const claimGardenQuest = useCallback(
    (questId: string): boolean => {
      const outcome = executeCommand<{ ok?: boolean }>({
        type: 'garden/claim-quest',
        payload: { questId },
      });
      return Boolean(outcome.result?.ok);
    },
    [executeCommand]
  );

  const updateGardenSettings = useCallback(
    (patch: Partial<Pick<GardenState, 'seasonOverride' | 'ambientEnabled'>>) => {
      void executeCommand({ type: 'garden/update-settings', payload: { patch } });
    },
    [executeCommand]
  );

  const value: UniverseContextValue = {
    state,
    route,
    setRoute,
    todayKey,
    toasts,
    pushToast,
    dismissToast,
    levelInfo,
    persistenceStatus,
    lastSavedAt,
    persistenceError,
    migrationAborted,
    migrationError,
    storageMode,
    revision,
    updateSettings,
    resetWorkspaceData,
    importUniverseState,
    awardXpOnce,
    setHabitProgress,
    toggleHabitComplete,
    toggleHabitRestDay,
    toggleHabitPaused,
    archiveHabit,
    deleteHabit,
    saveHabit,
    saveTask,
    toggleTaskComplete,
    deleteTask,
    saveEvent,
    deleteEvent,
    logFocusSession,
    updateActiveTimer,
    completeAndSaveFocusSession,
    discardActiveTimer,
    deleteFocusSession,
    pourWaterGlass,
    removeLastWaterGlass,
    setWaterSettings,
    logSleep,
    addWorkout,
    deleteWorkout,
    addBodyMetric,
    saveJournalEntry,
    deleteJournalEntry,
    saveJournalDraft,
    saveDiaryPage,
    saveGoal,
    toggleGoalMilestone,
    toggleGoalChecklistItem,
    toggleGoalCompleted,
    archiveGoal,
    deleteGoal,
    saveVisionItem,
    toggleVisionCompleted,
    deleteVisionItem,
    toggleDecorationPlaced,
    saveTransaction,
    deleteTransaction,
    updateBudgetLimit,
    contributeSavings,
    updateBookPages,
    addBook,
    deleteBook,
    advanceCourseLesson,
    addStudySession,
    toggleCareerGoal,
    toggleProjectMilestone,
    addCareerProject,
    saveJobApplication,
    deleteJobApplication,
    updateInterviewNotes,
    logPeaceSession,
    togglePrayer,
    saveActivityTarget,
    toggleActivityTargetEnabled,
    archiveActivityTarget,
    reorderActivityTargets,
    addManualActivityLog,
    deleteManualActivityLog,
    saveMemory,
    deleteMemory,
    syncGardenRewardsAndProgression,
    purchaseGardenItem,
    refundGardenItem,
    plantGardenSeed,
    collectGardenCrop,
    collectAllGardenCrops,
    uprootGardenCrop,
    placeGardenObject,
    moveGardenObject,
    pickupGardenObject,
    unlockGardenRegion,
    claimGardenQuest,
    updateGardenSettings,
  };

  return <UniverseContext.Provider value={value}>{children}</UniverseContext.Provider>;
}

export function useUniverse(): UniverseContextValue {
  const ctx = useContext(UniverseContext);
  if (!ctx) throw new Error('useUniverse must be used inside UniverseProvider');
  return ctx;
}
