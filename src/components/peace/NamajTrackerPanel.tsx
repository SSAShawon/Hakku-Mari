import React, { useMemo, useState } from 'react';
import { Award, Check, ChevronLeft, ChevronRight, Moon, Sparkles, Sun, Sunrise, Sunset } from 'lucide-react';
import { useUniverse } from '../../hooks/useUniverse';
import { getOffsetDateKey } from '../../services/calculations';
import {
  NAMAJ_FULL_DAY_MILESTONES,
  PRAYER_LABELS,
  PRAYER_ORDER,
  PRAYER_XP_REWARD,
  calculateNamajStreaks,
  getNamajDayCount,
  getNamajFullDaysCount,
  getNamajMilestoneStatuses,
  getNamajPeriodSummary,
  getTotalCompletedPrayers,
} from '../../services/metrics';
import type { PrayerName } from '../../types/universe';
import {
  EmptyState,
  ProgressBar,
  SectionTitle,
  SegmentedTabs,
  StatMetric,
  SurfaceCard,
} from '../ui/BotanicalUI';

type NamajView = 'daily' | 'weekly' | 'monthly' | 'history';

const PRAYER_META: Record<
  PrayerName,
  { subtitle: string; icon: React.ComponentType<{ className?: string }> }
> = {
  fajr: { subtitle: 'Before dawn light', icon: Sunrise },
  dhuhr: { subtitle: 'Midday stillness', icon: Sun },
  asr: { subtitle: 'Afternoon pause', icon: Sun },
  maghrib: { subtitle: 'Twilight horizon', icon: Sunset },
  isha: { subtitle: 'Night serenity', icon: Moon },
};

