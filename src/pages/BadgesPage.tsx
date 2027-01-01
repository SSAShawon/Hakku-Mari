import React, { useMemo, useState } from 'react';
import { useUniverse } from '../hooks/useUniverse';
import {
  evaluateAchievements,
  evaluateDailyCompletionStatus,
  getActivityBadgeProgress,
} from '../services/metrics';
import { BadgeEmblem, CollectibleBadgeCard, type BadgeFamily } from '../components/ui/BadgeEmblem';
import {
  PageHeader,
  ProgressBar,
  SectionTitle,
  SegmentedTabs,
  StatMetric,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

type BadgeTab = 'all' | 'unlocked' | 'locked';

export function BadgesPage() {
  const { state, todayKey, levelInfo, setRoute } = useUniverse();
  const [tab, setTab] = useState<BadgeTab>('all');

  const dailyStatus = useMemo(
    () => evaluateDailyCompletionStatus(state, todayKey),
    [state, todayKey]
  );

  const evaluations = useMemo(() => evaluateAchievements(state, todayKey), [state, todayKey]);
  const achById = useMemo(
    () => new Map(state.forest.achievements.map((a) => [a.id, a])),
    [state.forest.achievements]
  );

  const unlockedCount = evaluations.filter((ev) => achById.get(ev.id)?.unlocked).length;

  const sorted = useMemo(() => {
    return [...evaluations].sort((a, b) => {
      const aUnlocked = Boolean(achById.get(a.id)?.unlocked);
      const bUnlocked = Boolean(achById.get(b.id)?.unlocked);
      if (aUnlocked !== bUnlocked) return aUnlocked ? -1 : 1;
      if (aUnlocked && bUnlocked) {
        return (achById.get(b.id)?.unlockedDate ?? '').localeCompare(
          achById.get(a.id)?.unlockedDate ?? ''
        );
      }
      return (
        b.current / Math.max(1, b.target) - a.current / Math.max(1, a.target)
      );
    });
  }, [evaluations, achById]);

  const visible = sorted.filter((ev) => {
    const unlocked = Boolean(achById.get(ev.id)?.unlocked);
    if (tab === 'unlocked') return unlocked;
    if (tab === 'locked') return !unlocked;
    return true;
  });

  const todayPrayers = state.namajLogs?.[todayKey]?.prayers;
  const namajCount = todayPrayers ? Object.values(todayPrayers).filter(Boolean).length : 0;

  const signatureBadges: {
    family: BadgeFamily;
    title: string;
    unlocked: boolean;
    note: string;
  }[] = [
    {
      family: 'daily_champion',
      title: 'Daily Champion',
      unlocked: dailyStatus.isDailyChampion,
      note: dailyStatus.isDailyChampion
        ? 'Done today · +30 XP · +20 Coins'
        : `${dailyStatus.activitiesDone}/${dailyStatus.activitiesTotal} activities · daily bonus`,
    },
    {
      family: 'perfect_day',
      title: 'Perfect Day',
      unlocked: dailyStatus.isPerfectDay,
      note: dailyStatus.isPerfectDay
        ? 'Unlocked today · +75 XP once'
        : `${namajCount}/5 Namaj · one-time +75 XP`,
    },
    {
      family: 'golden_day',
      title: 'Golden Day',
      unlocked: dailyStatus.isGoldenDay,
      note: dailyStatus.isGoldenDay
        ? 'Unlocked today · +100 XP once'
        : 'Perfect Day + reflection/task · +100 XP',
    },
  ];

  const activityBadges = useMemo(
    () =>
      state.activityTargets
        .filter((a) => !a.archived)
        .map((activity) => ({ activity, badge: getActivityBadgeProgress(state, activity.id) })),
    [state]
  );
  const activityTierCount = activityBadges.filter((b) => b.badge.currentTier).length;

  return (
    <div className="space-y-10 md:space-y-12">
      <PageHeader
        eyebrow="Horizon · Artifacts"
        title="My Badges"
        subtitle="Every achievement, signature badge, and activity tier you have earned — and the ones still quietly growing toward you."
        action={
          <SegmentedTabs
            options={[
              { value: 'all', label: 'All badges' },
              { value: 'unlocked', label: 'Unlocked' },
              { value: 'locked', label: 'Locked' },
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel="Badge filter"
          />
        }
      />

      {/* Level / XP progression */}
      <SurfaceCard framed className="p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
              Profile progression
            </p>
            <h2 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] leading-tight mt-1">
              Level {levelInfo.level} · {levelInfo.title}
            </h2>
          </div>
          <p className="font-mono text-xs tabular-nums text-mist-muted dark:text-[#9893B0]">
            {levelInfo.xpIntoLevel.toLocaleString()} / {levelInfo.totalForNextLevel.toLocaleString()} XP
            {' · '}
            {levelInfo.remainingXp.toLocaleString()} XP until {levelInfo.nextTitle}
          </p>
        </div>
        <ProgressBar value={levelInfo.progressPercent} tone="sage" height="h-[6px]" />
      </SurfaceCard>

      <section aria-label="Badge overview metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-x-7 gap-y-5">
        <StatMetric
          label="Profile XP"
          value={state.forest.xp.toLocaleString()}
          hint={`Lvl ${levelInfo.level} · ${levelInfo.title}`}
        />
        <StatMetric
          label="Badges unlocked"
          value={`${unlockedCount} / ${evaluations.length}`}
          hint="Achievements earned"
        />
        <StatMetric
          label="Activity tiers"
          value={`${activityTierCount} / ${activityBadges.length}`}
          hint="Activities with a tier badge"
        />
        <StatMetric
          label="Garden Coins"
          value={state.garden.coins.toLocaleString()}
          hint="Open My Garden"
          onClick={() => setRoute('garden')}
        />
      </section>

      {/* Signature daily badges */}
      <section>
        <SectionTitle
          index="Artifacts"
          title="Signature badges"
          meta="Daily Champion, Perfect Day, and Golden Day"
        />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {signatureBadges.map((b) => (
            <SurfaceCard key={b.title} className="p-4 flex items-center gap-3">
              <BadgeEmblem family={b.family} unlocked={b.unlocked} size={56} />
              <div className="min-w-0">
                <p className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] leading-tight">
                  {b.title}
                </p>
                <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums mt-0.5">
                  {b.note}
                </p>
              </div>
            </SurfaceCard>
          ))}
        </div>
      </section>

      {/* Achievement collection */}
      <section>
        <SectionTitle
          index="Collection"
          title="Achievement badges"
          meta={`${unlockedCount} unlocked · ${evaluations.length} total`}
        />
        {visible.length === 0 ? (
          <p className="text-xs text-mist-muted dark:text-[#9893B0]">
            {tab === 'unlocked'
              ? 'No badges unlocked yet — keep going gently, they will appear here.'
              : 'No locked badges left. Everything has been earned.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {visible.map((ev) => {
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

      {/* Activity tier badges */}
      {activityBadges.length > 0 && (
        <section>
          <SectionTitle
            index="Daily activities"
            title="Activity badges"
            meta="Tier badges grow with completed days per activity"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activityBadges.map(({ activity, badge }) => {
              const pct = badge.nextTier
                ? Math.min(100, Math.round((badge.completedDays / Math.max(1, badge.nextTier.daysRequired)) * 100))
                : 100;
              return (
                <SurfaceCard key={activity.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] leading-tight truncate">
                      {activity.name}
                    </p>
                    <span className="font-mono text-[10px] tabular-nums text-mist-muted dark:text-[#9893B0] shrink-0">
                      {badge.completedDays}d completed
                    </span>
                  </div>
                  <ProgressBar value={pct} tone={badge.currentTier ? 'sage' : 'lavender'} height="h-[4px]" />
                  <p className="font-mono text-[10px] tracking-[0.06em] uppercase text-mist-muted dark:text-[#9893B0] tabular-nums">
                    {badge.currentTier
                      ? `Current tier · ${badge.currentTier.title}`
                      : 'Unranked yet'}
                    {badge.nextTier
                      ? ` · Next: ${badge.nextTier.title} (${badge.completedDays}/${badge.nextTier.daysRequired}d)`
                      : ' · Mastered'}
                  </p>
                </SurfaceCard>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
