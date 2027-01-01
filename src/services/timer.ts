import type {
  ActiveTimerState,
  FocusSession,
  FocusTimerMode,
} from '../types/universe';
import { getLocalDateKey } from './calculations';

export const DEFAULT_FOCUS_MINUTES = 25;
export const DEFAULT_BREAK_MINUTES = 5;
export const MIN_SAVABLE_FOCUS_SECONDS = 5;

export const FOCUS_CATEGORIES = [
  'Deep Work',
  'Study',
  'Writing',
  'Design',
  'Health',
  'Planning',
  'Personal',
] as const;

export function createIdleTimer(overrides?: Partial<ActiveTimerState>): ActiveTimerState {
  return {
    id: `tm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    mode: 'pomodoro',
    phase: 'focus',
    status: 'idle',
    focusDurationMinutes: DEFAULT_FOCUS_MINUTES,
    breakDurationMinutes: DEFAULT_BREAK_MINUTES,
    category: 'Deep Work',
    label: '',
    sessionStartedAtMs: null,
    segmentStartedAtMs: null,
    accumulatedFocusMs: 0,
    accumulatedBreakMs: 0,
    breakSegmentStartedAtMs: null,
    ...overrides,
  };
}

/**
 * Pure timestamp-based focus duration calculation.
 * Break time and paused time are NEVER counted as focused time.
 */
export function getFocusedElapsedMs(timer: ActiveTimerState, nowMs: number = Date.now()): number {
  let total = Math.max(0, timer.accumulatedFocusMs);
  if (timer.status === 'running' && timer.phase === 'focus' && timer.segmentStartedAtMs !== null) {
    total += Math.max(0, nowMs - timer.segmentStartedAtMs);
  }
  return total;
}

/** Pure timestamp-based break duration calculation. */
export function getBreakElapsedMs(timer: ActiveTimerState, nowMs: number = Date.now()): number {
  let total = Math.max(0, timer.accumulatedBreakMs);
  if (timer.status === 'running' && timer.phase === 'break' && timer.breakSegmentStartedAtMs !== null) {
    total += Math.max(0, nowMs - timer.breakSegmentStartedAtMs);
  }
  return total;
}

/** Returns remaining ms for countdown modes (Pomodoro & Target), or 0 for Stopwatch mode. */
export function getRemainingPhaseMs(timer: ActiveTimerState, nowMs: number = Date.now()): number {
  if (timer.mode === 'stopwatch') return 0;
  if (timer.phase === 'focus') {
    const targetMs = Math.max(1, timer.focusDurationMinutes) * 60_000;
    return Math.max(0, targetMs - getFocusedElapsedMs(timer, nowMs));
  }
  const targetMs = Math.max(1, timer.breakDurationMinutes) * 60_000;
  return Math.max(0, targetMs - getBreakElapsedMs(timer, nowMs));
}

export function startTimer(timer: ActiveTimerState, nowMs: number = Date.now()): ActiveTimerState {
  if (timer.status === 'running') return timer;
  if (timer.phase === 'break') {
    return {
      ...timer,
      status: 'running',
      sessionStartedAtMs: timer.sessionStartedAtMs ?? nowMs,
      breakSegmentStartedAtMs: nowMs,
      segmentStartedAtMs: null,
    };
  }
  return {
    ...timer,
    status: 'running',
    sessionStartedAtMs: timer.sessionStartedAtMs ?? nowMs,
    segmentStartedAtMs: nowMs,
    breakSegmentStartedAtMs: null,
  };
}

export function pauseTimer(timer: ActiveTimerState, nowMs: number = Date.now()): ActiveTimerState {
  if (timer.status !== 'running') return timer;
  if (timer.phase === 'break') {
    return {
      ...timer,
      status: 'paused',
      accumulatedBreakMs: getBreakElapsedMs(timer, nowMs),
      breakSegmentStartedAtMs: null,
    };
  }
  return {
    ...timer,
    status: 'paused',
    accumulatedFocusMs: getFocusedElapsedMs(timer, nowMs),
    segmentStartedAtMs: null,
  };
}

export function switchTimerPhase(
  timer: ActiveTimerState,
  nextPhase: 'focus' | 'break',
  nowMs: number = Date.now(),
  autoStart: boolean = false
): ActiveTimerState {
  const paused = pauseTimer(timer, nowMs);
  const resetBreak = nextPhase === 'break' ? 0 : paused.accumulatedBreakMs;
  const base: ActiveTimerState = {
    ...paused,
    phase: nextPhase,
    accumulatedBreakMs: resetBreak,
    segmentStartedAtMs: null,
    breakSegmentStartedAtMs: null,
  };
  return autoStart ? startTimer(base, nowMs) : base;
}

export function setTimerMode(timer: ActiveTimerState, mode: FocusTimerMode): ActiveTimerState {
  if (timer.status === 'running') return timer;
  return createIdleTimer({
    mode,
    focusDurationMinutes: timer.focusDurationMinutes,
    breakDurationMinutes: timer.breakDurationMinutes,
    category: timer.category,
    label: timer.label,
    linkedTaskId: timer.linkedTaskId,
    activityId: timer.activityId,
  });
}

/**
 * Builds a validated FocusSession from an active timer ONLY when the user explicitly
 * stops & saves. Returns null if focused time is below the minimum savable threshold.
 */
export function buildFocusSessionFromTimer(
  timer: ActiveTimerState,
  nowMs: number = Date.now(),
  notes?: string
): FocusSession | null {
  const focusedMs = getFocusedElapsedMs(timer, nowMs);
  const focusedSeconds = Math.floor(focusedMs / 1000);
  if (focusedSeconds < MIN_SAVABLE_FOCUS_SECONDS) return null;

  const endDate = new Date(nowMs);
  const startDate = new Date(timer.sessionStartedAtMs ?? nowMs - focusedMs);
  const label = timer.label.trim() || `${timer.category} session`;

  return {
    id: `fs-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    dedupKey: `timer-${timer.id}`,
    date: getLocalDateKey(endDate),
    startedAt: startDate.toISOString(),
    endedAt: endDate.toISOString(),
    mode: timer.mode,
    category: timer.category || 'Deep Work',
    label,
    focusedSeconds,
    linkedTaskId: timer.linkedTaskId,
    activityId: timer.activityId,
    notes: notes?.trim() || undefined,
  };
}

export function formatTimerClock(totalMs: number): string {
  const totalSec = Math.max(0, Math.floor(totalMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

/** Graceful Wake Lock request wrapper (never throws on unsupported browsers). */
export interface WakeLockController {
  release: () => Promise<void>;
}

export async function requestScreenWakeLock(): Promise<WakeLockController | null> {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
  };
  if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') return null;
  try {
    const sentinel = await nav.wakeLock.request('screen');
    return {
      release: async () => {
        try {
          await sentinel.release();
        } catch {
          // ignore already-released wake lock
        }
      },
    };
  } catch {
    return null;
  }
}
