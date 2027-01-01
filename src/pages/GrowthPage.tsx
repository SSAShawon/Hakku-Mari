import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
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
  calculateFinanceTotals,
  calculateLifeBalance,
  convertFromBdt,
  formatMoney,
} from '../services/calculations';
import {
  calculateMonthlyAnalytics,
  calculateWeeklyReview,
} from '../services/metrics';
import { formatDurationCompact } from '../services/timer';
import { ActivityAnalyticsSection } from '../components/growth/ActivityAnalyticsSection';
import {
  BotanicalRule,
  EmptyState,
  PageHeader,
  ProgressBar,
  SectionTitle,
  SegmentedTabs,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

type GrowthTab = 'weekly' | 'monthly' | 'balance';

export function GrowthPage() {
  const { state, todayKey } = useUniverse();
  const currency = state.settings.currency;
  const [tab, setTab] = useState<GrowthTab>('weekly');
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const weekly = useMemo(() => calculateWeeklyReview(state), [state]);
  const monthly = useMemo(
    () => calculateMonthlyAnalytics(state, monthCursor, todayKey),
    [state, monthCursor, todayKey]
  );
  const lifeBalance = useMemo(() => calculateLifeBalance(state, todayKey), [state, todayKey]);
  const financeTotals = useMemo(
    () => calculateFinanceTotals(state.finance.transactions),
    [state.finance.transactions]
  );

  const sleepTrend = useMemo(
    () =>
      [...state.sleepLogs]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((s) => ({ day: s.date.slice(5), hours: s.durationHours })),
    [state.sleepLogs]
  );

  const fitnessByType = useMemo(() => {
    const map: Record<string, number> = {};
    for (const w of state.workouts) map[w.type] = (map[w.type] ?? 0) + w.durationMinutes;
    return Object.entries(map).map(([name, minutes]) => ({ name, minutes }));
  }, [state.workouts]);

  const shiftMonth = (delta: number) => {
    setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const weeklyDateKeys = useMemo(() => weekly.days.map((d) => d.date), [weekly.days]);
  const monthlyDateKeys = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    return Array.from(
      { length: daysInMonth },
      (_, i) => `${monthKey}-${String(i + 1).padStart(2, '0')}`
    );
  }, [monthCursor]);

  const avgSleep = state.sleepLogs.length
    ? (state.sleepLogs.reduce((acc, s) => acc + s.durationHours, 0) / state.sleepLogs.length).toFixed(1)
    : '—';
  const totalStudyMins = state.learning.studySessions.reduce((acc, s) => acc + s.durationMinutes, 0);
  const totalPagesRead = state.learning.books.reduce((acc, b) => acc + b.pagesRead, 0);

  return (
    <div className="space-y-10 md:space-y-12">
      <PageHeader
        eyebrow="Personal evolution"
        title="My Growth"
        subtitle="Honest Weekly Reviews, Monthly Analytics, and life balance derived strictly from your recorded sessions and habits."
        action={
          <SegmentedTabs
            options={[
              { value: 'weekly', label: 'Weekly Review' },
              { value: 'monthly', label: 'Monthly Analytics' },
              { value: 'balance', label: 'Life Balance' },
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel="Growth analytics view"
          />
        }
      />

      {tab === 'weekly' && (
        <div className="space-y-10">
          {/* Weekly Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 border-y border-midnight/12 dark:border-[#F0EDF6]/12 divide-y lg:divide-y-0 lg:divide-x divide-midnight/10 dark:divide-[#F0EDF6]/10">
            <div className="py-5 px-4 lg:pl-0">
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Total focus (7d)</span>
              <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
                {weekly.hasFocusData ? formatDurationCompact(weekly.totalFocusedSeconds) : '0m'}
              </span>
              <span className="block mt-2 font-mono text-[10px] tracking-[0.06em] text-mist-muted dark:text-[#9893B0] tabular-nums">
                {weekly.focusDeltaPercent !== null
                  ? `${weekly.focusDeltaPercent >= 0 ? '+' : ''}${weekly.focusDeltaPercent}% vs last week`
                  : 'No prior week baseline'}
              </span>
            </div>

            <div className="py-5 px-4">
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Daily target</span>
              <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
                {weekly.dailyTargetMinutes}m
              </span>
              <span className="block mt-2 font-mono text-[10px] tracking-[0.06em] text-mist-muted dark:text-[#9893B0] tabular-nums">
                {weekly.days.filter((d) => d.focusedMinutes >= weekly.dailyTargetMinutes).length} / 7 days reached
              </span>
            </div>

            <div className="py-5 px-4">
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Habit consistency</span>
              <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
                {weekly.averageHabitConsistency !== null ? `${weekly.averageHabitConsistency}%` : '—'}
              </span>
              <span className="block mt-2 font-mono text-[10px] tracking-[0.06em] text-mist-muted dark:text-[#9893B0] tabular-nums">
                {weekly.habitDeltaPercent !== null
                  ? `${weekly.habitDeltaPercent >= 0 ? '+' : ''}${weekly.habitDeltaPercent} pts vs last week`
                  : 'Scheduled non-rest habits'}
              </span>
            </div>

            <div className="py-5 px-4 lg:pr-0">
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Best day</span>
              <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] leading-none">
                {weekly.bestDay ? weekly.bestDay.label : '—'}
              </span>
              <span className="block mt-2 font-mono text-[10px] tracking-[0.06em] text-mist-muted dark:text-[#9893B0] tabular-nums">
                {weekly.bestDay
                  ? `${weekly.bestDay.focusedMinutes}m · ${weekly.bestDay.habitRate ?? 0}% habits`
                  : 'No recorded activity'}
              </span>
            </div>
          </section>

          <section className="grid lg:grid-cols-12 gap-9">
            <div className="lg:col-span-7">
              <SectionTitle
                index="Target vs Actual"
                title="Daily focus minutes"
                meta={`${weekly.startDate} to ${weekly.endDate}`}
              />
              <SurfaceCard className="p-5">
                {weekly.hasFocusData ? (
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={weekly.days} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                        <CartesianGrid stroke="rgba(157,188,208,0.16)" vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                        <Tooltip />
                        <Bar dataKey="focusedMinutes" name="Focused (min)" fill="#9DBCD0" radius={[4, 4, 0, 0]} maxBarSize={36} animationDuration={250} />
                        <Bar dataKey="targetMinutes" name="Target (min)" fill="#A99ACD" fillOpacity={0.28} radius={[4, 4, 0, 0]} maxBarSize={18} animationDuration={250} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-ink-muted dark:text-[#9893B0]">
                    No focus sessions recorded in this 7-day window yet.
                  </div>
                )}
              </SurfaceCard>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div>
                <SectionTitle index="Activities" title="Category breakdown" meta="Recorded focus share" />
                {weekly.activityBreakdown.length === 0 ? (
                  <p className="text-xs text-ink-muted dark:text-[#9893B0]">
                    Save a focus session in My Planner to populate category shares.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {weekly.activityBreakdown.map((item, i) => {
                      const tones: ('sage' | 'honey' | 'lavender' | 'blush')[] = ['lavender', 'sage', 'honey', 'blush'];
                      return (
                        <div key={item.category} className="space-y-1">
                          <div className="flex justify-between font-mono text-[11px] tabular-nums text-midnight dark:text-[#F0EDF6]">
                            <span>{item.category}</span>
                            <span>{formatDurationCompact(item.seconds)} · {item.sharePercent}%</span>
                          </div>
                          <ProgressBar value={item.sharePercent} tone={tones[i % tones.length]} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
                <p className="specimen-label text-ink-muted dark:text-[#9893B0] mb-1.5">Missed days</p>
                {weekly.missedDays.length === 0 ? (
                  <p className="text-xs text-celestial-mint-deep dark:text-[#A8C7B7]">
                    Activity recorded every day this week.
                  </p>
                ) : (
                  <p className="font-mono text-xs text-ink-soft dark:text-[#C3BFD4] tabular-nums">
                    {weekly.missedDays.map((d) => d.slice(5)).join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </section>

          <ActivityAnalyticsSection
            index="Activity Targets"
            title="Weekly activity targets"
            dateKeys={weeklyDateKeys}
          />

          <section>
            <SectionTitle
              index="Session Log"
              title="Weekly focus history"
              meta={`${weekly.sessions.length} saved session${weekly.sessions.length === 1 ? '' : 's'}`}
            />
            {weekly.sessions.length === 0 ? (
              <EmptyState
                title="No saved focus sessions this week"
                description="Start a Pomodoro or Stopwatch block in My Planner and click Save when complete."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left border-collapse border-t border-midnight/12 dark:border-[#F0EDF6]/12">
                  <thead>
                    <tr className="border-b border-midnight/12 dark:border-[#F0EDF6]/12">
                      {['Date', 'Label', 'Category', 'Mode', 'Duration'].map((h) => (
                        <th key={h} className="py-2.5 pr-4 specimen-label text-ink-muted dark:text-[#9893B0] font-normal">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12 text-sm">
                    {weekly.sessions.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-ink-muted dark:text-[#C3BFD4]">{s.date}</td>
                        <td className="py-2.5 pr-4 text-midnight dark:text-[#F0EDF6]">{s.label}</td>
                        <td className="py-2.5 pr-4 font-mono text-xs text-lavender-deep dark:text-[#9DBCD0]">{s.category}</td>
                        <td className="py-2.5 pr-4 font-mono text-[11px] uppercase text-ink-muted dark:text-[#9893B0]">{s.mode}</td>
                        <td className="py-2.5 font-mono text-xs tabular-nums text-midnight dark:text-[#F0EDF6]">{formatDurationCompact(s.focusedSeconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'monthly' && (
        <div className="space-y-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="specimen-label text-lavender-deep dark:text-[#9DBCD0]">Calendar analytics</span>
              <h2 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] mt-0.5">
                {monthly.monthLabel}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="p-2 rounded-lg border border-midnight/15 text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="p-2 rounded-lg border border-midnight/15 text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <section className="grid grid-cols-2 lg:grid-cols-4 border-y border-midnight/12 dark:border-[#F0EDF6]/12 divide-y lg:divide-y-0 lg:divide-x divide-midnight/10 dark:divide-[#F0EDF6]/10">
            <div className="py-5 px-4 lg:pl-0">
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Monthly focus</span>
              <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
                {formatDurationCompact(monthly.totalFocusedMinutes * 60)}
              </span>
              <span className="block mt-2 font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                {monthly.focusDeltaPercent !== null
                  ? `${monthly.focusDeltaPercent >= 0 ? '+' : ''}${monthly.focusDeltaPercent}% vs prev month`
                  : 'No prior month data'}
              </span>
            </div>
            <div className="py-5 px-4">
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Habit consistency</span>
              <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
                {monthly.averageHabitConsistency !== null ? `${monthly.averageHabitConsistency}%` : '—'}
              </span>
              <span className="block mt-2 font-mono text-[10px] text-mist-muted dark:text-[#9893B0]">
                Elapsed days only
              </span>
            </div>
            <div className="py-5 px-4">
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Active days</span>
              <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
                {monthly.activeDaysCount}
              </span>
              <span className="block mt-2 font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                of {monthly.daysInMonth} days
              </span>
            </div>
            <div className="py-5 px-4 lg:pr-0">
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Reflection days</span>
              <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
                {monthly.journalDays}
              </span>
              <span className="block mt-2 font-mono text-[10px] text-mist-muted dark:text-[#9893B0]">
                Journal &amp; Diary
              </span>
            </div>
          </section>

          <section>
            <SectionTitle
              index="Heatmap"
              title="Monthly activity constellation"
              meta="Neutral empty cells mean no recorded data on that date"
            />
            <div className="grid grid-cols-7 gap-1.5 max-w-2xl">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="text-center font-mono text-[10px] uppercase text-ink-muted dark:text-[#9893B0] pb-1">
                  {d}
                </div>
              ))}
              {monthly.heatmapCells.map((cell, idx) => {
                if (!cell) return <div key={`pad-${idx}`} className="h-12" />;
                const tone = !cell.hasData
                  ? 'bg-cloud/40 text-mist-muted/60 border-midnight/8 dark:bg-[#17162A] dark:text-[#9893B0]/50 dark:border-[#F0EDF6]/8'
                  : cell.intensity === 4
                  ? 'bg-midnight text-cloud-surface border-midnight dark:bg-[#9DBCD0] dark:text-[#141326] dark:border-[#9DBCD0]'
                  : cell.intensity === 3
                  ? 'bg-dream-lavender-deep/80 text-cloud-surface border-dream-lavender-deep/80 dark:bg-[#A99ACD]/85 dark:text-[#141326]'
                  : cell.intensity === 2
                  ? 'bg-moonlit/45 text-midnight border-moonlit/60 dark:bg-[#3A3860] dark:text-[#F0EDF6]'
                  : 'bg-moonlit/20 text-midnight border-moonlit/35 dark:bg-[#25243F] dark:text-[#F0EDF6]';

                return (
                  <div
                    key={cell.date}
                    title={
                      cell.hasData
                        ? `${cell.date}: ${cell.focusedMinutes}m focus${cell.habitRate !== null ? ` · ${cell.habitRate}% habits` : ''}${cell.journaled ? ' · reflected' : ''}`
                        : `${cell.date}: no recorded data`
                    }
                    className={`h-12 rounded-lg border flex flex-col items-center justify-center font-mono text-[10px] tabular-nums ${tone}`}
                  >
                    <span>{cell.day}</span>
                    {cell.hasData && (
                      <span className="text-[8.5px] opacity-85">
                        {cell.focusedMinutes > 0
                          ? `${cell.focusedMinutes}m`
                          : cell.habitRate !== null
                          ? `${cell.habitRate}%`
                          : cell.journaled
                          ? 'note'
                          : ''}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="grid lg:grid-cols-12 gap-9">
            <div className="lg:col-span-7">
              <SectionTitle index="Trend" title="Daily focus curve" meta="Minutes logged per day" />
              <SurfaceCard className="p-5">
                {monthly.totalFocusedMinutes > 0 ? (
                  <div className="h-[240px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={monthly.focusTrend} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
                        <defs>
                          <linearGradient id="dreamMonthFocus" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#9DBCD0" stopOpacity={0.48} />
                            <stop offset="95%" stopColor="#A99ACD" stopOpacity={0.05} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="rgba(157,188,208,0.16)" vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                        <Tooltip />
                        <Area type="monotone" dataKey="minutes" stroke="#6D5D9B" strokeWidth={2} fill="url(#dreamMonthFocus)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-ink-muted dark:text-[#9893B0]">
                    No focus sessions recorded for {monthly.monthLabel}.
                  </div>
                )}
              </SurfaceCard>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div>
                <SectionTitle index="Distribution" title="Activity shares" />
                {monthly.activityDistribution.length === 0 ? (
                  <p className="text-xs text-ink-muted dark:text-[#9893B0]">No recorded focus activity this month.</p>
                ) : (
                  <div className="space-y-3">
                    {monthly.activityDistribution.map((item, i) => {
                      const tones: ('lavender' | 'sage' | 'honey' | 'blush')[] = ['lavender', 'sage', 'honey', 'blush'];
                      return (
                        <div key={item.category} className="space-y-1">
                          <div className="flex justify-between font-mono text-[11px] tabular-nums text-midnight dark:text-[#F0EDF6]">
                            <span>{item.category}</span>
                            <span>{item.minutes}m · {item.sharePercent}%</span>
                          </div>
                          <ProgressBar value={item.sharePercent} tone={tones[i % tones.length]} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <SectionTitle index="Horizon" title="Goal progress" />
                <div className="space-y-3">
                  {monthly.goalsSummary.map((g) => (
                    <div key={g.id} className="space-y-1">
                      <div className="flex justify-between gap-2 text-xs text-midnight dark:text-[#F0EDF6]">
                        <span className="truncate">{g.title}</span>
                        <span className={`font-mono tabular-nums shrink-0 ${g.overdue ? 'text-rose-deep dark:text-[#D8A9BD]' : 'text-ink-muted dark:text-[#C3BFD4]'}`}>
                          {g.overdue ? `Overdue · ${g.progress}%` : `${g.progress}%`}
                        </span>
                      </div>
                      <ProgressBar value={g.progress} tone={g.overdue ? 'blush' : 'sage'} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <ActivityAnalyticsSection
            index="Activity Targets"
            title={`Activity targets · ${monthly.monthLabel}`}
            dateKeys={monthlyDateKeys}
          />
        </div>
      )}

      {tab === 'balance' && (
        <div className="space-y-10">
          <section className="grid grid-cols-2 lg:grid-cols-4 border-y border-midnight/12 dark:border-[#F0EDF6]/12 divide-y lg:divide-y-0 lg:divide-x divide-midnight/10 dark:divide-[#F0EDF6]/10">
            {[
              { label: 'Average sleep', value: avgSleep === '—' ? '—' : `${avgSleep}h`, note: `${state.sleepLogs.length} nights recorded` },
              { label: 'Reading & study', value: `${totalPagesRead}p`, note: `${totalStudyMins} study minutes` },
              { label: 'Saved focus sessions', value: String(state.focusSessions.length), note: 'Timestamp verified' },
              { label: 'Net reserve', value: formatMoney(financeTotals.balanceBdt, currency), note: `${currency} ledger balance` },
            ].map((m) => (
              <div key={m.label} className="py-5 px-4 first:lg:pl-0 last:lg:pr-0">
                <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">{m.label}</span>
                <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
                  {m.value}
                </span>
                <span className="block mt-2 font-mono text-[10px] tracking-[0.06em] text-mist-muted dark:text-[#9893B0]">
                  {m.note}
                </span>
              </div>
            ))}
          </section>

          <section className="grid lg:grid-cols-12 gap-9">
            <div className="lg:col-span-6">
              <SectionTitle index="Harmony" title="Life balance" meta="Six-axis harmony across your universe" />
              <SurfaceCard className="p-5">
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={lifeBalance}>
                      <PolarGrid stroke="rgba(157,188,208,0.24)" />
                      <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: '#7E7A96' }} />
                      <Radar dataKey="score" stroke="#6D5D9B" strokeWidth={1.8} fill="#9DBCD0" fillOpacity={0.34} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </SurfaceCard>
            </div>

            <div className="lg:col-span-6">
              <SectionTitle index="Overview" title="Financial balance" meta={`Recorded values in ${currency}`} />
              <SurfaceCard className="p-5">
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { name: 'Income', value: convertFromBdt(financeTotals.incomeBdt, currency) },
                        { name: 'Spending', value: convertFromBdt(financeTotals.expenseBdt, currency) },
                      ]}
                      margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid stroke="rgba(157,188,208,0.16)" vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Bar dataKey="value" fill="#9DBCD0" radius={[4, 4, 0, 0]} maxBarSize={56} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </SurfaceCard>
            </div>
          </section>

          <section className="grid lg:grid-cols-12 gap-9">
            <div className="lg:col-span-6">
              <SectionTitle index="Rest" title="Sleep trend" meta="Hours rested over recent nights" />
              <SurfaceCard className="p-5">
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={sleepTrend} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
                      <CartesianGrid stroke="rgba(157,188,208,0.16)" vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                      <YAxis domain={[5, 10]} tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Line type="monotone" dataKey="hours" stroke="#D8A9BD" strokeWidth={2.2} dot={{ r: 3.5, fill: '#D8A9BD' }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </SurfaceCard>
            </div>

            <div className="lg:col-span-6">
              <SectionTitle index="Movement" title="Fitness minutes" meta="Grouped by recorded activity" />
              <SurfaceCard className="p-5">
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={fitnessByType} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
                      <CartesianGrid stroke="rgba(157,188,208,0.16)" vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#7E7A96' }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Bar dataKey="minutes" fill="#A8C7B7" radius={[4, 4, 0, 0]} maxBarSize={44} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </SurfaceCard>
            </div>
          </section>
        </div>
      )}

      <BotanicalRule />
    </div>
  );
}