export function NamajTrackerPanel() {
  const { state, todayKey, togglePrayer } = useUniverse();
  const [view, setView] = useState<NamajView>('daily');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const namajLogs = state.namajLogs ?? {};
  const totalCompleted = useMemo(() => getTotalCompletedPrayers(namajLogs), [namajLogs]);
  const streaks = useMemo(() => calculateNamajStreaks(namajLogs), [namajLogs]);
  const milestones = useMemo(() => getNamajMilestoneStatuses(totalCompleted), [totalCompleted]);
  const nextMilestone = milestones.find((m) => !m.met);
  const fullDaysCount = useMemo(
    () => getNamajFullDaysCount(namajLogs, todayKey),
    [namajLogs, todayKey]
  );

  const selectedLog = namajLogs[selectedDate];
  const selectedPrayers: Record<PrayerName, boolean> = selectedLog
    ? selectedLog.prayers
    : { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false };
  const selectedCount = getNamajDayCount(selectedLog);

  const weekKeys = useMemo(
    () => Array.from({ length: 7 }, (_, i) => getOffsetDateKey(i - 6)),
    []
  );
  const weeklySummary = useMemo(
    () => getNamajPeriodSummary(namajLogs, weekKeys, todayKey),
    [namajLogs, weekKeys, todayKey]
  );

  const monthInfo = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    const label = monthCursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startWeekday = new Date(year, month, 1).getDay();
    const keys = Array.from(
      { length: daysInMonth },
      (_, i) => `${monthKey}-${String(i + 1).padStart(2, '0')}`
    );
    const summary = getNamajPeriodSummary(namajLogs, keys, todayKey);
    const paddedCells: ({ date: string; day: number; count: number } | null)[] = [
      ...Array.from({ length: startWeekday }, () => null),
      ...summary.days.map((d, idx) => ({ date: d.date, day: idx + 1, count: d.count })),
    ];
    return { label, summary, paddedCells };
  }, [monthCursor, namajLogs, todayKey]);

  const historyRecords = useMemo(
    () =>
      Object.values(namajLogs)
        .filter((log) => getNamajDayCount(log) > 0)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [namajLogs]
  );

  const unlockedBadgeIds = useMemo(
    () =>
      new Set(
        state.forest.achievements
          .filter((a) => a.unlocked && a.id.startsWith('ach-namaj-'))
          .map((a) => a.id)
      ),
    [state.forest.achievements]
  );

  return (
    <section className="space-y-8">
      <SectionTitle
        index="Fivefold Devotion"
        title="Namaj Tracker"
        meta="Gentle daily prayer rhythm · permanent milestone badges · refundable per-prayer XP"
        action={
          <SegmentedTabs
            options={[
              { value: 'daily', label: 'Daily' },
              { value: 'weekly', label: 'Weekly' },
              { value: 'monthly', label: 'Monthly' },
              { value: 'history', label: 'History' },
            ]}
            value={view}
            onChange={setView}
            ariaLabel="Namaj tracker view"
          />
        }
      />

      {/* Core Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <StatMetric
          label="Total prayers"
          value={String(totalCompleted)}
          hint={`${historyRecords.length} recorded day${historyRecords.length === 1 ? '' : 's'}`}
        />
        <StatMetric
          label="Current streak"
          value={`${streaks.current}d`}
          hint="Consecutive 5/5 days"
        />
        <StatMetric
          label="Best streak"
          value={`${streaks.best}d`}
          hint="All-time complete days"
        />
        <StatMetric
          label="Next milestone"
          value={nextMilestone ? `${nextMilestone.threshold}` : '1,000 ✓'}
          hint={
            nextMilestone
              ? `${nextMilestone.remaining} prayer${nextMilestone.remaining === 1 ? '' : 's'} remaining`
              : 'All milestones reached'
          }
        />
      </div>

      {/* Daily Prayer Sanctuary */}
      {view === 'daily' && (
        <SurfaceCard framed className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
            <div>
              <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                {selectedDate === todayKey ? 'Today’s prayers' : 'Selected date'}
              </span>
              <div className="flex items-baseline gap-3 mt-1">
                <h3 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] tabular-nums">
                  {selectedCount} / 5
                </h3>
                <span className="font-mono text-[11px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                  {Math.round((selectedCount / 5) * 100)}% complete · +{PRAYER_XP_REWARD} XP each
                </span>
              </div>
            </div>
            <input
              type="date"
              aria-label="Choose Namaj date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="font-mono rounded-lg border border-midnight/15 px-3 py-1.5 text-xs bg-cloud-canvas text-midnight dark:bg-[#17162A] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] tabular-nums"
            />
          </div>

          <ProgressBar
            value={(selectedCount / 5) * 100}
            tone={selectedCount === 5 ? 'sage' : 'lavender'}
            height="h-[5px]"
            label={`Daily prayers completed: ${selectedCount} of 5`}
          />

          <div className="grid sm:grid-cols-5 gap-3">
            {PRAYER_ORDER.map((prayer) => {
              const done = selectedPrayers[prayer];
              const meta = PRAYER_META[prayer];
              const Icon = meta.icon;
              return (
                <button
                  key={prayer}
                  type="button"
                  onClick={() => togglePrayer(selectedDate, prayer)}
                  aria-pressed={done}
                  className={`group relative rounded-xl border px-4 py-5 text-left transition-all duration-200 cursor-pointer flex flex-col justify-between gap-4 ${
                    done
                      ? 'bg-gradient-to-br from-[#A99ACD]/25 via-[#9DBCD0]/18 to-[#A8C7B7]/22 border-dream-lavender-deep/45 dark:from-[#493B5D]/70 dark:via-[#2A2847]/90 dark:to-[#223438]/75 dark:border-[#9DBCD0]/50 shadow-sm'
                      : 'bg-cloud-canvas/75 border-midnight/12 hover:border-dream-lavender-deep/35 dark:bg-[#17162A]/75 dark:border-[#F0EDF6]/12 dark:hover:border-[#9DBCD0]/35'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Icon
                      className={`w-4 h-4 ${
                        done
                          ? 'text-dream-lavender-deep dark:text-[#9DBCD0]'
                          : 'text-mist-muted dark:text-[#9893B0]'
                      }`}
                    />
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
                        done
                          ? 'bg-midnight border-midnight text-cloud-surface dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                          : 'border-midnight/22 dark:border-[#F0EDF6]/24'
                      }`}
                    >
                      {done && <Check className="w-3 h-3" />}
                    </span>
                  </div>
                  <div>
                    <p className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6] leading-tight">
                      {PRAYER_LABELS[prayer]}
                    </p>
                    <p className="text-[11px] text-mist-muted dark:text-[#9893B0] mt-1">
                      {meta.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </SurfaceCard>
      )}

      {/* Weekly View */}
      {view === 'weekly' && (
        <SurfaceCard className="p-6 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
            <div>
              <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                Last 7 days
              </span>
              <p className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] mt-0.5 tabular-nums">
                {weeklySummary.totalCompleted} / {weeklySummary.totalPossible} prayers
              </p>
            </div>
            <span className="font-mono text-xs text-plum/85 dark:text-[#C3BFD4] tabular-nums">
              {weeklySummary.completionRate !== null
                ? `${weeklySummary.completionRate}% completion · ${weeklySummary.perfectDays} perfect day${weeklySummary.perfectDays === 1 ? '' : 's'}`
                : 'No elapsed days'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-7 gap-3">
            {weeklySummary.days.map((day) => {
              const label = new Date(`${day.date}T00:00:00`).toLocaleDateString('en-US', {
                weekday: 'short',
              });
              const isToday = day.date === todayKey;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => {
                    setSelectedDate(day.date);
                    setView('daily');
                  }}
                  className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    day.count === 5
                      ? 'bg-celestial-mint/18 border-celestial-mint-deep/35 dark:bg-[#223438]/60 dark:border-[#A8C7B7]/35'
                      : isToday
                      ? 'bg-dream-lavender/15 border-dream-lavender-deep/35 dark:bg-[#2A2847] dark:border-[#9DBCD0]/40'
                      : 'bg-cloud-canvas/65 border-midnight/10 dark:bg-[#17162A] dark:border-[#F0EDF6]/10'
                  }`}
                >
                  <div className="flex items-baseline justify-between">
                    <span className="specimen-label text-midnight dark:text-[#F0EDF6]">
                      {label}
                    </span>
                    <span className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                      {day.count}/5
                    </span>
                  </div>
                  <p className="font-mono text-[9.5px] text-mist-muted dark:text-[#9893B0] mt-0.5 tabular-nums">
                    {day.date.slice(5)}
                  </p>
                  <div className="mt-3 flex items-center gap-1.5">
                    {PRAYER_ORDER.map((p) => (
                      <span
                        key={p}
                        title={PRAYER_LABELS[p]}
                        className={`w-2.5 h-2.5 rounded-full ${
                          day.prayers[p]
                            ? 'bg-dream-lavender-deep dark:bg-[#9DBCD0]'
                            : 'bg-midnight/12 dark:bg-[#F0EDF6]/14'
                        }`}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </SurfaceCard>
      )}

      {/* Monthly View */}
      {view === 'monthly' && (
        <SurfaceCard className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
            <div>
              <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                {monthInfo.label}
              </span>
              <p className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] mt-0.5 tabular-nums">
                {monthInfo.summary.totalCompleted} completed
                <span className="ml-2 font-mono text-xs text-mist-muted dark:text-[#9893B0]">
                  {monthInfo.summary.completionRate !== null
                    ? `${monthInfo.summary.completionRate}% · ${monthInfo.summary.perfectDays} perfect`
                    : 'No elapsed days'}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                }
                aria-label="Previous Namaj month"
                className="p-2 rounded-lg border border-midnight/15 text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                }
                aria-label="Next Namaj month"
                className="p-2 rounded-lg border border-midnight/15 text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div
                key={d}
                className="text-center font-mono text-[10px] uppercase text-mist-muted dark:text-[#9893B0] pb-1"
              >
                {d}
              </div>
            ))}
            {monthInfo.paddedCells.map((cell, idx) => {
              if (!cell) return <div key={`pad-${idx}`} className="h-12" />;
              const tone =
                cell.count === 5
                  ? 'bg-midnight text-cloud-surface border-midnight dark:bg-[#9DBCD0] dark:text-[#141326] dark:border-[#9DBCD0]'
                  : cell.count >= 3
                  ? 'bg-dream-lavender-deep/75 text-cloud-surface border-dream-lavender-deep/75 dark:bg-[#A99ACD]/80 dark:text-[#141326]'
                  : cell.count >= 1
                  ? 'bg-moonlit/35 text-midnight border-moonlit/50 dark:bg-[#2F2D50] dark:text-[#F0EDF6]'
                  : 'bg-cloud/45 text-mist-muted/70 border-midnight/8 dark:bg-[#17162A] dark:text-[#9893B0]/55 dark:border-[#F0EDF6]/8';

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.date);
                    setView('daily');
                  }}
                  title={`${cell.date}: ${cell.count}/5 prayers`}
                  className={`h-12 rounded-lg border flex flex-col items-center justify-center font-mono text-[10px] tabular-nums transition-transform hover:scale-[1.03] cursor-pointer ${tone}`}
                >
                  <span>{cell.day}</span>
                  {cell.count > 0 && <span className="text-[8.5px] opacity-85">{cell.count}/5</span>}
                </button>
              );
            })}
          </div>
        </SurfaceCard>
      )}

      {/* History View */}
      {view === 'history' && (
        <SurfaceCard className="p-6">
          {historyRecords.length === 0 ? (
            <EmptyState
              title="No prayer records yet"
              description="Mark any prayer in the Daily view to begin your gentle historical logbook."
              actionLabel="Go to Daily view"
              onAction={() => setView('daily')}
            />
          ) : (
            <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10">
              {historyRecords.map((log) => {
                const count = getNamajDayCount(log);
                return (
                  <li
                    key={log.date}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(log.date);
                        setView('daily');
                      }}
                      className="text-left group cursor-pointer"
                    >
                      <span className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6] group-hover:underline underline-offset-4">
                        {log.date}
                      </span>
                      <span className="ml-3 font-mono text-[10.5px] text-mist-muted dark:text-[#9DBCD0] tabular-nums">
                        {count} / 5 completed
                      </span>
                    </button>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PRAYER_ORDER.map((p) => (
                        <span
                          key={p}
                          className={`px-2 py-0.5 rounded-full font-mono text-[9.5px] uppercase tracking-[0.06em] ${
                            log.prayers[p]
                              ? 'bg-dream-lavender/25 text-midnight border border-dream-lavender-deep/30 dark:bg-[#2A2847] dark:text-[#9DBCD0] dark:border-[#9DBCD0]/35'
                              : 'text-mist-muted/60 border border-midnight/8 dark:text-[#9893B0]/50 dark:border-[#F0EDF6]/8'
                          }`}
                        >
                          {PRAYER_LABELS[p]}
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </SurfaceCard>
      )}

      {/* Permanent Milestone Constellation */}
      <SurfaceCard muted className="p-6 space-y-4">
        <div className="flex items-center gap-2 text-dream-lavender-deep dark:text-[#9DBCD0]">
          <Sparkles className="w-4 h-4" />
          <span className="specimen-label">Milestones · Permanently unlocked once earned</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {milestones.map((ms) => {
            const achId = `ach-namaj-${ms.threshold}`;
            const unlocked = ms.met || unlockedBadgeIds.has(achId);
            return (
              <div
                key={ms.threshold}
                className={`rounded-xl border p-3.5 space-y-2 ${
                  unlocked
                    ? 'bg-cloud-surface border-dream-lavender-deep/45 dark:bg-[#2A2847] dark:border-[#9DBCD0]/50'
                    : 'bg-cloud-canvas/55 border-midnight/10 dark:bg-[#17162A]/65 dark:border-[#F0EDF6]/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums">
                    {ms.threshold}
                  </span>
                  {unlocked && (
                    <Award className="w-4 h-4 text-dream-lavender-deep dark:text-[#9DBCD0]" />
                  )}
                </div>
                <ProgressBar
                  value={unlocked ? 100 : ms.progressPercent}
                  tone={unlocked ? 'sage' : 'lavender'}
                  label={`${ms.threshold} prayer milestone progress`}
                />
                <p className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-mist-muted dark:text-[#9893B0] tabular-nums">
                  {unlocked ? 'Unlocked' : `${ms.remaining} left`}
                </p>
              </div>
            );
          })}
        </div>
      </SurfaceCard>

      {/* Permanent Full-Day Namaj Badges (5/5 prayers per day) */}
      <SurfaceCard className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-dream-lavender-deep dark:text-[#9DBCD0]">
            <Award className="w-4 h-4" />
            <span className="specimen-label">Full-Day Namaj Badges · {fullDaysCount} full day{fullDaysCount === 1 ? '' : 's'}</span>
          </div>
          <span className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums">
            5 / 5 prayers on the same local date
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {NAMAJ_FULL_DAY_MILESTONES.map((ms) => {
            const unlocked = unlockedBadgeIds.has(ms.id) || fullDaysCount >= ms.daysRequired;
            const pct = Math.min(100, Math.round((fullDaysCount / ms.daysRequired) * 100));
            return (
              <div
                key={ms.id}
                className={`rounded-xl border p-3.5 space-y-2 ${
                  unlocked
                    ? 'bg-cloud-surface border-dream-lavender-deep/45 dark:bg-[#2A2847] dark:border-[#9DBCD0]/50'
                    : 'bg-cloud-canvas/55 border-midnight/10 dark:bg-[#17162A]/65 dark:border-[#F0EDF6]/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] leading-tight">
                      {ms.title}
                    </p>
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-mist-muted dark:text-[#9893B0] tabular-nums">
                      {ms.daysRequired} full days · +{ms.xpBonus} XP once
                    </p>
                  </div>
                  {unlocked && (
                    <Award className="w-4 h-4 text-dream-lavender-deep dark:text-[#9DBCD0] shrink-0" />
                  )}
                </div>
                <ProgressBar
                  value={unlocked ? 100 : pct}
                  tone={unlocked ? 'sage' : 'lavender'}
                  label={`${ms.title} full-day badge progress`}
                />
                <p className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-mist-muted dark:text-[#9893B0] tabular-nums">
                  {unlocked ? 'Permanently unlocked' : `${fullDaysCount} / ${ms.daysRequired} full days`}
                </p>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] leading-relaxed text-mist-muted dark:text-[#9893B0]">
          Full-day badges count historical 5/5 prayer days toward progression and stay unlocked permanently once earned.
          Existing historical progress at migration unlocks badges without retroactive Profile XP; Namaj never grants Garden Coins.
        </p>
      </SurfaceCard>
    </section>
  );
}
