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
  ManualActivityLog,
  MemoryItem,
  PeaceSession,
  PersistenceStatus,
  PlantedCrop,
  PlacedObject,
  PrayerName,
  RewardEntry,
  RouteId,
  SleepEntry,
  TaskItem,
  Transaction,
  UniverseState,
  UserSettings,
  VisionItem,
  WorkoutEntry,
} from '../types/universe';
import { createInitialUniverseState } from '../mockData/initialState';
import { WORKSPACE_STORAGE_KEY, defaultLocalRepository, runWithCrossTabLock } from '../services/repository';
import { validateImportJson, type ImportValidationResult } from '../services/schema';
import { PRAYER_LABELS, PRAYER_XP_REWARD, reconcileAchievements } from '../services/metrics';
import { GARDEN_CATALOG_MAP, GARDEN_REGION_MAP } from '../services/gardenCatalog';
import {
  appendGardenTransaction,
  claimEligibleActivityCoins,
  evaluateGardenQuests,
  getGardenLevelInfo,
  getPlantGrowthInfo,
  hasCollision,
  isFootprintUnlocked,
  purchaseGardenItemPure,
  reconcileGardenProgression,
  refundGardenItemPure,
} from '../services/gardenEngine';
import { buildFocusSessionFromTimer, createIdleTimer } from '../services/timer';
import { getLocalDateKey, getLevelInfo, calculateSleepDurationHours } from '../services/calculations';

export interface ToastMessage {
  id: string;
  message: string;
  tone?: 'sage' | 'honey' | 'blush';
}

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

  // Settings & backup
  updateSettings: (patch: Partial<UserSettings>) => void;
  resetDemoData: () => void;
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
  uprootGardenCrop: (cropId: string) => void;
  placeGardenObject: (itemId: string, originX: number, originY: number) => boolean;
  moveGardenObject: (objectId: string, originX: number, originY: number) => boolean;
  pickupGardenObject: (objectId: string) => boolean;
  unlockGardenRegion: (regionId: GardenRegionId) => boolean;
  claimGardenQuest: (questId: string) => boolean;
  updateGardenSettings: (patch: Partial<Pick<GardenState, 'seasonOverride' | 'ambientEnabled'>>) => void;
}

const VALID_ROUTES: RouteId[] = [
  'home', 'garden', 'planner', 'health', 'journal', 'goals', 'vision', 'forest',
  'finance', 'learning', 'career', 'peace', 'memories', 'growth', 'calendar', 'settings',
];

