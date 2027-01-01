import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Coins,
  Moon,
  Play,
  Plus,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { formatLongDate } from '../services/calculations';
import {
  NAMAJ_MILESTONES,
  PRAYER_LABELS,
  PRAYER_ORDER,
  calculateDailyActivityProgress,
  calculateDerivedGoalProgress,
  calculateNamajStreaks,
  evaluateAchievements,
  evaluateDailyCompletionStatus,
  getActivityBadgeProgress,
  getActivityProfileXpReward,
  getLinkedTasksForGoal,
  getNamajDayCount,
  getTotalCompletedPrayers,
} from '../services/metrics';
import { getActivityCoinReward } from '../services/gardenEngine';
import { FocusTimerCard } from '../components/planner/FocusTimerCard';
import { LivingDreamscapeHero } from '../components/home/LivingDreamscapeHero';
import { BadgeEmblem, CollectibleBadgeCard, inferBadgeFamily } from '../components/ui/BadgeEmblem';
import {
  BotanicalRule,
  ModalDialog,
  ProgressBar,
  SectionTitle,
  StatMetric,
  SurfaceCard,
} from '../components/ui/BotanicalUI';
import type { ActivityTarget, PrayerName } from '../types/universe';

const PRAYER_ICONS: Record<PrayerName, React.ComponentType<{ className?: string }>> = {
  fajr: Sunrise,
  dhuhr: Sun,
  asr: Sun,
  maghrib: Sunset,
  isha: Moon,
};

