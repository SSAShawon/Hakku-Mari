import React, { useMemo, useState } from 'react';
import {
  Check,
  Droplets,
  Moon,
  Plus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useUniverse } from '../hooks/useUniverse';
import {
  calculateGoalProgress,
  calculateLifeBalance,
  formatHoursMinutes,
  getDailyHabitStats,
  getHabitProgressRatio,
  getWeeklyHabitSeries,
  isHabitCompletedOn,
  isHabitRestOn,
} from '../services/calculations';
import {
  BotanicalRule,
  CornerSprig,
  FlowerIllustration,
  ModalDialog,
  ProgressBar,
  SectionTitle,
  StatMetric,
  SurfaceCard,
} from '../components/ui/BotanicalUI';
import { LivingDreamscapeHero } from '../components/home/LivingDreamscapeHero';
import type { MoodType } from '../types/universe';

const MOOD_LABELS: Record<MoodType, string> = {
  rough: 'Rough',
  low: 'Low',
  okay: 'Okay',
  good: 'Good',
  great: 'Great',
};

export function HomePage() {
  const {
    state,
    todayKey,
    setRoute,
    toggleHabitComplete,
    pourWaterGlass,
    toggleTaskComplete,
    saveJournalEntry,
    updateSettings,
    levelInfo,
  } = useUniverse();

  const [quickMood, setQuickMood] = useState<MoodType>(state.journalEntries[0]?.mood ?? 'good');
  const [quickNote, setQuickNote] = useState('');
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const habitStats = useMemo(() => getDailyHabitStats(state.habits, todayKey), [state.habits, todayKey]);
  const weeklySeries = useMemo(() => getWeeklyHabitSeries(state.habits), [state.habits]);
  const lifeBalance = useMemo(() => calculateLifeBalance(state, todayKey), [state, todayKey]);

  const activeHabits = useMemo(
    () => state.habits.filter((h) => !h.archived && !h.paused),
    [state.habits]
  );

  const todayWater = state.waterLogs[todayKey] ?? {
    date: todayKey,
    glasses: 0,
    mlPerGlass: 250,
    goalGlasses: 8,
    entries: [],
  };

  const latestSleep = state.sleepLogs[0];
  const todayTasks = useMemo(
    () => state.tasks.filter((t) => t.date === todayKey),
    [state.tasks, todayKey]
  );
  const upcomingEvents = useMemo(
    () => [...state.events].filter((e) => e.date >= todayKey).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4),
    [state.events, todayKey]
  );
  const hidden = state.settings.hiddenWidgets;
  const showWidget = (id: string) => !hidden.includes(id);

  const toggleWidget = (id: string) => {
    const next = hidden.includes(id) ? hidden.filter((w) => w !== id) : [...hidden, id];
    updateSettings({ hiddenWidgets: next });
  };

  const handleQuickJournal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickNote.trim();
    if (!trimmed) return;
    saveJournalEntry({
      date: todayKey,
      title: trimmed.length > 48 ? `${trimmed.slice(0, 45)}...` : trimmed,
      mood: quickMood,
      energy: 4,
      goodThings: ['', '', ''],
      body: trimmed,
      tags: ['quick note'],
    });
    setQuickNote('');
  };

  const activeGoalCount = Math.max(1, habitStats.activeCount - habitStats.restCount);

  return (
    <div className="space-y-9 md:space-y-12">
      {/* Time-Based Living Dreamscape Hero Portal */}
      <LivingDreamscapeHero
        userName={state.settings.name}
        completedCount={habitStats.completedCount}
        activeGoalCount={activeGoalCount}
        restCount={habitStats.restCount}
        completionPercent={habitStats.percentage}
        level={levelInfo.level}
        levelTitle={levelInfo.title}
        xpIntoLevel={levelInfo.xpIntoLevel}
        totalForNextLevel={levelInfo.totalForNextLevel}
        reducedMotion={state.settings.reducedMotion}
        onOpenGarden={() => setRoute('garden')}
        onNavigate={setRoute}
        onCustomize={() => setCustomizeOpen(true)}
      />

      {/* Open Unboxed Horizon Ledger Metrics */}
      <section aria-label="Daily overview metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-x-7 gap-y-5">
        <StatMetric
          label="Blooms open"
          value={`${habitStats.completedCount} / ${activeGoalCount}`}
          hint={`${habitStats.percentage}% tended today`}
          onClick={() => setRoute('garden')}
        />
        <StatMetric
          label="Water poured"
          value={`${todayWater.glasses} / ${todayWater.goalGlasses}`}
          hint={`${todayWater.glasses * todayWater.mlPerGlass} ml recorded`}
          onClick={() => setRoute('health')}
        />
        <StatMetric
          label="Last night's rest"
          value={latestSleep ? formatHoursMinutes(latestSleep.durationHours) : '—'}
          hint={latestSleep ? `Quality ${latestSleep.quality} of 5` : 'Open sleep log'}
          onClick={() => setRoute('health')}
        />
        <StatMetric
          label="Open tasks"
          value={`${todayTasks.filter((t) => !t.completed).length}`}
          hint={`${todayTasks.filter((t) => t.completed).length} completed today`}
          onClick={() => setRoute('planner')}
        />
      </section>

      {/* Asymmetric Two-Column Sanctuary Flow */}
      <div className="grid lg:grid-cols-12 gap-9 lg:gap-12 items-start">
        {/* Primary Column */}
        <div className="lg:col-span-7 space-y-10">
          {showWidget('habits') && (
            <section>
              <SectionTitle
                index="Garden"
                title="Today's habits"
                meta={`${habitStats.completedCount} bloomed · ${habitStats.restCount} resting`}
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('garden')}
                    className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] dark:hover:text-[#F0EDF6] underline underline-offset-4 decoration-dream-lavender/40 cursor-pointer"
                  >
                    Open garden
                  </button>
                }
              />
              <div className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                {activeHabits.slice(0, 6).map((habit) => {
                  const done = isHabitCompletedOn(habit, todayKey);
                  const resting = isHabitRestOn(habit, todayKey);
                  const ratio = getHabitProgressRatio(habit, todayKey);
                  const currentVal = habit.history[todayKey] ?? 0;

                  return (
                    <button
                      key={habit.id}
                      type="button"
                      onClick={() => toggleHabitComplete(habit.id, todayKey)}
                      className={`group w-full flex items-center gap-4 py-3.5 px-2.5 -mx-2.5 rounded-xl text-left transition-colors duration-150 cursor-pointer ${
                        done
                          ? 'bg-celestial-mint/14 dark:bg-[#A8C7B7]/[0.08]'
                          : 'hover:bg-cloud/75 dark:hover:bg-[#1F1E37]/80'
                      }`}
                    >
                      <FlowerIllustration type={habit.blossom} progress={resting ? 0.5 : ratio} size={44} />
                      <div className="min-w-0 flex-1">
                        <p className="font-serif-display text-[20px] leading-tight truncate text-midnight dark:text-[#F0EDF6]">
                          {habit.name}
                        </p>
                        <p className="text-xs text-mist-muted dark:text-[#9893B0] tabular-nums mt-0.5">
                          {habit.category} ·{' '}
                          {resting
                            ? 'Rest day honored'
                            : habit.kind === 'measurable'
                            ? `${currentVal} / ${habit.target} ${habit.unit}`
                            : done
                            ? 'Bloomed today'
                            : `+${habit.xpReward} XP`}
                        </p>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          done
                            ? 'bg-midnight border-midnight text-cloud-surface dark:bg-[#A8C7B7] dark:border-[#A8C7B7] dark:text-[#141326]'
                            : 'border-midnight/25 group-hover:border-dream-lavender-deep dark:border-[#F0EDF6]/28 dark:group-hover:border-[#9DBCD0]'
                        }`}
                      >
                        {done && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {showWidget('tasks') && (
            <section>
              <SectionTitle
                index="Planner"
                title="Today's plan"
                meta={`${todayTasks.length} scheduled items`}
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('planner')}
                    className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] dark:hover:text-[#F0EDF6] underline underline-offset-4 decoration-dream-lavender/40 cursor-pointer"
                  >
                    Open planner
                  </button>
                }
              />
              {todayTasks.length === 0 ? (
                <p className="quote-italic text-lg text-plum/80 dark:text-[#C3BFD4] py-4">
                  The sky is clear today. Add a quiet intention in My Planner whenever ready.
                </p>
              ) : (
                <ul className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                  {todayTasks.map((task) => (
                    <li key={task.id} className="py-3.5 flex items-start gap-4">
                      <span className="font-mono text-[11px] tabular-nums text-mist-muted dark:text-[#9893B0] w-16 shrink-0 pt-0.5">
                        {task.timeBlock || 'Open'}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleTaskComplete(task.id)}
                        aria-label={task.completed ? `Mark '${task.title}' incomplete` : `Complete '${task.title}'`}
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          task.completed
                            ? 'bg-dream-lavender-deep border-dream-lavender-deep text-cloud-surface dark:bg-[#A99ACD] dark:border-[#A99ACD] dark:text-[#141326]'
                            : 'border-midnight/25 hover:border-dream-lavender-deep dark:border-[#F0EDF6]/28'
                        }`}
                      >
                        {task.completed && <Check className="w-3 h-3" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-medium ${task.completed ? 'line-through text-mist-muted dark:text-[#9893B0]' : 'text-midnight dark:text-[#F0EDF6]'}`}>
                          {task.title}
                        </p>
                        <p className="text-xs text-mist-muted dark:text-[#9893B0] mt-0.5 tabular-nums">
                          {task.durationMinutes} min · {task.category} · {task.priority} priority
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {showWidget('consistency') && (
            <section>
              <SectionTitle
                index="Growth"
                title="Weekly rhythm"
                meta="Completion rate across the past seven days"
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('growth')}
                    className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] dark:hover:text-[#F0EDF6] underline underline-offset-4 decoration-dream-lavender/40 cursor-pointer"
                  >
                    Full view
                  </button>
                }
              />
              <SurfaceCard className="p-5">
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={weeklySeries} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="dreamRhythmFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#9DBCD0" stopOpacity={0.42} />
                          <stop offset="95%" stopColor="#A99ACD" stopOpacity={0.04} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="rgba(157,188,208,0.16)" vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(val: unknown) => [`${val}%`, 'Completion']} />
                      <Area
                        type="monotone"
                        dataKey="rate"
                        stroke="#6D5D9B"
                        strokeWidth={2}
                        fill="url(#dreamRhythmFill)"
                        activeDot={{ r: 4.5, fill: '#9DBCD0', stroke: '#25243F', strokeWidth: 1.5 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </SurfaceCard>
            </section>
          )}
        </div>

        {/* Right Reflective Column */}
        <aside className="lg:col-span-5 space-y-9">
          {showWidget('journal') && (
            <SurfaceCard framed className="relative p-6 overflow-hidden">
              <CornerSprig className="absolute top-2 right-2 w-10 h-10 opacity-75" />
              <div className="relative z-10 flex items-start justify-between gap-3 pr-9 mb-4">
                <div>
                  <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">Dream note</span>
                  <h2 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] mt-0.5">
                    Quick reflection
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setRoute('journal')}
                  className="specimen-label text-mist-muted hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] underline underline-offset-4 cursor-pointer pt-1 shrink-0"
                >
                  Diary
                </button>
              </div>
              <form onSubmit={handleQuickJournal} className="space-y-4">
                <div className="flex items-center gap-4 border-b border-midnight/12 dark:border-[#F0EDF6]/12 pb-2 overflow-x-auto">
                  {(['rough', 'low', 'okay', 'good', 'great'] as MoodType[]).map((mood) => {
                    const active = quickMood === mood;
                    return (
                      <button
                        key={mood}
                        type="button"
                        onClick={() => setQuickMood(mood)}
                        className={`text-xs whitespace-nowrap pb-1 -mb-[9px] border-b-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-misty-rose-deep text-midnight font-semibold dark:border-[#D8A9BD] dark:text-[#F0EDF6]'
                            : 'border-transparent text-mist-muted hover:text-midnight dark:text-[#9893B0]'
                        }`}
                      >
                        {MOOD_LABELS[mood]}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  rows={3}
                  placeholder="Write one honest sentence about how today feels..."
                  className="w-full p-2 text-sm paper-ruled bg-transparent border-b border-midnight/16 focus:border-dream-lavender-deep outline-none resize-none text-midnight placeholder:text-mist-muted/70 dark:border-[#F0EDF6]/18 dark:focus:border-[#9DBCD0] dark:text-[#F0EDF6]"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] tracking-[0.08em] uppercase text-mist-muted dark:text-[#9893B0]">
                    Stored locally
                  </span>
                  <button
                    type="submit"
                    disabled={!quickNote.trim()}
                    className="px-4 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum disabled:opacity-40 dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
                  >
                    Save note
                  </button>
                </div>
              </form>
            </SurfaceCard>
          )}

          {showWidget('water') && (
            <section>
              <SectionTitle
                index="Wellbeing"
                title="Hydration & rest"
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('health')}
                    className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
                  >
                    My Health
                  </button>
                }
              />
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Droplets className="w-4 h-4 text-moonlit-deep dark:text-[#9DBCD0] shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6] tabular-nums">
                        {todayWater.glasses} of {todayWater.goalGlasses} glasses
                      </p>
                      <p className="text-xs text-mist-muted dark:text-[#9893B0] tabular-nums">
                        {todayWater.glasses * todayWater.mlPerGlass} ml recorded
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => pourWaterGlass()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-midnight/18 text-xs font-medium text-midnight hover:bg-cloud dark:border-[#9DBCD0]/35 dark:text-[#F0EDF6] dark:hover:bg-[#2A2847] whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Pour a glass
                  </button>
                </div>
                <ProgressBar value={(todayWater.glasses / Math.max(1, todayWater.goalGlasses)) * 100} tone="honey" />

                {showWidget('sleep') && latestSleep && (
                  <div className="pt-4 border-t border-midnight/10 dark:border-[#F0EDF6]/10 flex items-center gap-3">
                    <Moon className="w-4 h-4 text-dream-lavender-deep dark:text-[#A99ACD] shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6] tabular-nums">
                        {formatHoursMinutes(latestSleep.durationHours)} sleep
                      </p>
                      <p className="text-xs text-mist-muted dark:text-[#9893B0] font-mono tabular-nums">
                        {latestSleep.bedtime} → {latestSleep.wakeTime} · Quality {latestSleep.quality}/5
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {showWidget('goals') && (
            <section>
              <SectionTitle
                index="Horizon"
                title="Goal progress"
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
              <div className="space-y-4">
                {state.goals.slice(0, 3).map((goal, idx) => {
                  const progress = calculateGoalProgress(goal);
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
            </section>
          )}

          <section>
            <SectionTitle
              index="Calendar"
              title="Upcoming moments"
              action={
                <button
                  type="button"
                  onClick={() => setRoute('calendar')}
                  className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
                >
                  Open calendar
                </button>
              }
            />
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
          </section>

          <section>
            <SectionTitle title="Life balance" meta="Current rhythm across your realms" />
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={lifeBalance}>
                  <PolarGrid stroke="rgba(157,188,208,0.24)" />
                  <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: '#7E7A96' }} />
                  <Radar name="Balance" dataKey="score" stroke="#6D5D9B" strokeWidth={1.8} fill="#A99ACD" fillOpacity={0.32} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </aside>
      </div>

      <BotanicalRule className="pt-2" />
      <p className="text-center quote-italic text-sm text-mist-muted dark:text-[#9893B0]">
        “Every small kindness toward yourself builds a gentler horizon.”
      </p>

      <ModalDialog
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Arrange your sanctuary"
        description="Choose which sections appear on your home horizon."
        size="sm"
      >
        <div className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10">
          {[
            { id: 'habits', label: "Today's habits" },
            { id: 'tasks', label: "Today's plan" },
            { id: 'consistency', label: 'Weekly rhythm chart' },
            { id: 'water', label: 'Hydration & rest' },
            { id: 'sleep', label: 'Sleep summary inside hydration' },
            { id: 'journal', label: 'Quick reflection note' },
            { id: 'goals', label: 'Goal progress' },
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