function getInitialRoute(): RouteId {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash.replace(/^#\/?/, '').trim() as RouteId;
  return VALID_ROUTES.includes(hash) ? hash : 'home';
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Keeps all achievement sourceKeys permanently so duplicate XP can never occur after eviction. */
function trimRewardHistory(rewards: RewardEntry[], limit = 500): RewardEntry[] {
  const permanent = rewards.filter((r) => r.sourceKey.startsWith('ach-'));
  const other = rewards.filter((r) => !r.sourceKey.startsWith('ach-')).slice(0, limit);
  return [...permanent, ...other];
}

const UniverseContext = createContext<UniverseContextValue | null>(null);

export function UniverseProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<UniverseState>(() => {
    const loaded = defaultLocalRepository.load(createInitialUniverseState);
    return reconcileAchievements(loaded, getLocalDateKey()).state;
  });
  const stateRef = useRef<UniverseState>(state);
  const skipNextPersistRef = useRef(false);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const [route, setRouteState] = useState<RouteId>(getInitialRoute);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(() => state.lastUpdated ?? null);
  const [persistenceError, setPersistenceError] = useState<string | null>(
    () => defaultLocalRepository.getMigrationError()
  );
  const [migrationAborted, setMigrationAborted] = useState<boolean>(
    () => defaultLocalRepository.isMigrationAborted()
  );
  const [migrationError, setMigrationError] = useState<string | null>(
    () => defaultLocalRepository.getMigrationError()
  );
  const [todayKey, setTodayKey] = useState<string>(() => getLocalDateKey());

  // Roll over todayKey cleanly if the tab stays open past local midnight
  useEffect(() => {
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

  // Subscribe to truthful persistence status from LocalRepository
  useEffect(() => {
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
  }, []);

  // Cross-tab synchronization: prevent duplicate active timers and stale overwrites
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== WORKSPACE_STORAGE_KEY || !e.newValue) return;
      try {
        const res = validateImportJson(e.newValue, createInitialUniverseState);
        if (res.ok && res.state) {
          const synced = reconcileAchievements(res.state, getLocalDateKey()).state;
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
  }, []);

  // Persist sequentially to LocalRepository on every state update (except external cross-tab sync)
  useEffect(() => {
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    void defaultLocalRepository.save(state);
  }, [state]);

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

  const applyWithAchievements = useCallback(
    (next: UniverseState): UniverseState => {
      const result = reconcileAchievements(next, todayKey);
      if (result.newlyUnlocked.length > 0) {
        const first = result.newlyUnlocked[0];
        window.setTimeout(() => {
          pushToast(`Achievement unlocked: ${first.title} (+${first.xpBonus} XP)`, 'honey');
        }, 80);
      }
      return result.state;
    },
    [pushToast, todayKey]
  );

  const awardXpOnce = useCallback((sourceKey: string, label: string, xp: number): boolean => {
    const prev = stateRef.current;
    if (prev.forest.rewardHistory.some((r) => r.sourceKey === sourceKey)) {
      return false;
    }
    const next: UniverseState = {
      ...prev,
      forest: {
        ...prev.forest,
        xp: prev.forest.xp + xp,
        rewardHistory: trimRewardHistory([
          { id: makeId('rew'), date: getLocalDateKey(), sourceKey, label, xp },
          ...prev.forest.rewardHistory,
        ]),
      },
    };
    stateRef.current = next;
    setState(next);
    return true;
  }, []);

  const levelInfo = useMemo(() => getLevelInfo(state.forest.xp), [state.forest.xp]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
        notifications: patch.notifications
          ? { ...prev.settings.notifications, ...patch.notifications }
          : prev.settings.notifications,
      },
    }));
  }, []);

  const resetDemoData = useCallback(() => {
    void defaultLocalRepository.clear();
    setState(createInitialUniverseState());
    pushToast('Demo sanctuary restored.', 'sage');
  }, [pushToast]);

  const importUniverseState = useCallback(
    (jsonText: string): ImportValidationResult => {
      const result = validateImportJson(jsonText, createInitialUniverseState);
      if (result.ok && result.state) {
        const reconciled = reconcileAchievements(result.state, todayKey).state;
        setState(reconciled);
        pushToast('Backup restored successfully.', 'sage');
      } else {
        pushToast(result.errors[0] ?? 'Backup validation failed.', 'blush');
      }
      return result;
    },
    [pushToast, todayKey]
  );

  // --- Habits ---
  const setHabitProgress = useCallback(
    (habitId: string, value: number, dateKey: string = todayKey) => {
      const prev = stateRef.current;
      const habit = prev.habits.find((h) => h.id === habitId);
      if (!habit) return;
      const clamped = Math.max(0, Math.round(value));
      const wasDone = (habit.history[dateKey] ?? 0) >= habit.target;
      const isDone = clamped >= habit.target;
      const sourceKey = `habit-${habitId}-${dateKey}`;
      const existingReward = prev.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);

      let toastMsg: string | null = null;
      let toastTone: ToastMessage['tone'] = 'sage';
      let nextForest = prev.forest;
      if (!wasDone && isDone && !existingReward) {
        nextForest = {
          ...prev.forest,
          xp: prev.forest.xp + habit.xpReward,
          rewardHistory: trimRewardHistory([
            { id: makeId('rew'), date: dateKey, sourceKey, label: `${habit.name} bloomed`, xp: habit.xpReward },
            ...prev.forest.rewardHistory,
          ]),
        };
        toastMsg = `${habit.name} bloomed (+${habit.xpReward} XP)`;
        toastTone = 'sage';
      } else if (wasDone && !isDone && existingReward) {
        // Honest XP reconciliation on undo: remove the reward entry and refund its exact XP
        nextForest = {
          ...prev.forest,
          xp: Math.max(0, prev.forest.xp - existingReward.xp),
          rewardHistory: prev.forest.rewardHistory.filter((r) => r.sourceKey !== sourceKey),
        };
        toastMsg = `${habit.name} undone (-${existingReward.xp} XP reconciled)`;
        toastTone = 'honey';
      }

      const updated: UniverseState = {
        ...prev,
        forest: nextForest,
        habits: prev.habits.map((h) =>
          h.id === habitId
            ? {
                ...h,
                restDates: h.restDates.filter((d) => d !== dateKey),
                history: { ...h.history, [dateKey]: clamped },
              }
            : h
        ),
      };
      const next = applyWithAchievements(updated);
      stateRef.current = next;
      setState(next);
      if (toastMsg) pushToast(toastMsg, toastTone);
    },
    [applyWithAchievements, pushToast, todayKey]
  );

  const toggleHabitComplete = useCallback(
    (habitId: string, dateKey: string = todayKey) => {
      const habit = state.habits.find((h) => h.id === habitId);
      if (!habit) return;
      const done = (habit.history[dateKey] ?? 0) >= habit.target;
      setHabitProgress(habitId, done ? 0 : habit.target, dateKey);
    },
    [setHabitProgress, state.habits, todayKey]
  );

  const toggleHabitRestDay = useCallback(
    (habitId: string, dateKey: string = todayKey) => {
      setState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          const isRest = h.restDates.includes(dateKey);
          return {
            ...h,
            restDates: isRest ? h.restDates.filter((d) => d !== dateKey) : [...h.restDates, dateKey],
          };
        }),
      }));
      pushToast('Rest day updated gently — no penalty.', 'lavender' as ToastMessage['tone']);
    },
    [pushToast, todayKey]
  );

  const toggleHabitPaused = useCallback((habitId: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === habitId ? { ...h, paused: !h.paused } : h)),
    }));
  }, []);

  const archiveHabit = useCallback((habitId: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === habitId ? { ...h, archived: !h.archived } : h)),
    }));
    pushToast('Habit archive updated.', 'honey');
  }, [pushToast]);

  const deleteHabit = useCallback((habitId: string) => {
    setState((prev) => {
      const next: UniverseState = {
        ...prev,
        habits: prev.habits.filter((h) => h.id !== habitId),
        goals: prev.goals.map((g) =>
          g.linkedHabitIds.includes(habitId)
            ? { ...g, linkedHabitIds: g.linkedHabitIds.filter((id) => id !== habitId) }
            : g
        ),
      };
      stateRef.current = next;
      return next;
    });
    pushToast('Habit removed from your garden.', 'blush');
  }, [pushToast]);

  const saveHabit = useCallback(
    (input: Omit<Habit, 'id' | 'history' | 'restDates' | 'createdAt'> & { id?: string }) => {
      setState((prev) => {
        if (input.id) {
          return {
            ...prev,
            habits: prev.habits.map((h) => (h.id === input.id ? { ...h, ...input } : h)),
          };
        }
        const created: Habit = {
          ...input,
          id: makeId('h'),
          history: {},
          restDates: [],
          createdAt: todayKey,
        };
        return { ...prev, habits: [...prev.habits, created] };
      });
      pushToast(input.id ? 'Habit updated.' : 'New blossom planted in your garden.', 'sage');
    },
    [pushToast, todayKey]
  );

  // --- Tasks & Events ---
  const saveTask = useCallback((task: Omit<TaskItem, 'id'> & { id?: string }) => {
    setState((prev) => {
      if (task.id) {
        return { ...prev, tasks: prev.tasks.map((t) => (t.id === task.id ? { ...t, ...task } : t)) };
      }
      return { ...prev, tasks: [{ ...task, id: makeId('t') }, ...prev.tasks] };
    });
    pushToast(task.id ? 'Task updated.' : 'Task added to your planner.', 'sage');
  }, [pushToast]);

  const toggleTaskComplete = useCallback((taskId: string) => {
    const prev = stateRef.current;
    const target = prev.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextDone = !target.completed;
    const sourceKey = `task-${taskId}`;
    const existingReward = prev.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);

    let nextForest = prev.forest;
    let toastMsg: string | null = null;
    let toastTone: ToastMessage['tone'] = 'sage';
    if (nextDone && !existingReward) {
      nextForest = {
        ...prev.forest,
        xp: prev.forest.xp + 15,
        rewardHistory: trimRewardHistory([
          { id: makeId('rew'), date: todayKey, sourceKey, label: `Task completed: ${target.title}`, xp: 15 },
          ...prev.forest.rewardHistory,
        ]),
      };
      toastMsg = 'Task completed (+15 XP)';
      toastTone = 'sage';
    } else if (!nextDone && existingReward) {
      nextForest = {
        ...prev.forest,
        xp: Math.max(0, prev.forest.xp - existingReward.xp),
        rewardHistory: prev.forest.rewardHistory.filter((r) => r.sourceKey !== sourceKey),
      };
      toastMsg = `Task reopened (-${existingReward.xp} XP reconciled)`;
      toastTone = 'honey';
    }

    const updated: UniverseState = {
      ...prev,
      forest: nextForest,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: nextDone } : t)),
    };
    const next = applyWithAchievements(updated);
    stateRef.current = next;
    setState(next);
    if (toastMsg) pushToast(toastMsg, toastTone);
  }, [applyWithAchievements, pushToast, todayKey]);

  const deleteTask = useCallback((taskId: string) => {
    const prev = stateRef.current;
    const next: UniverseState = {
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
      goals: prev.goals.map((g) =>
        g.linkedTaskIds.includes(taskId)
          ? { ...g, linkedTaskIds: g.linkedTaskIds.filter((id) => id !== taskId) }
          : g
      ),
      activeTimer:
        prev.activeTimer?.linkedTaskId === taskId
          ? { ...prev.activeTimer, linkedTaskId: undefined }
          : prev.activeTimer,
    };
    stateRef.current = next;
    setState(next);
    pushToast('Task removed.', 'blush');
  }, [pushToast]);

  const saveEvent = useCallback((event: Omit<CalendarEvent, 'id'> & { id?: string }) => {
    setState((prev) => {
      if (event.id) {
        return { ...prev, events: prev.events.map((e) => (e.id === event.id ? { ...e, ...event } : e)) };
      }
      return { ...prev, events: [...prev.events, { ...event, id: makeId('e') }] };
    });
    pushToast(event.id ? 'Event updated.' : 'Event added to your calendar.', 'sage');
  }, [pushToast]);

  const deleteEvent = useCallback((eventId: string) => {
    setState((prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== eventId) }));
    pushToast('Event removed.', 'blush');
  }, [pushToast]);

  const logFocusSession = useCallback(() => {
    const nowMs = Date.now();
    const session: FocusSession = {
      id: makeId('fs'),
      dedupKey: `quick-${nowMs}`,
      date: todayKey,
      startedAt: new Date(nowMs - 25 * 60_000).toISOString(),
      endedAt: new Date(nowMs).toISOString(),
      mode: 'pomodoro',
      category: 'Deep Work',
      label: 'Focus block',
      focusedSeconds: 25 * 60,
    };
    setState((prev) =>
      applyWithAchievements({
        ...prev,
        focusSessions: [session, ...prev.focusSessions],
        focusSessionsCompleted: prev.focusSessionsCompleted + 1,
        forest: {
          ...prev.forest,
          xp: prev.forest.xp + 25,
          rewardHistory: trimRewardHistory([
            { id: makeId('rew'), date: todayKey, sourceKey: `focus-${session.id}`, label: 'Focus block completed', xp: 25 },
            ...prev.forest.rewardHistory,
          ]),
        },
      })
    );
    pushToast('Focus session complete (+25 XP)', 'honey');
  }, [applyWithAchievements, pushToast, todayKey]);

  const updateActiveTimer = useCallback(
    (updater: (prev: ActiveTimerState) => ActiveTimerState) => {
      const prev = stateRef.current;
      const current = prev.activeTimer ?? createIdleTimer();
      const nextTimer = updater(current);
      const next: UniverseState = { ...prev, activeTimer: nextTimer };
      stateRef.current = next;
      setState(next);
    },
    []
  );

  const completeAndSaveFocusSession = useCallback(
    (notes?: string): FocusSession | null => {
      const prev = stateRef.current;
      if (!prev.activeTimer) {
        pushToast('Focus at least 5 seconds before saving a session.', 'honey');
        return null;
      }
      const session = buildFocusSessionFromTimer(prev.activeTimer, Date.now(), notes);
      if (!session) {
        pushToast('Focus at least 5 seconds before saving a session.', 'honey');
        return null;
      }

      const isDup = prev.focusSessions.some(
        (s) => s.id === session.id || (session.dedupKey && s.dedupKey === session.dedupKey)
      );
      if (isDup) {
        const cleared: UniverseState = { ...prev, activeTimer: null };
        stateRef.current = cleared;
        setState(cleared);
        pushToast('This focus session was already saved.', 'honey');
        return null;
      }

      const xpAward = Math.min(60, Math.max(10, Math.round(session.focusedSeconds / 60)));
      const addedMinutes = Math.max(1, Math.round(session.focusedSeconds / 60));
      const nextTasks = session.linkedTaskId
        ? prev.tasks.map((t) =>
            t.id === session.linkedTaskId
              ? { ...t, actualMinutes: (t.actualMinutes ?? 0) + addedMinutes }
              : t
          )
        : prev.tasks;

      const updated: UniverseState = {
        ...prev,
        tasks: nextTasks,
        focusSessions: [session, ...prev.focusSessions],
        focusSessionsCompleted: prev.focusSessionsCompleted + 1,
        activeTimer: null,
        forest: {
          ...prev.forest,
          xp: prev.forest.xp + xpAward,
          rewardHistory: trimRewardHistory([
            {
              id: makeId('rew'),
              date: session.date,
              sourceKey: `focus-${session.id}`,
              label: `Focus: ${session.label}`,
              xp: xpAward,
            },
            ...prev.forest.rewardHistory,
          ]),
        },
      };
      const next = applyWithAchievements(updated);
      stateRef.current = next;
      setState(next);
      const mins = Math.max(1, Math.round(session.focusedSeconds / 60));
      pushToast(`Focus session saved (${mins} min).`, 'sage');
      return session;
    },
    [applyWithAchievements, pushToast]
  );

  const discardActiveTimer = useCallback(() => {
    setState((prev) => ({
      ...prev,
      activeTimer: createIdleTimer({
        mode: prev.activeTimer?.mode ?? 'pomodoro',
        focusDurationMinutes: prev.activeTimer?.focusDurationMinutes ?? 25,
        breakDurationMinutes: prev.activeTimer?.breakDurationMinutes ?? 5,
        category: prev.activeTimer?.category ?? 'Deep Work',
      }),
    }));
    pushToast('Timer reset — no session saved.', 'honey');
  }, [pushToast]);

  const deleteFocusSession = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const target = prev.focusSessions.find((s) => s.id === id);
      if (!target) return;
      const nextSessions = prev.focusSessions.filter((s) => s.id !== id);
      const sourceKey = `focus-${id}`;
      const existingReward = prev.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      const minutesToSubtract = Math.max(1, Math.round(target.focusedSeconds / 60));

      const nextTasks = target.linkedTaskId
        ? prev.tasks.map((t) =>
            t.id === target.linkedTaskId
              ? { ...t, actualMinutes: Math.max(0, (t.actualMinutes ?? 0) - minutesToSubtract) }
              : t
          )
        : prev.tasks;

      const nextForest = existingReward
        ? {
            ...prev.forest,
            xp: Math.max(0, prev.forest.xp - existingReward.xp),
            rewardHistory: prev.forest.rewardHistory.filter((r) => r.sourceKey !== sourceKey),
          }
        : prev.forest;

      const next: UniverseState = {
        ...prev,
        tasks: nextTasks,
        forest: nextForest,
        focusSessions: nextSessions,
        focusSessionsCompleted: nextSessions.length,
      };
      stateRef.current = next;
      setState(next);
      pushToast(
        existingReward
          ? `Focus session removed (-${existingReward.xp} XP reconciled).`
          : 'Focus session removed.',
        'blush'
      );
    },
    [pushToast]
  );

  // --- Health ---
  const pourWaterGlass = useCallback((ml?: number) => {
    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    setState((prev) => {
      const existing = prev.waterLogs[todayKey] ?? {
        date: todayKey,
        glasses: 0,
        mlPerGlass: 250,
        goalGlasses: 8,
        entries: [],
      };
      const pourMl = ml ?? existing.mlPerGlass;
      const nextGlasses = existing.glasses + 1;
      const updatedLog = {
        ...existing,
        glasses: nextGlasses,
        entries: [...existing.entries, { id: makeId('w'), time, ml: pourMl }],
      };

      // Sync water habit gently if present
      const nextHabits = prev.habits.map((h) =>
        h.id === 'h-water' ? { ...h, history: { ...h.history, [todayKey]: nextGlasses } } : h
      );

      let nextForest = prev.forest;
      const sourceKey = `water-goal-${todayKey}`;
      if (nextGlasses >= existing.goalGlasses && !prev.forest.rewardHistory.some((r) => r.sourceKey === sourceKey)) {
        nextForest = {
          ...prev.forest,
          xp: prev.forest.xp + 25,
          rewardHistory: trimRewardHistory([
            { id: makeId('rew'), date: todayKey, sourceKey, label: 'Daily hydration goal reached', xp: 25 },
            ...prev.forest.rewardHistory,
          ]),
        };
      }

      return applyWithAchievements({
        ...prev,
        habits: nextHabits,
        forest: nextForest,
        waterLogs: { ...prev.waterLogs, [todayKey]: updatedLog },
      });
    });
    pushToast('Fresh glass poured.', 'sage');
  }, [applyWithAchievements, pushToast, todayKey]);

  const removeLastWaterGlass = useCallback(() => {
    setState((prev) => {
      const existing = prev.waterLogs[todayKey];
      if (!existing || existing.glasses <= 0) return prev;
      const nextGlasses = existing.glasses - 1;
      const sourceKey = `water-goal-${todayKey}`;
      const existingReward = prev.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      const nextForest =
        nextGlasses < existing.goalGlasses && existingReward
          ? {
              ...prev.forest,
              xp: Math.max(0, prev.forest.xp - existingReward.xp),
              rewardHistory: prev.forest.rewardHistory.filter((r) => r.sourceKey !== sourceKey),
            }
          : prev.forest;
      return {
        ...prev,
        forest: nextForest,
        habits: prev.habits.map((h) =>
          h.id === 'h-water' ? { ...h, history: { ...h.history, [todayKey]: nextGlasses } } : h
        ),
        waterLogs: {
          ...prev.waterLogs,
          [todayKey]: {
            ...existing,
            glasses: nextGlasses,
            entries: existing.entries.slice(0, -1),
          },
        },
      };
    });
  }, [todayKey]);

  const setWaterSettings = useCallback((mlPerGlass: number, goalGlasses: number) => {
    setState((prev) => {
      const existing = prev.waterLogs[todayKey] ?? {
        date: todayKey,
        glasses: 0,
        mlPerGlass: 250,
        goalGlasses: 8,
        entries: [],
      };
      return {
        ...prev,
        waterLogs: {
          ...prev.waterLogs,
          [todayKey]: {
            ...existing,
            mlPerGlass: Math.max(100, Math.min(1000, mlPerGlass)),
            goalGlasses: Math.max(1, Math.min(20, goalGlasses)),
          },
        },
      };
    });
    pushToast('Hydration target saved.', 'sage');
  }, [pushToast, todayKey]);

  const logSleep = useCallback((entry: Omit<SleepEntry, 'id' | 'durationHours'> & { id?: string }) => {
    const durationHours = calculateSleepDurationHours(entry.bedtime, entry.wakeTime);
    setState((prev) => {
      const existsIndex = prev.sleepLogs.findIndex((s) => s.date === entry.date || (entry.id && s.id === entry.id));
      const nextEntry: SleepEntry = {
        ...entry,
        id: existsIndex >= 0 ? prev.sleepLogs[existsIndex].id : makeId('sl'),
        durationHours,
      };
      const nextLogs =
        existsIndex >= 0
          ? prev.sleepLogs.map((s, idx) => (idx === existsIndex ? nextEntry : s))
          : [nextEntry, ...prev.sleepLogs].sort((a, b) => b.date.localeCompare(a.date));
      return { ...prev, sleepLogs: nextLogs };
    });
    pushToast('Sleep log saved.', 'sage');
  }, [pushToast]);

  const addWorkout = useCallback((entry: Omit<WorkoutEntry, 'id'>) => {
    setState((prev) => ({
      ...prev,
      workouts: [{ ...entry, id: makeId('wo') }, ...prev.workouts],
    }));
    awardXpOnce(`workout-${entry.date}-${entry.type}`, `${entry.type} logged`, 20);
    pushToast('Workout added to your log.', 'sage');
  }, [awardXpOnce, pushToast]);

  const deleteWorkout = useCallback((id: string) => {
    setState((prev) => ({ ...prev, workouts: prev.workouts.filter((w) => w.id !== id) }));
    pushToast('Workout removed.', 'blush');
  }, [pushToast]);

  const addBodyMetric = useCallback((weightKg: number, waistCm?: number, restingHr?: number, notes?: string) => {
    setState((prev) => ({
      ...prev,
      bodyMetrics: [
        ...prev.bodyMetrics,
        { id: makeId('bm'), date: todayKey, weightKg, waistCm, restingHr, notes },
      ].sort((a, b) => a.date.localeCompare(b.date)),
    }));
    pushToast('Body measurement recorded.', 'sage');
  }, [pushToast, todayKey]);

  // --- Journal ---
  const saveJournalEntry = useCallback((entry: Omit<JournalEntry, 'id' | 'createdAt'> & { id?: string }) => {
    const prev = stateRef.current;
    if (entry.id) {
      const next: UniverseState = {
        ...prev,
        journalEntries: prev.journalEntries.map((j) => (j.id === entry.id ? { ...j, ...entry } : j)),
      };
      stateRef.current = next;
      setState(next);
      pushToast('Entry updated.', 'sage');
      return;
    }
    const created: JournalEntry = {
      ...entry,
      id: makeId('j'),
      createdAt: new Date().toISOString(),
    };
    const sourceKey = `journal-date-${entry.date}`;
    let nextForest = prev.forest;
    let awarded = false;
    if (!prev.forest.rewardHistory.some((r) => r.sourceKey === sourceKey)) {
      awarded = true;
      nextForest = {
        ...prev.forest,
        xp: prev.forest.xp + 20,
        rewardHistory: trimRewardHistory([
          { id: makeId('rew'), date: todayKey, sourceKey, label: 'Private reflection written', xp: 20 },
          ...prev.forest.rewardHistory,
        ]),
      };
    }
    const next = applyWithAchievements({
      ...prev,
      forest: nextForest,
      journalEntries: [created, ...prev.journalEntries],
      journalDraft: null,
    });
    stateRef.current = next;
    setState(next);
    pushToast(awarded ? 'Reflection saved (+20 XP)' : 'Reflection saved.', 'sage');
  }, [applyWithAchievements, pushToast, todayKey]);

  const deleteJournalEntry = useCallback((id: string) => {
    setState((prev) => ({ ...prev, journalEntries: prev.journalEntries.filter((j) => j.id !== id) }));
    pushToast('Journal entry deleted.', 'blush');
  }, [pushToast]);

  const saveJournalDraft = useCallback((draft: JournalDraft | null) => {
    setState((prev) => ({ ...prev, journalDraft: draft }));
  }, []);

  const saveDiaryPage = useCallback((dateKey: string, content: string) => {
    setState((prev) => {
      const trimmed = content.trim();
      const nextPages = { ...(prev.diaryPages ?? {}) };
      if (!trimmed) {
        // Empty diary pages must never persist
        delete nextPages[dateKey];
        return { ...prev, diaryPages: nextPages };
      }
      nextPages[dateKey] = {
        date: dateKey,
        content,
        updatedAt: new Date().toISOString(),
      };
      return applyWithAchievements({ ...prev, diaryPages: nextPages });
    });
  }, [applyWithAchievements]);

  // --- Goals ---
  const saveGoal = useCallback((goal: Omit<Goal, 'id'> & { id?: string }) => {
    setState((prev) => {
      if (goal.id) {
        return applyWithAchievements({
          ...prev,
          goals: prev.goals.map((g) => (g.id === goal.id ? { ...g, ...goal } : g)),
        });
      }
      return applyWithAchievements({
        ...prev,
        goals: [{ ...goal, status: goal.status ?? 'active', priority: goal.priority ?? 'medium', checklist: goal.checklist ?? [], id: makeId('g') }, ...prev.goals],
      });
    });
    pushToast(goal.id ? 'Goal updated.' : 'Goal added to your horizon.', 'sage');
  }, [applyWithAchievements, pushToast]);

  const toggleGoalMilestone = useCallback((goalId: string, milestoneId: string) => {
    const prev = stateRef.current;
    let awarded = false;
    let refunded = 0;
    let nextForest = prev.forest;
    const nextGoals = prev.goals.map((g) => {
      if (g.id !== goalId) return g;
      return {
        ...g,
        milestones: g.milestones.map((m) => {
          if (m.id !== milestoneId) return m;
          const done = !m.completed;
          const sourceKey = `milestone-${goalId}-${milestoneId}`;
          const existingReward = nextForest.rewardHistory.find((r) => r.sourceKey === sourceKey);
          if (done && !existingReward) {
            awarded = true;
            nextForest = {
              ...nextForest,
              xp: nextForest.xp + 40,
              rewardHistory: trimRewardHistory([
                { id: makeId('rew'), date: todayKey, sourceKey, label: `Milestone: ${m.title}`, xp: 40 },
                ...nextForest.rewardHistory,
              ]),
            };
          } else if (!done && existingReward) {
            refunded += existingReward.xp;
            nextForest = {
              ...nextForest,
              xp: Math.max(0, nextForest.xp - existingReward.xp),
              rewardHistory: nextForest.rewardHistory.filter((r) => r.sourceKey !== sourceKey),
            };
          }
          return { ...m, completed: done };
        }),
      };
    });
    const next = applyWithAchievements({ ...prev, goals: nextGoals, forest: nextForest });
    stateRef.current = next;
    setState(next);
    if (awarded) pushToast('Milestone reached (+40 XP)', 'honey');
    else if (refunded > 0) pushToast(`Milestone undone (-${refunded} XP reconciled)`, 'honey');
  }, [applyWithAchievements, pushToast, todayKey]);

  const toggleGoalChecklistItem = useCallback((goalId: string, itemId: string) => {
    setState((prev) =>
      applyWithAchievements({
        ...prev,
        goals: prev.goals.map((g) =>
          g.id === goalId
            ? {
                ...g,
                checklist: (g.checklist ?? []).map((c) =>
                  c.id === itemId ? { ...c, done: !c.done } : c
                ),
              }
            : g
        ),
      })
    );
  }, [applyWithAchievements]);

  const toggleGoalCompleted = useCallback((goalId: string) => {
    setState((prev) =>
      applyWithAchievements({
        ...prev,
        goals: prev.goals.map((g) => {
          if (g.id !== goalId) return g;
          const nextStatus = g.status === 'completed' ? 'active' : 'completed';
          return { ...g, status: nextStatus };
        }),
      })
    );
    pushToast('Goal status updated.', 'sage');
  }, [applyWithAchievements, pushToast]);

  const archiveGoal = useCallback((goalId: string) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => {
        if (g.id !== goalId) return g;
        return { ...g, status: g.status === 'archived' ? 'active' : 'archived' };
      }),
    }));
    pushToast('Goal archive updated.', 'honey');
  }, [pushToast]);

  const deleteGoal = useCallback((id: string) => {
    setState((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
    pushToast('Goal removed.', 'blush');
  }, [pushToast]);

  // --- Vision ---
  const saveVisionItem = useCallback((item: Omit<VisionItem, 'id' | 'createdAt'> & { id?: string }) => {
    setState((prev) => {
      if (item.id) {
        return { ...prev, visionItems: prev.visionItems.map((v) => (v.id === item.id ? { ...v, ...item } : v)) };
      }
      return { ...prev, visionItems: [{ ...item, id: makeId('v'), createdAt: todayKey }, ...prev.visionItems] };
    });
    pushToast(item.id ? 'Vision card updated.' : 'Added to your vision board.', 'sage');
  }, [pushToast, todayKey]);

  const toggleVisionCompleted = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      visionItems: prev.visionItems.map((v) => (v.id === id ? { ...v, completed: !v.completed } : v)),
    }));
  }, []);

  const deleteVisionItem = useCallback((id: string) => {
    setState((prev) => ({ ...prev, visionItems: prev.visionItems.filter((v) => v.id !== id) }));
    pushToast('Vision item removed.', 'blush');
  }, [pushToast]);

  // --- Forest ---
  const toggleDecorationPlaced = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      forest: {
        ...prev.forest,
        decorations: prev.forest.decorations.map((d) => (d.id === id ? { ...d, placed: !d.placed } : d)),
      },
    }));
  }, []);

  // --- Finance ---
  const saveTransaction = useCallback((tx: Omit<Transaction, 'id'> & { id?: string }) => {
    setState((prev) => {
      if (tx.id) {
        return {
          ...prev,
          finance: {
            ...prev.finance,
            transactions: prev.finance.transactions.map((item) => (item.id === tx.id ? { ...item, ...tx } : item)),
          },
        };
      }
      return {
        ...prev,
        finance: {
          ...prev.finance,
          transactions: [{ ...tx, id: makeId('tx') }, ...prev.finance.transactions],
        },
      };
    });
    pushToast(tx.id ? 'Transaction updated.' : 'Demo transaction added.', 'sage');
  }, [pushToast]);

  const deleteTransaction = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      finance: {
        ...prev.finance,
        transactions: prev.finance.transactions.filter((t) => t.id !== id),
      },
    }));
    pushToast('Transaction deleted.', 'blush');
  }, [pushToast]);

  const updateBudgetLimit = useCallback((id: string, monthlyLimitBdt: number) => {
    setState((prev) => ({
      ...prev,
      finance: {
        ...prev.finance,
        budgets: prev.finance.budgets.map((b) => (b.id === id ? { ...b, monthlyLimitBdt: Math.max(0, monthlyLimitBdt) } : b)),
      },
    }));
  }, []);

  const contributeSavings = useCallback((id: string, deltaBdt: number) => {
    setState((prev) => ({
      ...prev,
      finance: {
        ...prev.finance,
        savingsGoals: prev.finance.savingsGoals.map((g) =>
          g.id === id ? { ...g, savedBdt: Math.min(g.targetBdt * 1.5, Math.max(0, g.savedBdt + deltaBdt)) } : g
        ),
      },
    }));
    pushToast('Savings goal updated.', 'sage');
  }, [pushToast]);

  // --- Learning ---
  const updateBookPages = useCallback((id: string, pagesRead: number) => {
    setState((prev) => ({
      ...prev,
      learning: {
        ...prev.learning,
        books: prev.learning.books.map((b) => {
          if (b.id !== id) return b;
          const clamped = Math.max(0, Math.min(b.totalPages, pagesRead));
          return {
            ...b,
            pagesRead: clamped,
            status: clamped >= b.totalPages ? 'Finished' : clamped > 0 ? 'Reading' : 'Queue',
          };
        }),
      },
    }));
    pushToast('Reading progress updated.', 'sage');
  }, [pushToast]);

  const addBook = useCallback((book: Omit<BookItem, 'id'>) => {
    setState((prev) => ({
      ...prev,
      learning: {
        ...prev.learning,
        books: [{ ...book, id: makeId('bk') }, ...prev.learning.books],
      },
    }));
    pushToast('Book added to your shelf.', 'sage');
  }, [pushToast]);

  const deleteBook = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      learning: { ...prev.learning, books: prev.learning.books.filter((b) => b.id !== id) },
    }));
  }, []);

  const advanceCourseLesson = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      learning: {
        ...prev.learning,
        courses: prev.learning.courses.map((c) =>
          c.id === id ? { ...c, completedLessons: Math.min(c.totalLessons, c.completedLessons + 1) } : c
        ),
      },
    }));
    pushToast('Lesson marked complete.', 'sage');
  }, [pushToast]);

  const addStudySession = useCallback((topic: string, durationMinutes: number) => {
    setState((prev) => ({
      ...prev,
      learning: {
        ...prev.learning,
        studySessions: [{ id: makeId('ss'), date: todayKey, topic, durationMinutes }, ...prev.learning.studySessions],
      },
    }));
    awardXpOnce(`study-${todayKey}-${topic}`, `Study session: ${topic}`, 20);
    pushToast('Study session logged.', 'sage');
  }, [awardXpOnce, pushToast, todayKey]);

  // --- Career ---
  const toggleCareerGoal = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      career: {
        ...prev.career,
        goals: prev.career.goals.map((g) => (g.id === id ? { ...g, done: !g.done } : g)),
      },
    }));
  }, []);

  const toggleProjectMilestone = useCallback((projectId: string, milestoneId: string) => {
    setState((prev) => ({
      ...prev,
      career: {
        ...prev.career,
        projects: prev.career.projects.map((p) =>
          p.id === projectId
            ? { ...p, milestones: p.milestones.map((m) => (m.id === milestoneId ? { ...m, done: !m.done } : m)) }
            : p
        ),
      },
    }));
  }, []);

  const addCareerProject = useCallback((project: Omit<CareerProject, 'id'>) => {
    setState((prev) => ({
      ...prev,
      career: { ...prev.career, projects: [{ ...project, id: makeId('cp') }, ...prev.career.projects] },
    }));
    pushToast('Project added.', 'sage');
  }, [pushToast]);

  const saveJobApplication = useCallback((app: Omit<JobApplication, 'id'> & { id?: string }) => {
    setState((prev) => {
      if (app.id) {
        return {
          ...prev,
          career: {
            ...prev.career,
            applications: prev.career.applications.map((a) => (a.id === app.id ? { ...a, ...app } : a)),
          },
        };
      }
      return {
        ...prev,
        career: {
          ...prev.career,
          applications: [{ ...app, id: makeId('ja') }, ...prev.career.applications],
        },
      };
    });
    pushToast(app.id ? 'Application updated.' : 'Application tracked.', 'sage');
  }, [pushToast]);

  const deleteJobApplication = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      career: { ...prev.career, applications: prev.career.applications.filter((a) => a.id !== id) },
    }));
  }, []);

  const updateInterviewNotes = useCallback((notes: string) => {
    setState((prev) => ({ ...prev, career: { ...prev.career, interviewNotes: notes } }));
  }, []);

  // --- Peace & Namaj Tracker ---
  const logPeaceSession = useCallback((kind: PeaceSession['kind'], durationMinutes: number, notes?: string) => {
    setState((prev) => ({
      ...prev,
      peaceSessions: [{ id: makeId('pc'), date: todayKey, kind, durationMinutes, notes }, ...prev.peaceSessions],
      forest: {
        ...prev.forest,
        xp: prev.forest.xp + 20,
        rewardHistory: trimRewardHistory([
          { id: makeId('rew'), date: todayKey, sourceKey: `peace-${Date.now()}`, label: `${kind} (${durationMinutes} min)`, xp: 20 },
          ...prev.forest.rewardHistory,
        ]),
      },
    }));
    pushToast('Quiet session saved (+20 XP)', 'sage');
  }, [pushToast, todayKey]);

  const togglePrayer = useCallback(
    (dateKey: string, prayer: PrayerName) => {
      const prev = stateRef.current;
      const existingDay = prev.namajLogs[dateKey];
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

      const nextNamajLogs = { ...prev.namajLogs };
      if (anyCompleted) {
        nextNamajLogs[dateKey] = {
          date: dateKey,
          prayers: currentPrayers,
          updatedAt: new Date().toISOString(),
        };
      } else {
        delete nextNamajLogs[dateKey];
      }

      const sourceKey = `namaj-${dateKey}-${prayer}`;
      const existingReward = prev.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      let nextForest = prev.forest;
      let toastMsg: string | null = null;
      let toastTone: ToastMessage['tone'] = 'sage';

      if (nextDone && !existingReward) {
        nextForest = {
          ...prev.forest,
          xp: prev.forest.xp + PRAYER_XP_REWARD,
          rewardHistory: trimRewardHistory([
            {
              id: makeId('rew'),
              date: dateKey,
              sourceKey,
              label: `${PRAYER_LABELS[prayer]} prayer completed`,
              xp: PRAYER_XP_REWARD,
            },
            ...prev.forest.rewardHistory,
          ]),
        };
        toastMsg = `${PRAYER_LABELS[prayer]} marked (+${PRAYER_XP_REWARD} XP)`;
        toastTone = 'sage';
      } else if (!nextDone && existingReward) {
        nextForest = {
          ...prev.forest,
          xp: Math.max(0, prev.forest.xp - existingReward.xp),
          rewardHistory: prev.forest.rewardHistory.filter((r) => r.sourceKey !== sourceKey),
        };
        toastMsg = `${PRAYER_LABELS[prayer]} unmarked (-${existingReward.xp} XP reconciled)`;
        toastTone = 'honey';
      }

      const next = applyWithAchievements({
        ...prev,
        namajLogs: nextNamajLogs,
        forest: nextForest,
      });
      stateRef.current = next;
      setState(next);
      if (toastMsg) pushToast(toastMsg, toastTone);
    },
    [applyWithAchievements, pushToast]
  );

  // --- Activity Target System ---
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
      const cleanName = input.name.trim();
      const target = Math.floor(input.dailyTargetMinutes);
      if (!cleanName || !Number.isInteger(target) || target < 1 || target > 1440) {
        pushToast('Please enter a valid name and daily target (1–1440 min).', 'blush');
        return;
      }

      setState((prev) => {
        if (input.id) {
          return {
            ...prev,
            activityTargets: prev.activityTargets.map((a) =>
              a.id === input.id
                ? {
                    ...a,
                    name: cleanName,
                    dailyTargetMinutes: target,
                    enabled: input.enabled ?? a.enabled,
                    tone: input.tone ?? a.tone,
                    focusCategory: input.focusCategory,
                    supportsManualLog: input.supportsManualLog ?? a.supportsManualLog,
                    archived: input.archived ?? a.archived,
                  }
                : a
            ),
          };
        }
        const created: ActivityTarget = {
          id: makeId('act'),
          name: cleanName,
          dailyTargetMinutes: target,
          enabled: input.enabled ?? true,
          order: prev.activityTargets.length,
          tone: input.tone ?? 'lavender',
          focusCategory: input.focusCategory,
          supportsManualLog: input.supportsManualLog ?? false,
          createdAt: new Date().toISOString(),
          archived: false,
        };
        return {
          ...prev,
          activityTargets: [...prev.activityTargets, created],
        };
      });
      pushToast(input.id ? 'Activity updated.' : 'Activity target added.', 'sage');
    },
    [pushToast]
  );

  const toggleActivityTargetEnabled = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      activityTargets: prev.activityTargets.map((a) =>
        a.id === id ? { ...a, enabled: !a.enabled } : a
      ),
    }));
  }, []);

  const archiveActivityTarget = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        activityTargets: prev.activityTargets.map((a) =>
          a.id === id ? { ...a, archived: !a.archived } : a
        ),
      }));
      pushToast('Activity archive updated — history preserved.', 'honey');
    },
    [pushToast]
  );

  const reorderActivityTargets = useCallback((orderedIds: string[]) => {
    setState((prev) => {
      const byId = new Map(prev.activityTargets.map((a) => [a.id, a]));
      const seen = new Set<string>();
      const next: ActivityTarget[] = [];
      for (const id of orderedIds) {
        const item = byId.get(id);
        if (item && !seen.has(id)) {
          seen.add(id);
          next.push({ ...item, order: next.length });
        }
      }
      for (const item of prev.activityTargets) {
        if (!seen.has(item.id)) {
          next.push({ ...item, order: next.length });
        }
      }
      return { ...prev, activityTargets: next };
    });
  }, []);

  const addManualActivityLog = useCallback(
    (activityId: string, dateKey: string, durationMinutes: number, note?: string) => {
      const mins = Math.floor(durationMinutes);
      if (!activityId.trim() || !Number.isInteger(mins) || mins < 1 || mins > 1440) {
        pushToast('Enter a valid duration between 1 and 1440 minutes.', 'blush');
        return;
      }
      const created: ManualActivityLog = {
        id: makeId('ml'),
        activityId,
        date: dateKey,
        durationMinutes: mins,
        createdAt: new Date().toISOString(),
        note: note?.trim() || undefined,
      };
      const prev = stateRef.current;
      const next = applyWithAchievements({
        ...prev,
        manualActivityLogs: [created, ...prev.manualActivityLogs],
      });
      stateRef.current = next;
      setState(next);
      pushToast(`Logged ${mins}m manually.`, 'sage');
    },
    [applyWithAchievements, pushToast]
  );

  const deleteManualActivityLog = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        manualActivityLogs: prev.manualActivityLogs.filter((l) => l.id !== id),
      }));
      pushToast('Manual log removed.', 'blush');
    },
    [pushToast]
  );

  // --- Memories ---
  const saveMemory = useCallback((memory: Omit<MemoryItem, 'id'> & { id?: string }) => {
    setState((prev) => {
      if (memory.id) {
        return { ...prev, memories: prev.memories.map((m) => (m.id === memory.id ? { ...m, ...memory } : m)) };
      }
      return { ...prev, memories: [{ ...memory, id: makeId('m') }, ...prev.memories] };
    });
    pushToast(memory.id ? 'Memory updated.' : 'Memory preserved in your archive.', 'sage');
  }, [pushToast]);

  const deleteMemory = useCallback((id: string) => {
    setState((prev) => ({ ...prev, memories: prev.memories.filter((m) => m.id !== id) }));
    pushToast('Memory removed.', 'blush');
  }, [pushToast]);

  // --- My Garden (Cozy Fantasy Game) ---
  const syncGardenRewardsAndProgression = useCallback(() => {
    void runWithCrossTabLock('hakku-mari-garden-rewards', () => {
      // Re-read the latest persisted state inside the lock to prevent cross-tab double claims
      let latest = stateRef.current;
      const latestRaw = defaultLocalRepository.readLatestRaw();
      if (latestRaw) {
        const parsed = validateImportJson(latestRaw, createInitialUniverseState);
        if (parsed.ok && parsed.state) {
          latest = parsed.state;
        }
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const coinRes = claimEligibleActivityCoins(latest, todayKey, nowIso);
      const progRes = reconcileGardenProgression(coinRes.garden, nowMs, nowIso);

      if (
        coinRes.claimedCount === 0 &&
        progRes.xpAdded === 0 &&
        progRes.newlyUnlockedAchievements.length === 0
      ) {
        if (coinRes.blockedByCap.length > 0) {
          const first = coinRes.blockedByCap[0];
          pushToast(
            `Daily cap reached (150 Coins) — ${first.activityName} (+${first.reward}) needs more headroom.`,
            'honey'
          );
        }
        return;
      }

      const next: UniverseState = { ...latest, garden: progRes.garden };
      const saved = defaultLocalRepository.saveImmediate(next);
      if (!saved.ok) {
        pushToast(saved.error ?? 'Could not save Garden rewards.', 'blush');
        return;
      }
      skipNextPersistRef.current = true;
      stateRef.current = next;
      setState(next);

      if (coinRes.coinsAwarded > 0) {
        pushToast(`Earned +${coinRes.coinsAwarded} Garden Coins from today's rhythm.`, 'sage');
      } else if (progRes.xpAdded > 0) {
        pushToast(`Garden blossomed (+${progRes.xpAdded} Garden XP).`, 'honey');
      }
    });
  }, [pushToast, todayKey]);

  const purchaseGardenItem = useCallback(
    (itemId: string, quantity: number = 1): boolean => {
      const prev = stateRef.current;
      const res = purchaseGardenItemPure(prev.garden, itemId, quantity, todayKey);
      if (!res.ok) {
        pushToast(res.error, 'blush');
        return false;
      }
      const next: UniverseState = { ...prev, garden: res.garden };
      stateRef.current = next;
      setState(next);
      pushToast(`Purchased for ${res.cost} Garden Coins.`, 'sage');
      return true;
    },
    [pushToast, todayKey]
  );

  const refundGardenItem = useCallback(
    (itemId: string, quantity: number = 1): boolean => {
      const prev = stateRef.current;
      const res = refundGardenItemPure(prev.garden, itemId, quantity, todayKey);
      if (!res.ok) {
        pushToast(res.error, 'blush');
        return false;
      }
      const next: UniverseState = { ...prev, garden: res.garden };
      stateRef.current = next;
      setState(next);
      pushToast(`Refunded +${res.refundAmount} Garden Coins (60%).`, 'honey');
      return true;
    },
    [pushToast, todayKey]
  );

  const plantGardenSeed = useCallback(
    (itemId: string, originX: number, originY: number): boolean => {
      const prev = stateRef.current;
      const def = GARDEN_CATALOG_MAP.get(itemId);
      if (!def || !def.plantable || !def.growthDurationHours) {
        pushToast('This item cannot be planted.', 'blush');
        return false;
      }
      const owned = prev.garden.inventory[itemId] ?? 0;
      if (owned < 1) {
        pushToast(`You have no ${def.name} in your inventory.`, 'blush');
        return false;
      }
      const fp = { originX, originY, width: def.width, height: def.height };
      if (!isFootprintUnlocked(fp, prev.garden.unlockedRegions)) {
        pushToast('That tile is outside your unlocked regions.', 'blush');
        return false;
      }
      if (hasCollision(prev.garden, fp)) {
        pushToast('That spot is already occupied.', 'blush');
        return false;
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const nextInventory = { ...prev.garden.inventory };
      if (owned - 1 > 0) nextInventory[itemId] = owned - 1;
      else delete nextInventory[itemId];

      const crop: PlantedCrop = {
        id: makeId('crop'),
        itemId,
        originX,
        originY,
        width: def.width,
        height: def.height,
        plantedAtIso: nowIso,
        growthDurationHours: def.growthDurationHours,
      };

      const progRes = reconcileGardenProgression(
        {
          ...prev.garden,
          inventory: nextInventory,
          plantedCrops: [...prev.garden.plantedCrops, crop],
        },
        nowMs,
        nowIso
      );

      const next: UniverseState = { ...prev, garden: progRes.garden };
      stateRef.current = next;
      setState(next);
      pushToast(
        progRes.xpAdded > 0
          ? `Planted ${def.name} (+${progRes.xpAdded} Garden XP discovery).`
          : `Planted ${def.name}.`,
        'sage'
      );
      return true;
    },
    [pushToast]
  );

  // One-time Collect interaction: updates collectedAtIso, collection records & quests ONLY (0 XP, 0 Coins)
  const collectGardenCrop = useCallback(
    (cropId: string): boolean => {
      const prev = stateRef.current;
      const crop = prev.garden.plantedCrops.find((c) => c.id === cropId);
      if (!crop) return false;
      if (crop.collectedAtIso) return false;
      if (!getPlantGrowthInfo(crop).isMature) {
        pushToast('This plant is still growing.', 'honey');
        return false;
      }
      const nowIso = new Date().toISOString();
      const next: UniverseState = {
        ...prev,
        garden: {
          ...prev.garden,
          plantedCrops: prev.garden.plantedCrops.map((c) =>
            c.id === cropId ? { ...c, collectedAtIso: nowIso } : c
          ),
        },
      };
      stateRef.current = next;
      setState(next);
      pushToast('Collected gently — the bloom remains in your garden.', 'sage');
      return true;
    },
    [pushToast]
  );

  const uprootGardenCrop = useCallback(
    (cropId: string) => {
      const prev = stateRef.current;
      const crop = prev.garden.plantedCrops.find((c) => c.id === cropId);
      if (!crop) return;
      const next: UniverseState = {
        ...prev,
        garden: {
          ...prev.garden,
          plantedCrops: prev.garden.plantedCrops.filter((c) => c.id !== cropId),
        },
      };
      stateRef.current = next;
      setState(next);
      pushToast('Plant cleared — all discoveries and XP remain preserved.', 'honey');
    },
    [pushToast]
  );

  const placeGardenObject = useCallback(
    (itemId: string, originX: number, originY: number): boolean => {
      const prev = stateRef.current;
      const def = GARDEN_CATALOG_MAP.get(itemId);
      if (!def || def.plantable) {
        pushToast('Select a decoration, furniture, or structure to place.', 'blush');
        return false;
      }
      const owned = prev.garden.inventory[itemId] ?? 0;
      if (owned < 1) {
        pushToast(`You have no ${def.name} in inventory.`, 'blush');
        return false;
      }
      const fp = { originX, originY, width: def.width, height: def.height };
      if (!isFootprintUnlocked(fp, prev.garden.unlockedRegions)) {
        pushToast('That tile is outside your unlocked regions.', 'blush');
        return false;
      }
      if (itemId !== 'dec-path' && hasCollision(prev.garden, fp)) {
        pushToast('That spot is already occupied.', 'blush');
        return false;
      }

      const nowIso = new Date().toISOString();
      const nextInventory = { ...prev.garden.inventory };
      if (owned - 1 > 0) nextInventory[itemId] = owned - 1;
      else delete nextInventory[itemId];

      const obj: PlacedObject = {
        id: makeId('gobj'),
        itemId,
        originX,
        originY,
        width: def.width,
        height: def.height,
        placedAtIso: nowIso,
      };
      const progRes = reconcileGardenProgression({
        ...prev.garden,
        inventory: nextInventory,
        placedObjects: [...prev.garden.placedObjects, obj],
      });
      const next: UniverseState = { ...prev, garden: progRes.garden };
      stateRef.current = next;
      setState(next);
      pushToast(`Placed ${def.name}.`, 'sage');
      return true;
    },
    [pushToast]
  );

  const moveGardenObject = useCallback(
    (objectId: string, originX: number, originY: number): boolean => {
      const prev = stateRef.current;
      const target = prev.garden.placedObjects.find((o) => o.id === objectId);
      if (!target || target.protected) return false;
      const fp = { originX, originY, width: target.width, height: target.height };
      if (!isFootprintUnlocked(fp, prev.garden.unlockedRegions)) {
        pushToast('Cannot move outside unlocked regions.', 'blush');
        return false;
      }
      if (target.itemId !== 'dec-path' && hasCollision(prev.garden, fp, objectId)) {
        pushToast('That spot is already occupied.', 'blush');
        return false;
      }
      const next: UniverseState = {
        ...prev,
        garden: {
          ...prev.garden,
          placedObjects: prev.garden.placedObjects.map((o) =>
            o.id === objectId ? { ...o, originX, originY } : o
          ),
        },
      };
      stateRef.current = next;
      setState(next);
      pushToast('Moved peacefully.', 'sage');
      return true;
    },
    [pushToast]
  );

  const pickupGardenObject = useCallback(
    (objectId: string): boolean => {
      const prev = stateRef.current;
      const target = prev.garden.placedObjects.find((o) => o.id === objectId);
      if (!target || target.protected) {
        pushToast('Protected landmarks cannot be picked up.', 'honey');
        return false;
      }
      const nextInventory = {
        ...prev.garden.inventory,
        [target.itemId]: (prev.garden.inventory[target.itemId] ?? 0) + 1,
      };
      const next: UniverseState = {
        ...prev,
        garden: {
          ...prev.garden,
          inventory: nextInventory,
          placedObjects: prev.garden.placedObjects.filter((o) => o.id !== objectId),
        },
      };
      stateRef.current = next;
      setState(next);
      pushToast('Stored back in your inventory.', 'sage');
      return true;
    },
    [pushToast]
  );

  const unlockGardenRegion = useCallback(
    (regionId: GardenRegionId): boolean => {
      const prev = stateRef.current;
      const reg = GARDEN_REGION_MAP.get(regionId);
      if (!reg) return false;
      if (prev.garden.unlockedRegions.includes(regionId)) return false;
      const lvl = getGardenLevelInfo(prev.garden.xp).level;
      if (lvl < reg.unlockLevel) {
        pushToast(`Requires Garden Level ${reg.unlockLevel}.`, 'blush');
        return false;
      }
      if (prev.garden.coins < reg.coinCost) {
        pushToast(`Need ${reg.coinCost} Coins to expand.`, 'blush');
        return false;
      }
      const nowIso = new Date().toISOString();
      const regionXpKey = `g-region-${regionId}`;
      const regionXp = prev.garden.claimedXpKeys[regionXpKey] ? 0 : 100;
      const nextClaimedXp = regionXp
        ? { ...prev.garden.claimedXpKeys, [regionXpKey]: nowIso }
        : prev.garden.claimedXpKeys;

      const progRes = reconcileGardenProgression({
        ...prev.garden,
        coins: prev.garden.coins - reg.coinCost,
        xp: prev.garden.xp + regionXp,
        unlockedRegions: [...prev.garden.unlockedRegions, regionId],
        claimedXpKeys: nextClaimedXp,
        transactions: appendGardenTransaction(prev.garden.transactions, {
          id: `gtx-reg-${regionId}`,
          dateKey: todayKey,
          createdAt: nowIso,
          kind: 'expansion',
          sourceKey: regionXpKey,
          labelSnapshot: `Unlocked ${reg.name}`,
          amount: -reg.coinCost,
        }),
      });
      const next: UniverseState = { ...prev, garden: progRes.garden };
      stateRef.current = next;
      setState(next);
      pushToast(`${reg.name} unlocked! (+${regionXp} Garden XP)`, 'honey');
      return true;
    },
    [pushToast, todayKey]
  );

  const claimGardenQuest = useCallback(
    (questId: string): boolean => {
      const prev = stateRef.current;
      const preview = evaluateGardenQuests(prev.garden, todayKey).find((q) => q.id === questId);
      if (!preview || !preview.completed || preview.claimed) return false;

      void runWithCrossTabLock('hakku-mari-garden-rewards', () => {
        let latest = stateRef.current;
        const latestRaw = defaultLocalRepository.readLatestRaw();
        if (latestRaw) {
          const parsed = validateImportJson(latestRaw, createInitialUniverseState);
          if (parsed.ok && parsed.state) latest = parsed.state;
        }
        const evaluated = evaluateGardenQuests(latest.garden, todayKey).find((q) => q.id === questId);
        if (!evaluated || !evaluated.completed || evaluated.claimed) return;

        const nowIso = new Date().toISOString();
        const next: UniverseState = {
          ...latest,
          garden: {
            ...latest.garden,
            coins: latest.garden.coins + evaluated.coinReward,
            xp: latest.garden.xp + evaluated.xpReward,
            claimedQuestKeys: { ...latest.garden.claimedQuestKeys, [evaluated.claimKey]: nowIso },
            transactions: appendGardenTransaction(latest.garden.transactions, {
              id: `gtx-q-${evaluated.claimKey}`,
              dateKey: todayKey,
              createdAt: nowIso,
              kind: 'quest_reward',
              sourceKey: evaluated.claimKey,
              labelSnapshot: `Quest: ${evaluated.title}`,
              amount: evaluated.coinReward,
            }),
          },
        };
        const saved = defaultLocalRepository.saveImmediate(next);
        if (!saved.ok) {
          pushToast(saved.error ?? 'Could not save quest reward.', 'blush');
          return;
        }
        skipNextPersistRef.current = true;
        stateRef.current = next;
        setState(next);
        pushToast(`Quest claimed: +${evaluated.coinReward} Coins · +${evaluated.xpReward} XP`, 'honey');
      });
      return true;
    },
    [pushToast, todayKey]
  );

  const updateGardenSettings = useCallback(
    (patch: Partial<Pick<GardenState, 'seasonOverride' | 'ambientEnabled'>>) => {
      setState((prev) => ({
        ...prev,
        garden: { ...prev.garden, ...patch },
      }));
    },
    []
  );

  const value = useMemo<UniverseContextValue>(
    () => ({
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
      updateSettings,
      resetDemoData,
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
      uprootGardenCrop,
      placeGardenObject,
      moveGardenObject,
      pickupGardenObject,
      unlockGardenRegion,
      claimGardenQuest,
      updateGardenSettings,
    }),
    [
      state, route, setRoute, todayKey, toasts, pushToast, dismissToast, levelInfo,
      persistenceStatus, lastSavedAt, persistenceError, migrationAborted, migrationError,
      updateSettings, resetDemoData, importUniverseState, awardXpOnce, setHabitProgress, toggleHabitComplete,
      toggleHabitRestDay, toggleHabitPaused, archiveHabit, deleteHabit, saveHabit,
      saveTask, toggleTaskComplete, deleteTask, saveEvent, deleteEvent, logFocusSession,
      updateActiveTimer, completeAndSaveFocusSession, discardActiveTimer, deleteFocusSession,
      pourWaterGlass, removeLastWaterGlass, setWaterSettings, logSleep, addWorkout,
      deleteWorkout, addBodyMetric, saveJournalEntry, deleteJournalEntry, saveJournalDraft, saveDiaryPage,
      saveGoal, toggleGoalMilestone, toggleGoalChecklistItem, toggleGoalCompleted, archiveGoal, deleteGoal,
      saveVisionItem, toggleVisionCompleted, deleteVisionItem,
      toggleDecorationPlaced, saveTransaction, deleteTransaction, updateBudgetLimit,
      contributeSavings, updateBookPages, addBook, deleteBook, advanceCourseLesson,
      addStudySession, toggleCareerGoal, toggleProjectMilestone, addCareerProject,
      saveJobApplication, deleteJobApplication, updateInterviewNotes, logPeaceSession,
      togglePrayer, saveActivityTarget, toggleActivityTargetEnabled, archiveActivityTarget,
      reorderActivityTargets, addManualActivityLog, deleteManualActivityLog,
      saveMemory, deleteMemory,
      syncGardenRewardsAndProgression, purchaseGardenItem, refundGardenItem,
      plantGardenSeed, collectGardenCrop, uprootGardenCrop, placeGardenObject,
      moveGardenObject, pickupGardenObject, unlockGardenRegion, claimGardenQuest,
      updateGardenSettings,
    ]
  );

  return <UniverseContext.Provider value={value}>{children}</UniverseContext.Provider>;
}

export function useUniverse(): UniverseContextValue {
  const ctx = useContext(UniverseContext);
  if (!ctx) throw new Error('useUniverse must be used inside UniverseProvider');
  return ctx;
}
