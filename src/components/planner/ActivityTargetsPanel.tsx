import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { useUniverse } from '../../hooks/useUniverse';
import {
  calculateDailyActivityProgress,
  getActivityMinutesForDate,
  getActivityTargetMinutesForDate,
} from '../../services/metrics';
import { getLocalDateKey } from '../../services/calculations';
import {
  FOCUS_CATEGORIES,
  MIN_SAVABLE_FOCUS_SECONDS,
  createIdleTimer,
  formatTimerClock,
  getFocusedElapsedMs,
  getRemainingPhaseMs,
  pauseTimer,
  startTimer,
} from '../../services/timer';
import type { ActivityTarget, ActivityTone } from '../../types/universe';
import {
  EmptyState,
  ModalDialog,
  ProgressBar,
  SectionTitle,
  SurfaceCard,
} from '../ui/BotanicalUI';

const TONE_OPTIONS: { value: ActivityTone; label: string }[] = [
  { value: 'lavender', label: 'Dream Lavender' },
  { value: 'honey', label: 'Moonlit Blue' },
  { value: 'sage', label: 'Celestial Mint' },
  { value: 'blush', label: 'Misty Rose' },
  { value: 'forest', label: 'Midnight Indigo' },
];

export function ActivityTargetsPanel({ selectedDate }: { selectedDate: string }) {
  const {
    state,
    todayKey,
    saveActivityTarget,
    toggleActivityTargetEnabled,
    archiveActivityTarget,
    reorderActivityTargets,
    addManualActivityLog,
    deleteManualActivityLog,
    updateActiveTimer,
    completeAndSaveFocusSession,
    pushToast,
  } = useUniverse();

  const [showInactive, setShowInactive] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editing, setEditing] = useState<ActivityTarget | null>(null);

  const [name, setName] = useState('');
  const [targetMins, setTargetMins] = useState('60');
  const [tone, setTone] = useState<ActivityTone>('lavender');
  const [focusCategory, setFocusCategory] = useState('');
  const [supportsManualLog, setSupportsManualLog] = useState(false);
  const [formError, setFormError] = useState('');

  const [manualModalActivity, setManualModalActivity] = useState<ActivityTarget | null>(null);
  const [manualMins, setManualMins] = useState('30');
  const [manualNote, setManualNote] = useState('');
  const [manualError, setManualError] = useState('');

  const rows = useMemo(
    () =>
      calculateDailyActivityProgress(state, selectedDate, {
        includeDisabled: showInactive,
        includeArchived: showInactive,
      }),
    [state, selectedDate, showInactive]
  );

  const allOrdered = useMemo(
    () => [...(state.activityTargets ?? [])].sort((a, b) => a.order - b.order),
    [state.activityTargets]
  );

  const manualLogsForDate = useMemo(
    () =>
      (state.manualActivityLogs ?? [])
        .filter((l) => l.date === selectedDate)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.manualActivityLogs, selectedDate]
  );

  const activityById = useMemo(
    () => new Map(allOrdered.map((a) => [a.id, a])),
    [allOrdered]
  );

  // --- In-row daily countdown timers -------------------------------------
  // There is NO separate standalone timer: the countdown lives inside each
  // activity row and always reflects today's remaining target time
  // (today's target minus today's done). Because every "today" value derives
  // from todayKey, the limit naturally resets at midnight (12:00am).
  const activeTimer = state.activeTimer ?? null;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const targetAutoSavedRef = useRef<string | null>(null);

  const todayRemainingFor = (act: ActivityTarget) =>
    Math.max(
      0,
      getActivityTargetMinutesForDate(act, todayKey) -
        getActivityMinutesForDate(state, act.id, todayKey).totalMinutes
    );

  // Tick for the live countdown while a row countdown is running.
  useEffect(() => {
    if (activeTimer?.status !== 'running') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [activeTimer?.status]);

  const linkedTimerActivity = activeTimer?.activityId
    ? activityById.get(activeTimer.activityId)
    : undefined;
  const linkedRemaining = linkedTimerActivity ? todayRemainingFor(linkedTimerActivity) : null;

  // While idle, keep the armed countdown equal to today's remaining target
  // (updates after manual logs, saves from other devices, and at midnight).
  useEffect(() => {
    if (!activeTimer || activeTimer.mode !== 'target' || activeTimer.status !== 'idle') return;
    if (!linkedTimerActivity) return;
    const desired = Math.max(1, linkedRemaining ?? 0);
    if (activeTimer.focusDurationMinutes === desired) return;
    updateActiveTimer((prev) =>
      prev.mode === 'target' &&
      prev.status === 'idle' &&
      prev.activityId === linkedTimerActivity.id &&
      prev.focusDurationMinutes !== desired
        ? { ...prev, focusDurationMinutes: desired }
        : prev
    );
  }, [activeTimer, linkedTimerActivity, linkedRemaining, updateActiveTimer]);

  // Midnight reset: a countdown started yesterday is stale — re-arm a fresh
  // one for today's remaining target (same activity).
  useEffect(() => {
    if (!activeTimer || activeTimer.mode !== 'target') return;
    if (!activeTimer.sessionStartedAtMs) return;
    if (getLocalDateKey(new Date(activeTimer.sessionStartedAtMs)) === todayKey) return;
    if (!linkedTimerActivity) return;
    updateActiveTimer(() =>
      createIdleTimer({
        mode: 'target',
        phase: 'focus',
        focusDurationMinutes: Math.max(1, todayRemainingFor(linkedTimerActivity)),
        breakDurationMinutes: activeTimer.breakDurationMinutes,
        category: linkedTimerActivity.focusCategory ?? activeTimer.category,
        label: linkedTimerActivity.name,
        activityId: linkedTimerActivity.id,
      })
    );
  }, [todayKey, activeTimer, linkedTimerActivity, updateActiveTimer]);

  // When a row countdown reaches zero, save it right away (awards XP).
  useEffect(() => {
    if (
      !activeTimer ||
      activeTimer.mode !== 'target' ||
      activeTimer.status !== 'running' ||
      activeTimer.phase !== 'focus'
    ) {
      return;
    }
    if (getRemainingPhaseMs(activeTimer, nowMs) > 0) return;
    if (targetAutoSavedRef.current === activeTimer.id) return;
    targetAutoSavedRef.current = activeTimer.id;
    completeAndSaveFocusSession();
  }, [activeTimer, nowMs, completeAndSaveFocusSession]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setTargetMins('60');
    setTone('lavender');
    setFocusCategory('');
    setSupportsManualLog(false);
    setFormError('');
    setEditModalOpen(true);
  };

  const openEdit = (act: ActivityTarget) => {
    setEditing(act);
    setName(act.name);
    setTargetMins(String(act.dailyTargetMinutes));
    setTone(act.tone ?? 'lavender');
    setFocusCategory(act.focusCategory ?? '');
    setSupportsManualLog(Boolean(act.supportsManualLog));
    setFormError('');
    setEditModalOpen(true);
  };

  const handleSaveActivity = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    const parsed = Number(targetMins);
    if (!clean) {
      setFormError('Please enter an activity name.');
      return;
    }
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1440) {
      setFormError('Daily target must be a whole number between 1 and 1440 minutes.');
      return;
    }
    saveActivityTarget({
      id: editing?.id,
      name: clean,
      dailyTargetMinutes: parsed,
      tone,
      focusCategory: focusCategory || undefined,
      supportsManualLog,
    });
    setEditModalOpen(false);
  };

  const openManualLog = (act: ActivityTarget) => {
    setManualModalActivity(act);
    setManualMins('30');
    setManualNote('');
    setManualError('');
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualModalActivity) return;
    const parsed = Number(manualMins);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1440) {
      setManualError('Duration must be a whole number between 1 and 1440 minutes.');
      return;
    }
    addManualActivityLog(manualModalActivity.id, selectedDate, parsed, manualNote);
    setManualModalActivity(null);
  };

  const moveActivity = (id: string, delta: -1 | 1) => {
    const ids = allOrdered.map((a) => a.id);
    const idx = ids.indexOf(id);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ids.length) return;
    const next = [...ids];
    [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
    reorderActivityTargets(next);
  };

  const startActivityTimer = (act: ActivityTarget) => {
    const now = Date.now();
    const remaining = todayRemainingFor(act);
    if (remaining <= 0) {
      pushToast(`${act.name} target already complete today.`, 'sage');
      return;
    }
    const prev = state.activeTimer ?? null;
    if (
      prev &&
      prev.activityId === act.id &&
      prev.mode === 'target' &&
      prev.status !== 'running'
    ) {
      updateActiveTimer((cur) => startTimer(cur, now));
      return;
    }
    // Switching activities banks the previous activity's elapsed session
    // first (when savable), so minutes are never counted into the wrong row.
    if (prev && !(prev.activityId === act.id && prev.mode === 'target')) {
      if (getFocusedElapsedMs(prev, now) >= MIN_SAVABLE_FOCUS_SECONDS * 1000) {
        completeAndSaveFocusSession();
      }
    }
    updateActiveTimer(() =>
      startTimer(
        createIdleTimer({
          mode: 'target',
          phase: 'focus',
          focusDurationMinutes: remaining,
          breakDurationMinutes: 5,
          category: act.focusCategory ?? 'Deep Work',
          label: act.name,
          activityId: act.id,
        }),
        now
      )
    );
  };

  const pauseActivityTimer = () => {
    updateActiveTimer((prev) => pauseTimer(prev, Date.now()));
  };

  const totalTimer = rows
    .filter((r) => r.activity.enabled && !r.activity.archived)
    .reduce((sum, r) => sum + r.timerMinutes, 0);
  const totalManual = rows
    .filter((r) => r.activity.enabled && !r.activity.archived)
    .reduce((sum, r) => sum + r.manualMinutes, 0);
  const totalTarget = rows
    .filter((r) => r.activity.enabled && !r.activity.archived)
    .reduce((sum, r) => sum + r.targetMinutes, 0);

  return (
    <section className="space-y-4">
      <SectionTitle
        index="Daily Rhythm"
        title="Activity Targets"
        meta={`${totalTimer + totalManual}m / ${totalTarget}m total · ${totalTimer}m timer · ${totalManual}m manual${selectedDate === todayKey ? '' : ` · ${selectedDate}`}`}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowInactive((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-midnight/14 text-[11px] font-medium text-ink-muted hover:text-midnight dark:border-[#F0EDF6]/16 dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] cursor-pointer"
            >
              {showInactive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showInactive ? 'Hide paused' : 'Manage all'}
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-midnight text-cloud text-[11px] font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New activity
            </button>
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          title="No active activity targets"
          description="Add a custom activity target or reveal paused activities to restore your daily rhythm."
          actionLabel="New activity"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const act = row.activity;
            const globalIdx = allOrdered.findIndex((a) => a.id === act.id);
            const inactive = !act.enabled || act.archived;
            const isTodayView = selectedDate === todayKey;
            const remainingToday = Math.max(0, row.targetMinutes - row.totalMinutes);
            const rowTimer =
              isTodayView &&
              activeTimer?.activityId === act.id &&
              activeTimer?.mode === 'target'
                ? activeTimer
                : null;
            const rowRemainingMs =
              rowTimer && rowTimer.status !== 'idle'
                ? getRemainingPhaseMs(rowTimer, nowMs)
                : remainingToday * 60_000;
            const timerRunning = rowTimer?.status === 'running';
            const timerPaused = rowTimer?.status === 'paused';
            return (
              <SurfaceCard
                key={act.id}
                muted={inactive}
                className={`p-4 space-y-3 ${inactive ? 'opacity-75' : ''}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6] leading-tight">
                        {act.name}
                      </h3>
                      {act.archived && (
                        <span className="font-mono text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded bg-midnight/8 text-mist-muted dark:bg-[#F0EDF6]/10 dark:text-[#9893B0]">
                          Archived
                        </span>
                      )}
                      {!act.enabled && !act.archived && (
                        <span className="font-mono text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded bg-dream-lavender/15 text-dream-lavender-deep dark:bg-[#2A2847] dark:text-[#C3BFD4]">
                          Disabled
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] tabular-nums text-mist-muted dark:text-[#C3BFD4]">
                      <span className="text-midnight dark:text-[#F0EDF6] font-medium">
                        {row.totalMinutes} / {row.targetMinutes}m
                      </span>
                      <span className="text-moonlit-deep dark:text-[#9DBCD0]">
                        Timer: {row.timerMinutes}m
                      </span>
                      <span className="text-celestial-mint-deep dark:text-[#A8C7B7]">
                        Manual: {row.manualMinutes}m
                      </span>
                    </div>
                    {isTodayView && !inactive && (
                      <div className="mt-1.5 flex items-baseline gap-2">
                        <span
                          data-testid={`activity-countdown-${act.id}`}
                          className={`font-mono text-base tabular-nums ${
                            timerRunning
                              ? 'font-semibold text-midnight dark:text-[#F0EDF6]'
                              : 'text-mist-muted dark:text-[#9893B0]'
                          }`}
                        >
                          {formatTimerClock(rowRemainingMs)}
                        </span>
                        <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-mist-muted dark:text-[#9893B0]">
                          {timerRunning
                            ? 'Counting down'
                            : timerPaused
                            ? 'Paused'
                            : remainingToday <= 0
                            ? 'Target complete'
                            : 'left today'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 shrink-0">
                    {!inactive && isTodayView && remainingToday > 0 && !timerRunning && (
                      <button
                        type="button"
                        onClick={() => startActivityTimer(act)}
                        title={
                          timerPaused
                            ? `Resume ${act.name} countdown`
                            : `Start ${act.name} countdown — today's remaining target`
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-moonlit-deep/35 text-[11px] font-medium text-midnight hover:bg-moonlit/15 dark:border-[#9DBCD0]/40 dark:text-[#F0EDF6] cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {timerPaused ? 'Resume' : 'Start'}
                      </button>
                    )}
                    {!inactive && isTodayView && timerRunning && (
                      <button
                        type="button"
                        onClick={pauseActivityTimer}
                        title={`Pause ${act.name} countdown`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-moonlit-deep/35 text-[11px] font-medium text-midnight hover:bg-moonlit/15 dark:border-[#9DBCD0]/40 dark:text-[#F0EDF6] cursor-pointer"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        Pause
                      </button>
                    )}
                    {!inactive && isTodayView && timerPaused && (
                      <button
                        type="button"
                        onClick={() => completeAndSaveFocusSession()}
                        title={`Save ${act.name} session now (XP for the minutes done)`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-celestial-mint-deep/45 text-[11px] font-medium text-midnight hover:bg-celestial-mint/15 dark:border-[#A8C7B7]/45 dark:text-[#F0EDF6] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Save
                      </button>
                    )}
                    {!inactive && isTodayView && remainingToday <= 0 && !timerRunning && (
                      <span className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-celestial-mint-deep dark:text-[#A8C7B7]">
                        <Check className="w-3.5 h-3.5" />
                        Done
                      </span>
                    )}
                    {!inactive && (act.supportsManualLog || row.manualMinutes > 0) && (
                      <button
                        type="button"
                        onClick={() => openManualLog(act)}
                        title={`Log manual minutes for ${act.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-celestial-mint-deep/40 text-[11px] font-medium text-midnight hover:bg-celestial-mint/15 dark:border-[#A8C7B7]/40 dark:text-[#F0EDF6] cursor-pointer"
                      >
                        <Clock className="w-3 h-3" />
                        +Log
                      </button>
                    )}
                    {!inactive && !act.supportsManualLog && row.manualMinutes === 0 && (
                      <button
                        type="button"
                        onClick={() => openManualLog(act)}
                        title={`Add manual log for ${act.name}`}
                        className="p-1.5 text-ink-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
                        aria-label={`Log manual minutes for ${act.name}`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={globalIdx <= 0}
                      onClick={() => moveActivity(act.id, -1)}
                      aria-label={`Move ${act.name} up`}
                      className="p-1.5 text-ink-muted hover:text-midnight disabled:opacity-30 dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={globalIdx < 0 || globalIdx >= allOrdered.length - 1}
                      onClick={() => moveActivity(act.id, 1)}
                      aria-label={`Move ${act.name} down`}
                      className="p-1.5 text-ink-muted hover:text-midnight disabled:opacity-30 dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActivityTargetEnabled(act.id)}
                      aria-label={act.enabled ? `Disable ${act.name}` : `Enable ${act.name}`}
                      title={act.enabled ? 'Disable activity' : 'Enable activity'}
                      className="p-1.5 text-ink-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      {act.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(act)}
                      aria-label={`Edit ${act.name}`}
                      className="p-1.5 text-ink-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => archiveActivityTarget(act.id)}
                      aria-label={act.archived ? `Restore ${act.name}` : `Archive ${act.name}`}
                      title={act.archived ? 'Restore activity' : 'Archive (preserves history)'}
                      className="p-1.5 text-ink-muted hover:text-misty-rose-deep dark:text-[#9893B0] dark:hover:text-[#D8A9BD] cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <ProgressBar
                  value={row.progressPercent}
                  tone={row.targetMet ? 'sage' : (act.tone ?? 'lavender')}
                  height="h-[5px]"
                  label={`${act.name}: ${row.totalMinutes} of ${row.targetMinutes} minutes`}
                />
              </SurfaceCard>
            );
          })}
        </div>
      )}

      {/* Manual Logs for Selected Date (separately identifiable & deletable) */}
      {manualLogsForDate.length > 0 && (
        <SurfaceCard muted className="p-4 space-y-2">
          <p className="specimen-label text-celestial-mint-deep dark:text-[#A8C7B7]">
            Manual logs on {selectedDate} ({manualLogsForDate.length})
          </p>
          <ul className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10">
            {manualLogsForDate.map((log) => (
              <li key={log.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-medium text-midnight dark:text-[#F0EDF6]">
                    {activityById.get(log.activityId)?.name ?? 'Archived activity'}
                  </span>
                  <span className="ml-2 font-mono text-[10.5px] text-celestial-mint-deep dark:text-[#A8C7B7] tabular-nums">
                    +{log.durationMinutes}m manual
                  </span>
                  {log.note && (
                    <span className="ml-2 text-mist-muted dark:text-[#9893B0] truncate">
                      — {log.note}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => deleteManualActivityLog(log.id)}
                  aria-label="Delete manual activity log"
                  className="p-1 text-ink-muted hover:text-misty-rose-deep dark:hover:text-[#D8A9BD] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </li>
            ))}
          </ul>
        </SurfaceCard>
      )}

      {/* Create / Edit Activity Modal */}
      <ModalDialog
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={editing ? 'Edit activity target' : 'New activity target'}
        description="Historical focus sessions and manual logs are always preserved."
      >
        <form onSubmit={handleSaveActivity} className="space-y-4">
          {formError && (
            <p className="text-xs text-rose-deep dark:text-[#D8A9BD] border border-rose-deep/35 bg-misty-rose/15 px-3 py-2 rounded-lg">
              {formError}
            </p>
          )}
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">
              Activity name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Quran Study, Design Practice"
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">
                Daily target (min)
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                step={1}
                value={targetMins}
                onChange={(e) => setTargetMins(e.target.value)}
                className="w-full font-mono rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">
                Visual tone
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as ActivityTone)}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              >
                {TONE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">
              Default focus timer category (optional)
            </label>
            <select
              value={focusCategory}
              onChange={(e) => setFocusCategory(e.target.value)}
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            >
              <option value="">Keep current category</option>
              {FOCUS_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2.5 text-xs text-midnight dark:text-[#F0EDF6] cursor-pointer">
            <input
              type="checkbox"
              checked={supportsManualLog}
              onChange={(e) => setSupportsManualLog(e.target.checked)}
              className="rounded border-midnight/25"
            />
            Show quick manual logging button (e.g. Walking, Workout)
          </label>
          <div className="flex justify-end gap-3 pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <button
              type="button"
              onClick={() => setEditModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-midnight/18 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-xs bg-midnight text-cloud dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              {editing ? 'Save changes' : 'Create activity'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Manual Minute Log Modal */}
      <ModalDialog
        open={Boolean(manualModalActivity)}
        onClose={() => setManualModalActivity(null)}
        title={`Log ${manualModalActivity?.name ?? 'activity'}`}
        description={`Recorded separately from Focus Timer sessions on ${selectedDate}.`}
        size="sm"
      >
        <form onSubmit={handleSaveManual} className="space-y-4">
          {manualError && (
            <p className="text-xs text-rose-deep dark:text-[#D8A9BD] border border-rose-deep/35 bg-misty-rose/15 px-3 py-2 rounded-lg">
              {manualError}
            </p>
          )}
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">
              Duration (minutes)
            </label>
            <input
              type="number"
              min={1}
              max={1440}
              step={1}
              value={manualMins}
              onChange={(e) => setManualMins(e.target.value)}
              className="w-full font-mono rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
            />
          </div>
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">
              Note (optional)
            </label>
            <input
              type="text"
              value={manualNote}
              onChange={(e) => setManualNote(e.target.value)}
              placeholder="e.g. Evening walk by the lake"
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <button
              type="button"
              onClick={() => setManualModalActivity(null)}
              className="px-4 py-2 rounded-lg border border-midnight/18 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-xs bg-midnight text-cloud dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              Save log
            </button>
          </div>
        </form>
      </ModalDialog>
    </section>
  );
}