export function HomePage() {
  const {
    state,
    todayKey,
    setRoute,
    levelInfo,
    saveTask,
    toggleTaskComplete,
    togglePrayer,
    addManualActivityLog,
    updateActiveTimer,
    updateSettings,
    pushToast,
  } = useUniverse();

  const focusCenterRef = useRef<HTMLDivElement>(null);

  // Quick task creation state
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [quickTaskMins, setQuickTaskMins] = useState('30');

  // Arrange View widget customization (backed by settings.hiddenWidgets)
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const hiddenWidgets = state.settings.hiddenWidgets ?? [];
  const showWidget = (id: string) => !hiddenWidgets.includes(id);
  const toggleWidget = (id: string) => {
    const next = hiddenWidgets.includes(id)
      ? hiddenWidgets.filter((w) => w !== id)
      : [...hiddenWidgets, id];
    updateSettings({ hiddenWidgets: next });
  };

  // Quick manual log modal (Walking / Workout)
  const [manualActivity, setManualActivity] = useState<ActivityTarget | null>(null);
  const [manualMins, setManualMins] = useState('30');
  const [manualNote, setManualNote] = useState('');
  const [manualError, setManualError] = useState('');

  const dailyStatus = useMemo(
    () => evaluateDailyCompletionStatus(state, todayKey),
    [state, todayKey]
  );

  const activityRows = useMemo(
    () => calculateDailyActivityProgress(state, todayKey),
    [state, todayKey]
  );

  const todayTasks = useMemo(
    () =>
      state.tasks
        .filter((t) => t.date === todayKey)
        .sort((a, b) => Number(a.completed) - Number(b.completed)),
    [state.tasks, todayKey]
  );
  const pendingTasksCount = todayTasks.filter((t) => !t.completed).length;
  const completedTasksCount = todayTasks.filter((t) => t.completed).length;

  const namajLogs = state.namajLogs ?? {};
  const todayNamaj = namajLogs[todayKey];
  const todayPrayers = todayNamaj
    ? todayNamaj.prayers
    : { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false };
  const namajCount = getNamajDayCount(todayNamaj);
  const namajPercent = Math.round((namajCount / 5) * 100);
  const namajStreaks = useMemo(() => calculateNamajStreaks(namajLogs), [namajLogs]);
  const totalPrayers = useMemo(() => getTotalCompletedPrayers(namajLogs), [namajLogs]);
  const nextNamajMilestone = NAMAJ_MILESTONES.find((m) => totalPrayers < m);

  const achievementEvals = useMemo(
    () => evaluateAchievements(state, todayKey),
    [state, todayKey]
  );
  const achById = useMemo(
    () => new Map(state.forest.achievements.map((a) => [a.id, a])),
    [state.forest.achievements]
  );
  const recentUnlocked = useMemo(
    () =>
      achievementEvals
        .filter((ev) => achById.get(ev.id)?.unlocked)
        .sort((a, b) =>
          (achById.get(b.id)?.unlockedDate ?? '').localeCompare(
            achById.get(a.id)?.unlockedDate ?? ''
          )
        )
        .slice(0, 4),
    [achievementEvals, achById]
  );
  const nextBadges = useMemo(
    () =>
      achievementEvals
        .filter((ev) => !achById.get(ev.id)?.unlocked && ev.current > 0)
        .sort((a, b) => b.current / Math.max(1, b.target) - a.current / Math.max(1, a.target))
        .slice(0, 4),
    [achievementEvals, achById]
  );

  const upcomingEvents = useMemo(
    () =>
      [...state.events]
        .filter((e) => e.date >= todayKey)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 4),
    [state.events, todayKey]
  );
  const activeGoals = useMemo(
    () => state.goals.filter((g) => g.status !== 'archived').slice(0, 3),
    [state.goals]
  );

  const handleQuickTask = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickTaskTitle.trim();
    if (!clean) return;
    saveTask({
      title: clean,
      date: todayKey,
      durationMinutes: Math.max(5, Math.min(720, Math.round(Number(quickTaskMins) || 30))),
      category: 'Personal',
      priority: 'medium',
      completed: false,
      recurring: 'none',
    });
    setQuickTaskTitle('');
  };

  const handleStartActivityFocus = (act: ActivityTarget) => {
    updateActiveTimer((prev) => ({
      ...prev,
      activityId: act.id,
      category: act.focusCategory ?? prev.category,
      label: prev.label.trim() ? prev.label : act.name,
    }));
    pushToast(`Focus Center linked to ${act.name}.`, 'sage');
    focusCenterRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualActivity) return;
    const mins = Number(manualMins);
    if (!Number.isInteger(mins) || mins < 1 || mins > 1440) {
      setManualError('Enter a whole number between 1 and 1440 minutes.');
      return;
    }
    addManualActivityLog(manualActivity.id, todayKey, mins, manualNote);
    setManualActivity(null);
  };

  const totalActivityMinutesToday = activityRows.reduce((s, r) => s + r.totalMinutes, 0);
  const totalActivityTargetToday = activityRows.reduce((s, r) => s + r.targetMinutes, 0);
  const overallActivityPct =
    totalActivityTargetToday > 0
      ? Math.min(100, Math.round((totalActivityMinutesToday / totalActivityTargetToday) * 100))
      : 0;

  return (
    <div className="space-y-10 md:space-y-12">
      {/* A. Daily Welcome & Overview */}
      <LivingDreamscapeHero
        userName={state.settings.name}
        completedCount={dailyStatus.activitiesDone}
        activeGoalCount={Math.max(1, dailyStatus.activitiesTotal)}
        restCount={0}
        completionPercent={overallActivityPct}
        level={levelInfo.level}
        levelTitle={levelInfo.title}
        xpIntoLevel={levelInfo.xpIntoLevel}
        totalForNextLevel={levelInfo.totalForNextLevel}
        reducedMotion={state.settings.reducedMotion}
        onOpenGarden={() => setRoute('garden')}
        onNavigate={setRoute}
        onCustomize={() => setCustomizeOpen(true)}
      />

      {/* Perfect Day / Daily Champion Special Completion Banner */}
      {(dailyStatus.isPerfectDay || dailyStatus.isDailyChampion) && (
        <SurfaceCard
          framed
          className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-[#A99ACD]/18 via-[#9DBCD0]/16 to-[#A8C7B7]/20 dark:from-[#2A2847] dark:via-[#223438]/75 dark:to-[#1F1E37]"
        >
          <div className="flex items-center gap-3.5">
            <BadgeEmblem
              family={dailyStatus.isGoldenDay ? 'golden_day' : dailyStatus.isPerfectDay ? 'perfect_day' : 'daily_champion'}
              unlocked
              size={46}
            />
            <div>
              <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                {formatLongDate()}
              </span>
              <h2 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] leading-tight">
                {dailyStatus.isGoldenDay
                  ? 'Golden Day Achieved'
                  : dailyStatus.isPerfectDay
                  ? 'Perfect Day — All Activities & 5 Prayers Complete'
                  : 'Daily Champion — All 5 Activity Targets Complete'}
              </h2>
            </div>
          </div>
          <span className="font-mono text-[10.5px] sm:text-xs text-celestial-mint-deep dark:text-[#A8C7B7] shrink-0 text-right tabular-nums">
            {dailyStatus.isGoldenDay
              ? 'Golden Day +100 XP (one-time) · Perfect Day +75 XP (one-time) · Daily Champion +30 XP · +20 Coins today'
              : dailyStatus.isPerfectDay
              ? 'Perfect Day +75 XP (one-time) · Daily Champion +30 XP · +20 Coins today'
              : 'Daily Champion: +30 XP · +20 Garden Coins today'}
          </span>
        </SurfaceCard>
      )}

      {showWidget('welcome') && (
      <section aria-label="Daily overview metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-x-7 gap-y-5">
        <StatMetric
          label="Daily commitments"
          value={`${dailyStatus.activitiesDone} / ${dailyStatus.activitiesTotal}`}
          hint={`${totalActivityMinutesToday} / ${totalActivityTargetToday}m (${overallActivityPct}%)`}
          onClick={() => setRoute('planner')}
        />
        <StatMetric
          label="Today's Namaj"
          value={`${namajCount} / 5`}
          hint={`${namajPercent}% · ${namajStreaks.current}d streak`}
          onClick={() => setRoute('peace')}
        />
        <StatMetric
          label="Profile XP"
          value={state.forest.xp.toLocaleString()}
          hint={`Lvl ${levelInfo.level} · ${levelInfo.title}`}
          onClick={() => setRoute('forest')}
        />
        <StatMetric
          label="Garden Coins"
          value={state.garden.coins.toLocaleString()}
          hint="Open My Garden"
          onClick={() => setRoute('garden')}
        />
      </section>
      )}

      {/* Main Two-Column Command Center */}
      <div className="grid lg:grid-cols-12 gap-9 lg:gap-11 items-start">
        <div className="lg:col-span-7 space-y-10">
          {/* B. Today's Planner */}
          {showWidget('planner') && (
          <section>
            <SectionTitle
              index="B. Planner"
              title="Today's Planner"
              meta={`${pendingTasksCount} pending · ${completedTasksCount} completed`}
              action={
                <button
                  type="button"
                  onClick={() => setRoute('planner')}
                  className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
                >
                  Open planner
                </button>
              }
            />

            <form onSubmit={handleQuickTask} className="flex flex-wrap sm:flex-nowrap gap-2 mb-4">
              <input
                type="text"
                value={quickTaskTitle}
                onChange={(e) => setQuickTaskTitle(e.target.value)}
                placeholder="Add a quick task for today..."
                aria-label="Quick task title"
                className="flex-1 min-w-[180px] rounded-lg px-3 py-2 text-xs bg-cloud-surface border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] outline-none"
              />
              <input
                type="number"
                min={5}
                max={720}
                value={quickTaskMins}
                onChange={(e) => setQuickTaskMins(e.target.value)}
                aria-label="Task duration in minutes"
                className="w-20 font-mono rounded-lg px-2.5 py-2 text-xs bg-cloud-surface border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
              <button
                type="submit"
                disabled={!quickTaskTitle.trim()}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum disabled:opacity-40 dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>

            {todayTasks.length === 0 ? (
              <p className="quote-italic text-base text-plum/80 dark:text-[#C3BFD4] py-3">
                No tasks scheduled for today yet. Add one above or open My Planner.
              </p>
            ) : (
              <ul className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                {todayTasks.map((task) => {
                  const overdue = Boolean(task.deadline && !task.completed && task.deadline < todayKey);
                  return (
                    <li key={task.id} className="py-3 flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleTaskComplete(task.id)}
                        aria-label={`Toggle ${task.title}`}
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                          task.completed
                            ? 'bg-dream-lavender-deep border-dream-lavender-deep text-cloud-surface dark:bg-[#A99ACD] dark:border-[#A99ACD] dark:text-[#141326]'
                            : 'border-midnight/25 dark:border-[#F0EDF6]/28'
                        }`}
                      >
                        {task.completed && <Check className="w-3 h-3" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium ${
                            task.completed
                              ? 'line-through text-mist-muted dark:text-[#9893B0]'
                              : 'text-midnight dark:text-[#F0EDF6]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] mt-0.5 tabular-nums">
                          {task.durationMinutes}m · {task.priority} priority
                          {task.deadline ? (
                            <span className={overdue ? ' text-misty-rose-deep dark:text-[#D8A9BD]' : ''}>
                              {' · '}{overdue ? 'Overdue ' : 'Due '}{task.deadline}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          )}

          {/* C. Daily Commitments (5 Default + Enabled Activities) */}
          {showWidget('commitments') && (
          <section>
            <SectionTitle
              index="C. Daily Commitments"
              title="Activity Targets"
              meta={`${dailyStatus.activitiesDone} / ${dailyStatus.activitiesTotal} complete · ${totalActivityMinutesToday}m / ${totalActivityTargetToday}m`}
              action={
                <button
                  type="button"
                  onClick={() => setRoute('planner')}
                  className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
                >
                  Manage targets
                </button>
              }
            />
            <div className="space-y-3.5">
              {activityRows.map((row) => {
                const act = row.activity;
                const coins = getActivityCoinReward(act);
                const xp = getActivityProfileXpReward(act);
                const badge = getActivityBadgeProgress(state, act.id);

                return (
                  <SurfaceCard key={act.id} className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6] leading-tight">
                            {act.name}
                          </h3>
                          {row.targetMet && (
                            <span className="font-mono text-[9.5px] uppercase px-2 py-0.5 rounded-full bg-celestial-mint/25 text-celestial-mint-deep dark:bg-[#223438] dark:text-[#A8C7B7]">
                              Target met
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[10.5px] text-mist-muted dark:text-[#C3BFD4] mt-0.5 tabular-nums">
                          {row.totalMinutes} / {row.targetMinutes}m ({row.progressPercent}%) · +{coins} Coins · +{xp} XP
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartActivityFocus(act)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-midnight text-cloud-surface text-[11px] font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                        >
                          <Play className="w-3 h-3" /> Focus
                        </button>
                        {act.supportsManualLog && (
                          <button
                            type="button"
                            onClick={() => {
                              setManualActivity(act);
                              setManualMins('30');
                              setManualNote('');
                              setManualError('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-celestial-mint-deep/40 text-[11px] font-medium text-midnight hover:bg-celestial-mint/15 dark:border-[#A8C7B7]/40 dark:text-[#F0EDF6] cursor-pointer"
                          >
                            <Clock className="w-3 h-3" /> +Log
                          </button>
                        )}
                      </div>
                    </div>

                    <ProgressBar
                      value={row.progressPercent}
                      tone={row.targetMet ? 'sage' : (act.tone ?? 'lavender')}
                      height="h-[5px]"
                      label={`${act.name} daily progress`}
                    />

                    {(badge.currentTier || badge.nextTier) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] font-mono text-mist-muted dark:text-[#9893B0] tabular-nums">
                        <span>
                          Badge:{' '}
                          <strong className="text-midnight dark:text-[#F0EDF6] font-medium">
                            {badge.currentTier ? badge.currentTier.title : 'Unranked'}
                          </strong>
                        </span>
                        <span>
                          {badge.nextTier
                            ? `Next: ${badge.nextTier.title} (${badge.completedDays}/${badge.nextTier.daysRequired}d)`
                            : `Mastered (${badge.completedDays}d)`}
                        </span>
                      </div>
                    )}
                  </SurfaceCard>
                );
              })}
            </div>
          </section>
          )}

          {/* D. Today's Namaj */}
          {showWidget('namaj') && (
          <section>
            <SectionTitle
              index="D. Stillness & Devotion"
              title="Today's Namaj"
              meta={`${namajCount}/5 completed (${namajPercent}%) · ${namajStreaks.current}d streak${nextNamajMilestone ? ` · Next milestone ${nextNamajMilestone}` : ''}`}
              action={
                <button
                  type="button"
                  onClick={() => setRoute('peace')}
                  className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
                >
                  Open My Peace
                </button>
              }
            />
            <SurfaceCard className="p-5 space-y-4">
              <ProgressBar
                value={namajPercent}
                tone={namajCount === 5 ? 'sage' : 'lavender'}
                height="h-[5px]"
              />
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {PRAYER_ORDER.map((prayer) => {
                  const done = todayPrayers[prayer];
                  const Icon = PRAYER_ICONS[prayer];
                  return (
                    <button
                      key={prayer}
                      type="button"
                      onClick={() => togglePrayer(todayKey, prayer)}
                      aria-pressed={done}
                      className={`rounded-xl border px-3 py-3 text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        done
                          ? 'bg-dream-lavender/22 border-dream-lavender-deep/45 dark:bg-[#2A2847] dark:border-[#9DBCD0]/45'
                          : 'bg-cloud-canvas/70 border-midnight/12 hover:border-dream-lavender-deep/35 dark:bg-[#17162A] dark:border-[#F0EDF6]/12'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className="w-3.5 h-3.5 text-dream-lavender-deep dark:text-[#9DBCD0] shrink-0" />
                        <span className="font-serif-display text-base text-midnight dark:text-[#F0EDF6] truncate">
                          {PRAYER_LABELS[prayer]}
                        </span>
                      </div>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          done
                            ? 'bg-midnight border-midnight text-cloud-surface dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                            : 'border-midnight/25 dark:border-[#F0EDF6]/25'
                        }`}
                      >
                        {done && <Check className="w-2.5 h-2.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </SurfaceCard>
          </section>
          )}
        </div>

        {/* Secondary Column: Focus Center, Achievement Showcase, Upcoming Events & Goals */}
        <aside className="lg:col-span-5 space-y-9">
          {/* E. Focus Center */}
          {showWidget('focus') && (
          <section ref={focusCenterRef}>
            <SectionTitle
              index="E. Focus Center"
              title="Celestial Timer"
              meta="Pomodoro & Stopwatch linked to activities"
            />
            <FocusTimerCard />
          </section>
          )}

          {/* F. Achievement Showcase */}
          {showWidget('achievements') && (
          <section className="space-y-4">
            <SectionTitle
              index="F. Artifacts"
              title="Achievement Showcase"
              meta={`${state.forest.achievements.filter((a) => a.unlocked).length} unlocked`}
              action={
                <button
                  type="button"
                  onClick={() => setRoute('forest')}
                  className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
                >
                  View All Achievements
                </button>
              }
            />

            <div className="grid grid-cols-2 gap-3">
              <SurfaceCard className="p-3.5 flex items-center gap-2.5">
                <Award className="w-4 h-4 text-dream-lavender-deep dark:text-[#9DBCD0] shrink-0" />
                <div>
                  <p className="specimen-label text-[9px] text-mist-muted dark:text-[#9893B0]">Profile XP</p>
                  <p className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6] tabular-nums">
                    {state.forest.xp.toLocaleString()}
                  </p>
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-3.5 flex items-center gap-2.5">
                <Coins className="w-4 h-4 text-[#9E7B3B] dark:text-[#F5E6BE] shrink-0" />
                <div>
                  <p className="specimen-label text-[9px] text-mist-muted dark:text-[#9893B0]">Garden Coins</p>
                  <p className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6] tabular-nums">
                    {state.garden.coins.toLocaleString()}
                  </p>
                </div>
              </SurfaceCard>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl border border-midnight/12 dark:border-[#F0EDF6]/14 p-3 flex items-center gap-2.5 bg-cloud-surface dark:bg-[#1F1E37]">
                <BadgeEmblem family="daily_champion" unlocked={dailyStatus.isDailyChampion} size={32} />
                <div>
                  <p className="font-medium text-midnight dark:text-[#F0EDF6]">Daily Champion</p>
                  <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0]">
                    {dailyStatus.isDailyChampion ? 'Done today · +30 XP · +20 Coins' : `${dailyStatus.activitiesDone}/${dailyStatus.activitiesTotal} activities · daily bonus`}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-midnight/12 dark:border-[#F0EDF6]/14 p-3 flex items-center gap-2.5 bg-cloud-surface dark:bg-[#1F1E37]">
                <BadgeEmblem family="perfect_day" unlocked={dailyStatus.isPerfectDay} size={32} />
                <div>
                  <p className="font-medium text-midnight dark:text-[#F0EDF6]">Perfect Day</p>
                  <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0]">
                    {dailyStatus.isPerfectDay ? 'Unlocked today · +75 XP once' : `${namajCount}/5 Namaj · one-time +75 XP`}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-midnight/12 dark:border-[#F0EDF6]/14 p-3 flex items-center gap-2.5 bg-cloud-surface dark:bg-[#1F1E37]">
                <BadgeEmblem family="golden_day" unlocked={dailyStatus.isGoldenDay} size={32} />
                <div>
                  <p className="font-medium text-midnight dark:text-[#F0EDF6]">Golden Day</p>
                  <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0]">
                    {dailyStatus.isGoldenDay ? 'Unlocked today · +100 XP once' : 'Perfect Day + reflection/task · +100 XP'}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-mist-muted dark:text-[#9893B0]">
              Golden Day = Perfect Day plus a Journal/Diary reflection or a completed Planner task on the same local date.
              Daily Champion and Perfect Day count only your enabled, non-archived default commitments (disabled or archived defaults are excused; custom activities do not count).
              Daily Champion repeats daily (+30 XP, +20 Coins); Perfect Day (+75 XP) and Golden Day (+100 XP) are one-time achievements.
            </p>

            {(recentUnlocked.length > 0 || nextBadges.length > 0) && (
              <div className="space-y-2.5">
                {[...recentUnlocked.slice(0, 2), ...nextBadges.slice(0, 2)].map((ev) => {
                  const saved = achById.get(ev.id);
                  return (
                    <CollectibleBadgeCard
                      key={ev.id}
                      id={ev.id}
                      title={ev.title}
                      description={ev.description}
                      unlocked={Boolean(saved?.unlocked)}
                      unlockedDate={saved?.unlockedDate}
                      current={ev.current}
                      target={ev.target}
                      xpBonus={ev.xpBonus}
                    />
                  );
                })}
              </div>
            )}
          </section>
          )}

          {/* G. Upcoming Events & Goals */}
          {showWidget('horizon') && (
          <section className="space-y-6">
            <div>
              <SectionTitle
                index="G. Horizon"
                title="Upcoming Events"
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('calendar')}
                    className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
                  >
                    Calendar
                  </button>
                }
              />
              {upcomingEvents.length === 0 ? (
                <p className="text-xs text-mist-muted dark:text-[#9893B0]">No upcoming events scheduled.</p>
              ) : (
                <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                  {upcomingEvents.map((ev) => (
                    <li key={ev.id} className="py-2.5 flex items-baseline justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-midnight dark:text-[#F0EDF6] truncate">{ev.title}</p>
                        <p className="text-[11px] text-mist-muted dark:text-[#9893B0]">{ev.category}</p>
                      </div>
                      <span className="font-mono text-[10.5px] tabular-nums text-mist-muted dark:text-[#9DBCD0] shrink-0">
                        {ev.date.slice(5)} · {ev.startTime}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <SectionTitle
                title="Goal Progress"
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('goals')}
                    className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
                  >
                    All goals
                  </button>
                }
              />
              <div className="space-y-3.5">
                {activeGoals.map((goal, idx) => {
                  const linked = getLinkedTasksForGoal(goal, state.tasks);
                  const progress = calculateDerivedGoalProgress(goal, linked);
                  const tones: ('sage' | 'lavender' | 'blush')[] = ['sage', 'lavender', 'blush'];
                  return (
                    <div key={goal.id} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] truncate">
                          {goal.title}
                        </span>
                        <span className="font-mono text-xs text-mist-muted dark:text-[#C3BFD4] tabular-nums shrink-0">
                          {progress}%
                        </span>
                      </div>
                      <ProgressBar value={progress} tone={tones[idx % 3]} />
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
          )}
        </aside>
      </div>

      <BotanicalRule className="pt-2" />
      <p className="text-center quote-italic text-sm text-mist-muted dark:text-[#9893B0]">
        “Grow gently. Live fully.”
      </p>

      {/* Quick Manual Log Modal for Walking / Workout */}
      <ModalDialog
        open={Boolean(manualActivity)}
        onClose={() => setManualActivity(null)}
        title={`Log ${manualActivity?.name ?? 'activity'}`}
        description={`Recorded separately from Focus Timer sessions on ${todayKey}.`}
        size="sm"
      >
        <form onSubmit={handleSaveManual} className="space-y-4">
          {manualError && (
            <p className="text-xs text-misty-rose-deep dark:text-[#D8A9BD] border border-misty-rose-deep/35 bg-misty-rose/15 px-3 py-2 rounded-lg">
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
              placeholder="e.g. Evening walk"
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <button
              type="button"
              onClick={() => setManualActivity(null)}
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

      {/* Arrange View — restore widget customization backed by hiddenWidgets */}
      <ModalDialog
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Arrange your sanctuary"
        description="Choose which sections appear on your home horizon."
        size="sm"
      >
        <div className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10">
          {[
            { id: 'welcome', label: 'Welcome & overview metrics' },
            { id: 'planner', label: "Today's planner" },
            { id: 'commitments', label: 'Daily commitments (activity targets)' },
            { id: 'namaj', label: "Today's Namaj" },
            { id: 'focus', label: 'Focus center timer' },
            { id: 'achievements', label: 'Achievement showcase' },
            { id: 'horizon', label: 'Upcoming events & goals' },
          ].map((w) => {
            const visible = showWidget(w.id);
            return (
              <label key={w.id} className="flex items-center justify-between gap-3 py-3 cursor-pointer">
                <span className="text-sm text-midnight dark:text-[#F0EDF6]">{w.label}</span>
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={() => toggleWidget(w.id)}
                  className="w-4 h-4 accent-[#6D5D9B]"
                />
              </label>
            );
          })}
        </div>
      </ModalDialog>
    </div>
  );
}
