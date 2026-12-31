import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Coffee,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import { useUniverse } from '../../hooks/useUniverse';
import {
  FOCUS_CATEGORIES,
  MIN_SAVABLE_FOCUS_SECONDS,
  createIdleTimer,
  formatDurationCompact,
  formatTimerClock,
  getBreakElapsedMs,
  getFocusedElapsedMs,
  getRemainingPhaseMs,
  pauseTimer,
  requestScreenWakeLock,
  setTimerMode,
  startTimer,
  switchTimerPhase,
  type WakeLockController,
} from '../../services/timer';

const BASE_DOC_TITLE = 'DAY OF HAKKU MARI';

export function FocusTimerCard() {
  const {
    state,
    todayKey,
    updateActiveTimer,
    completeAndSaveFocusSession,
    discardActiveTimer,
    deleteFocusSession,
  } = useUniverse();

  const fallbackTimer = useMemo(() => createIdleTimer(), []);
  const timer = state.activeTimer ?? fallbackTimer;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [wakeLockOn, setWakeLockOn] = useState(false);
  const [wakeLockSupported, setWakeLockSupported] = useState(false);
  const wakeLockRef = useRef<WakeLockController | null>(null);
  const originalTitleRef = useRef<string>(
    typeof document !== 'undefined' ? document.title : BASE_DOC_TITLE
  );

  useEffect(() => {
    setWakeLockSupported(
      typeof navigator !== 'undefined' &&
        'wakeLock' in navigator &&
        typeof (navigator as Navigator & { wakeLock?: { request?: unknown } }).wakeLock?.request === 'function'
    );
  }, []);

  // Tick smoothly every 250ms strictly for display — elapsed math always derives from timestamps
  useEffect(() => {
    if (timer.status !== 'running') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [timer.status]);

  // Automatically pause Pomodoro focus/break when countdown hits 0 without auto-saving a session
  useEffect(() => {
    if (timer.status !== 'running' || timer.mode !== 'pomodoro') return;
    const rem = getRemainingPhaseMs(timer, nowMs);
    if (rem <= 0) {
      updateActiveTimer((prev) => pauseTimer(prev, nowMs));
    }
  }, [timer, nowMs, updateActiveTimer]);

  const focusedMs = getFocusedElapsedMs(timer, nowMs);
  const breakMs = getBreakElapsedMs(timer, nowMs);
  const remainingMs = getRemainingPhaseMs(timer, nowMs);
  const focusedSeconds = Math.floor(focusedMs / 1000);
  const canSave = focusedSeconds >= MIN_SAVABLE_FOCUS_SECONDS;

  const displayMs =
    timer.mode === 'pomodoro'
      ? remainingMs
      : timer.phase === 'break'
      ? breakMs
      : focusedMs;
  const formattedClock = formatTimerClock(displayMs);

  // Sync live document title while running; restore cleanly on pause/unmount
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (timer.status === 'running') {
      const tag = timer.phase === 'break' ? 'Break' : 'Focus';
      document.title = `${formattedClock} · ${tag} — ${BASE_DOC_TITLE}`;
    } else {
      document.title = originalTitleRef.current || BASE_DOC_TITLE;
    }
  }, [timer.status, timer.phase, formattedClock]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.title = originalTitleRef.current || BASE_DOC_TITLE;
      }
      void wakeLockRef.current?.release();
      wakeLockRef.current = null;
    };
  }, []);

  // Optional Screen Wake Lock while timer runs
  useEffect(() => {
    let active = true;
    const syncWakeLock = async () => {
      if (wakeLockOn && timer.status === 'running') {
        if (!wakeLockRef.current) {
          const ctrl = await requestScreenWakeLock();
          if (active && ctrl) {
            wakeLockRef.current = ctrl;
          } else if (ctrl) {
            await ctrl.release();
          }
        }
      } else if (wakeLockRef.current) {
        const current = wakeLockRef.current;
        wakeLockRef.current = null;
        await current.release();
      }
    };
    void syncWakeLock();
    return () => {
      active = false;
    };
  }, [wakeLockOn, timer.status]);

  // Keyboard shortcuts (ignored when typing inside inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        const now = Date.now();
        updateActiveTimer((prev) =>
          prev.status === 'running' ? pauseTimer(prev, now) : startTimer(prev, now)
        );
      } else if (e.key.toLowerCase() === 's' && canSave) {
        e.preventDefault();
        completeAndSaveFocusSession();
      } else if (e.key.toLowerCase() === 'r' && (timer.status !== 'idle' || focusedMs > 0 || breakMs > 0)) {
        e.preventDefault();
        discardActiveTimer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    breakMs,
    canSave,
    completeAndSaveFocusSession,
    discardActiveTimer,
    focusedMs,
    timer.status,
    updateActiveTimer,
  ]);

  const ringFraction = useMemo(() => {
    if (timer.mode === 'pomodoro') {
      const total =
        Math.max(
          1,
          timer.phase === 'break' ? timer.breakDurationMinutes : timer.focusDurationMinutes
        ) * 60_000;
      return Math.max(0, Math.min(1, remainingMs / total));
    }
    // Stopwatch fills softly on a 60-minute cycle
    return Math.min(1, (displayMs % 3_600_000) / 3_600_000);
  }, [displayMs, remainingMs, timer.breakDurationMinutes, timer.focusDurationMinutes, timer.mode, timer.phase]);

  const r = 74;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - ringFraction);

  const todayFocusSeconds = useMemo(
    () =>
      state.focusSessions
        .filter((s) => s.date === todayKey)
        .reduce((sum, s) => sum + s.focusedSeconds, 0),
    [state.focusSessions, todayKey]
  );

  const availableTasks = useMemo(
    () => state.tasks.filter((t) => !t.completed).slice(0, 12),
    [state.tasks]
  );

  const enabledActivities = useMemo(
    () =>
      [...(state.activityTargets ?? [])]
        .filter((a) => !a.archived && a.enabled)
        .sort((a, b) => a.order - b.order),
    [state.activityTargets]
  );

  const activityById = useMemo(
    () => new Map((state.activityTargets ?? []).map((a) => [a.id, a])),
    [state.activityTargets]
  );

  const recentSessions = useMemo(
    () => [...state.focusSessions].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, 6),
    [state.focusSessions]
  );

  const isRunning = timer.status === 'running';
  const isBreak = timer.phase === 'break';

  return (
    <div className="rounded-2xl border border-midnight/12 dark:border-[#F0EDF6]/14 bg-cloud-surface dark:bg-[#1F1E37] p-6 relative overflow-hidden">
      <div className="text-center">
        <span className="specimen-label text-lavender-deep dark:text-[#9DBCD0]">
          Celestial focus dial
        </span>

        {/* Mode switcher: Pomodoro / Stopwatch */}
        <div className="mt-3 inline-flex rounded-lg border border-midnight/12 dark:border-[#F0EDF6]/14 p-0.5 bg-cloud/75 dark:bg-[#17162A]">
          {(['pomodoro', 'stopwatch'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              disabled={isRunning}
              onClick={() => updateActiveTimer((prev) => setTimerMode(prev, mode))}
              className={`px-3 py-1 rounded-md font-mono text-[10.5px] uppercase tracking-[0.06em] transition-colors cursor-pointer disabled:opacity-50 ${
                timer.mode === mode
                  ? 'bg-midnight text-cloud dark:bg-[#9DBCD0] dark:text-[#141326]'
                  : 'text-ink-muted hover:text-midnight dark:text-[#C3BFD4]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        {/* Phase toggle: Focus / Break (break never counts as focus!) */}
        <div className="mt-2 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => updateActiveTimer((prev) => switchTimerPhase(prev, 'focus', Date.now(), false))}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              !isBreak
                ? 'bg-lavender/25 text-midnight dark:bg-[#2A2847] dark:text-[#F0EDF6]'
                : 'text-ink-muted hover:text-midnight dark:text-[#9893B0]'
            }`}
          >
            <Sun className="w-3 h-3" />
            Focus
          </button>
          <button
            type="button"
            onClick={() => updateActiveTimer((prev) => switchTimerPhase(prev, 'break', Date.now(), false))}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              isBreak
                ? 'bg-celestial-mint/30 text-midnight dark:bg-[#2A2847] dark:text-[#A8C7B7]'
                : 'text-ink-muted hover:text-midnight dark:text-[#9893B0]'
            }`}
          >
            <Coffee className="w-3 h-3" />
            Break
          </button>
        </div>

        {/* SVG Celestial Dial */}
        <div className="relative w-44 h-44 mx-auto my-4 flex items-center justify-center">
          <svg viewBox="0 0 180 180" className="w-44 h-44 -rotate-90" aria-hidden="true">
            <circle
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="text-midnight/12 dark:text-[#F0EDF6]/12"
            />
            <circle
              cx="90"
              cy="90"
              r={r - 8}
              fill="none"
              stroke="currentColor"
              strokeWidth="0.8"
              strokeDasharray="2 7"
              className="text-lavender-deep/35 dark:text-[#9DBCD0]/30"
            />
            <circle
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke={isBreak ? '#A8C7B7' : 'url(#focusRingGrad)'}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={offset}
              style={{ transition: 'stroke-dashoffset 0.25s linear' }}
            />
            <defs>
              <linearGradient id="focusRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#9DBCD0" />
                <stop offset="55%" stopColor="#A99ACD" />
                <stop offset="100%" stopColor="#D8A9BD" />
              </linearGradient>
            </defs>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <p
              data-testid="focus-timer-clock"
              className="font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none"
            >
              {formattedClock}
            </p>
            <p className="mt-1.5 font-mono text-[9.5px] tracking-[0.12em] uppercase text-ink-muted dark:text-[#C3BFD4] tabular-nums">
              {isRunning
                ? isBreak
                  ? 'Resting'
                  : 'In flow'
                : timer.status === 'paused'
                ? 'Paused'
                : isBreak
                ? 'Break ready'
                : 'Ready'}
            </p>
            {(focusedMs > 0 || isBreak) && (
              <p
                data-testid="focus-elapsed-readout"
                className="mt-1 font-mono text-[9px] text-lavender-deep dark:text-[#9DBCD0] tabular-nums"
              >
                Focus logged: {formatTimerClock(focusedMs)}
              </p>
            )}
          </div>
        </div>

        <p className="font-mono text-[10px] tracking-[0.06em] uppercase text-ink-muted dark:text-[#C3BFD4] tabular-nums">
          Today: {formatDurationCompact(todayFocusSeconds)} · {state.focusSessions.length} saved
        </p>

        {/* Configurable Pomodoro Durations */}
        {timer.mode === 'pomodoro' && (
          <div className="mt-4 space-y-2 border-y border-midnight/10 dark:border-[#F0EDF6]/10 py-3">
            <div className="flex items-center justify-center gap-1.5">
              {[15, 25, 50].map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={isRunning}
                  onClick={() =>
                    updateActiveTimer((prev) => ({
                      ...prev,
                      focusDurationMinutes: m,
                      accumulatedFocusMs: prev.status === 'idle' ? 0 : prev.accumulatedFocusMs,
                    }))
                  }
                  className={`px-2.5 py-1 rounded-md font-mono text-[11px] tabular-nums cursor-pointer transition-colors disabled:opacity-45 ${
                    timer.focusDurationMinutes === m
                      ? 'bg-midnight text-cloud dark:bg-[#9DBCD0] dark:text-[#141326]'
                      : 'text-ink-muted hover:text-midnight dark:text-[#C3BFD4]'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 text-left pt-1">
              <label className="block">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-muted dark:text-[#9893B0]">
                  Focus (min)
                </span>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={isRunning}
                  value={timer.focusDurationMinutes}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(180, Number(e.target.value) || 25));
                    updateActiveTimer((prev) => ({ ...prev, focusDurationMinutes: v }));
                  }}
                  className="mt-0.5 w-full rounded-md border border-midnight/14 bg-cloud-canvas px-2 py-1 font-mono text-xs tabular-nums dark:bg-[#17162A] dark:border-[#F0EDF6]/14 dark:text-[#F0EDF6]"
                />
              </label>
              <label className="block">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-muted dark:text-[#9893B0]">
                  Break (min)
                </span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  disabled={isRunning}
                  value={timer.breakDurationMinutes}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(60, Number(e.target.value) || 5));
                    updateActiveTimer((prev) => ({ ...prev, breakDurationMinutes: v }));
                  }}
                  className="mt-0.5 w-full rounded-md border border-midnight/14 bg-cloud-canvas px-2 py-1 font-mono text-xs tabular-nums dark:bg-[#17162A] dark:border-[#F0EDF6]/14 dark:text-[#F0EDF6]"
                />
              </label>
            </div>
          </div>
        )}

        {/* Session metadata */}
        <div className="mt-3 space-y-2 text-left">
          <input
            type="text"
            value={timer.label}
            onChange={(e) => updateActiveTimer((prev) => ({ ...prev, label: e.target.value }))}
            placeholder="Session intention (optional)"
            aria-label="Session intention"
            className="w-full rounded-lg border border-midnight/14 bg-cloud-canvas px-2.5 py-1.5 text-xs dark:bg-[#17162A] dark:border-[#F0EDF6]/14 dark:text-[#F0EDF6] outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Focus activity category"
              value={timer.category}
              onChange={(e) => updateActiveTimer((prev) => ({ ...prev, category: e.target.value }))}
              className="rounded-lg border border-midnight/14 bg-cloud-canvas px-2 py-1.5 text-xs dark:bg-[#17162A] dark:border-[#F0EDF6]/14 dark:text-[#F0EDF6]"
            >
              {FOCUS_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Link focus session to task"
              value={timer.linkedTaskId ?? ''}
              onChange={(e) =>
                updateActiveTimer((prev) => ({
                  ...prev,
                  linkedTaskId: e.target.value || undefined,
                }))
              }
              className="rounded-lg border border-midnight/14 bg-cloud-canvas px-2 py-1.5 text-xs dark:bg-[#17162A] dark:border-[#F0EDF6]/14 dark:text-[#F0EDF6]"
            >
              <option value="">No linked task</option>
              {availableTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title.slice(0, 26)}
                </option>
              ))}
            </select>
          </div>
          {enabledActivities.length > 0 && (
            <select
              aria-label="Link focus session to activity target"
              value={timer.activityId ?? ''}
              onChange={(e) => {
                const nextId = e.target.value || undefined;
                const matched = nextId ? activityById.get(nextId) : undefined;
                updateActiveTimer((prev) => ({
                  ...prev,
                  activityId: nextId,
                  category: matched?.focusCategory ?? prev.category,
                }));
              }}
              className="w-full rounded-lg border border-midnight/14 bg-cloud-canvas px-2 py-1.5 text-xs dark:bg-[#17162A] dark:border-[#F0EDF6]/14 dark:text-[#F0EDF6]"
            >
              <option value="">No linked activity target</option>
              {enabledActivities.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.name} ({act.dailyTargetMinutes}m/day)
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Main Actions */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              const now = Date.now();
              updateActiveTimer((prev) =>
                prev.status === 'running' ? pauseTimer(prev, now) : startTimer(prev, now)
              );
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
          >
            {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isRunning ? 'Pause' : timer.status === 'paused' ? 'Resume' : isBreak ? 'Start break' : 'Start focus'}
          </button>

          <button
            type="button"
            disabled={!canSave}
            onClick={() => completeAndSaveFocusSession()}
            title={
              canSave
                ? 'Save this focus session to history (S)'
                : `Focus at least ${MIN_SAVABLE_FOCUS_SECONDS}s to save`
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-celestial-mint-deep/45 text-midnight text-xs font-medium hover:bg-celestial-mint/15 disabled:opacity-40 dark:border-[#A8C7B7]/45 dark:text-[#F0EDF6] cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Save
          </button>

          <button
            type="button"
            onClick={discardActiveTimer}
            aria-label="Discard timer without saving"
            title="Discard timer without saving (R)"
            className="p-2 rounded-lg border border-midnight/16 text-midnight hover:bg-lavender/12 dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Footer Hints & Wake Lock */}
        <div className="mt-3 flex items-center justify-between text-[10px] font-mono text-ink-muted dark:text-[#9893B0] border-t border-midnight/8 dark:border-[#F0EDF6]/10 pt-2.5">
          <span>Space · S save · R reset</span>
          <button
            type="button"
            disabled={!wakeLockSupported}
            onClick={() => setWakeLockOn((v) => !v)}
            className="underline-offset-2 hover:underline disabled:no-underline disabled:opacity-55 cursor-pointer"
          >
            {!wakeLockSupported ? 'Wake lock n/a' : wakeLockOn ? 'Wake lock on' : 'Keep awake'}
          </button>
        </div>
      </div>

      {/* Expandable Recent Session History */}
      <div className="mt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10 pt-2.5">
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          className="w-full flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-muted hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] cursor-pointer"
        >
          <span>Recent sessions ({state.focusSessions.length})</span>
          {historyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {historyOpen && (
          <ul className="mt-2.5 divide-y divide-midnight/8 dark:divide-[#F0EDF6]/8 max-h-56 overflow-y-auto">
            {recentSessions.length === 0 ? (
              <li className="py-2 text-xs text-ink-muted dark:text-[#9893B0]">
                No focus sessions saved yet.
              </li>
            ) : (
              recentSessions.map((s) => (
                <li key={s.id} className="py-2 flex items-start justify-between gap-2 text-left">
                  <div className="min-w-0">
                    <p className="text-xs text-midnight dark:text-[#F0EDF6] truncate">{s.label}</p>
                    <p className="font-mono text-[10px] text-ink-muted dark:text-[#9893B0] tabular-nums">
                      {s.date} · {s.category}
                      {s.activityId ? ` · ${activityById.get(s.activityId)?.name ?? 'Archived activity'}` : ''}
                      {' · '}{formatDurationCompact(s.focusedSeconds)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteFocusSession(s.id)}
                    aria-label={`Delete session ${s.label}`}
                    className="p-1 text-ink-muted hover:text-rose-deep dark:hover:text-[#D8A9BD] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
