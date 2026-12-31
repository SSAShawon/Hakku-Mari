import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useUniverse } from '../../hooks/useUniverse';
import { calculateActivityPeriodAnalytics } from '../../services/metrics';
import {
  EmptyState,
  ProgressBar,
  SectionTitle,
  StatMetric,
  SurfaceCard,
} from '../ui/BotanicalUI';

export function ActivityAnalyticsSection({
  title,
  index,
  dateKeys,
}: {
  title: string;
  index: string;
  dateKeys: string[];
}) {
  const { state, todayKey } = useUniverse();

  const analytics = useMemo(
    () => calculateActivityPeriodAnalytics(state, dateKeys, todayKey),
    [state, dateKeys, todayKey]
  );

  return (
    <section className="space-y-6">
      <SectionTitle
        index={index}
        title={title}
        meta="Timer-derived sessions & manual activity logs — never double-counted"
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <StatMetric
          label="Total activity"
          value={`${analytics.totalMinutes}m`}
          hint={
            analytics.totalTargetMinutes > 0
              ? `vs ${analytics.totalTargetMinutes}m target`
              : 'No active targets'
          }
        />
        <StatMetric
          label="Timer-derived"
          value={`${analytics.totalTimerMinutes}m`}
          hint="From saved Focus Sessions"
        />
        <StatMetric
          label="Manual logs"
          value={`${analytics.totalManualMinutes}m`}
          hint="Logged directly in Planner"
        />
        <StatMetric
          label="Target attainment"
          value={analytics.attainmentPercent !== null ? `${analytics.attainmentPercent}%` : '—'}
          hint="Elapsed days only"
        />
      </div>

      <div className="grid lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7">
          <SurfaceCard className="p-5">
            <p className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0] mb-3">
              Timer vs manual minutes (daily)
            </p>
            {analytics.hasAnyData ? (
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.dailyTrend}
                    margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="rgba(157,188,208,0.16)"
                      vertical={false}
                      strokeDasharray="3 3"
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: '#7E7A96' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#7E7A96' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="timerMinutes"
                      name="Timer (min)"
                      stackId="act"
                      fill="#9DBCD0"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={32}
                    />
                    <Bar
                      dataKey="manualMinutes"
                      name="Manual (min)"
                      stackId="act"
                      fill="#A8C7B7"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-10">
                <EmptyState
                  title="No activity minutes recorded yet"
                  description="Link a Focus Timer session to an activity target or log Walking / Workout minutes in My Planner."
                />
              </div>
            )}
          </SurfaceCard>
        </div>

        <div className="lg:col-span-5">
          <SurfaceCard className="p-5 space-y-4">
            <p className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
              Activity-wise target vs actual
            </p>
            {analytics.items.length === 0 ? (
              <p className="text-xs text-mist-muted dark:text-[#9893B0]">
                Configure activity targets in My Planner to compare target versus actual time.
              </p>
            ) : (
              <div className="space-y-4">
                {analytics.items.map((item) => {
                  const pct =
                    item.periodTargetMinutes > 0
                      ? Math.min(100, Math.round((item.totalMinutes / item.periodTargetMinutes) * 100))
                      : item.totalMinutes > 0
                      ? 100
                      : 0;
                  return (
                    <div key={item.activityId} className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-midnight dark:text-[#F0EDF6]">
                          {item.name}
                          {(item.archived || !item.enabled) && (
                            <span className="ml-1.5 font-mono text-[9px] uppercase text-mist-muted dark:text-[#9893B0]">
                              {item.orphaned ? 'Removed' : item.archived ? 'Archived' : 'Paused'}
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-mist-muted dark:text-[#C3BFD4]">
                          {item.totalMinutes}m
                          {item.periodTargetMinutes > 0 ? ` / ${item.periodTargetMinutes}m` : ''}
                        </span>
                      </div>
                      <ProgressBar
                        value={pct}
                        tone={pct >= 100 ? 'sage' : item.tone}
                        label={`${item.name} progress`}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] tabular-nums text-mist-muted dark:text-[#9893B0]">
                        <span>
                          Timer {item.timerMinutes}m · Manual {item.manualMinutes}m
                        </span>
                        <span>
                          {item.consistencyPercent !== null
                            ? `${item.daysMetTarget}/${item.eligibleDays} days met (${item.consistencyPercent}%)`
                            : 'Historical only'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    </section>
  );
}
