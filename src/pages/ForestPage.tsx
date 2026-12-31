import React, { Suspense, lazy, useState } from 'react';
import {
  Award,
  BookOpen,
  Compass,
  Droplets,
  Heart,
  Moon,
  Sparkles,
  Sprout,
  Sun,
} from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { evaluateAchievements } from '../services/metrics';
import type { AchievementCategory } from '../types/universe';
import type { ForestZoneId } from '../components/forest/ForestScene3D';
import {
  BotanicalRule,
  FlowerIllustration,
  PageHeader,
  ProgressBar,
  SectionTitle,
  SegmentedTabs,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

const ForestScene3D = lazy(() =>
  import('../components/forest/ForestScene3D').then((m) => ({ default: m.ForestScene3D }))
);

const ACH_ICONS = {
  sprout: Sprout,
  sun: Sun,
  droplet: Droplets,
  book: BookOpen,
  moon: Moon,
  heart: Heart,
  compass: Compass,
  sparkles: Sparkles,
};

const ACH_CATEGORIES: ('All' | AchievementCategory)[] = [
  'All',
  'Focus',
  'Habits',
  'Learning',
  'Health',
  'Journal',
  'Goals',
  'Consistency',
];

export function ForestPage() {
  const { state, levelInfo, setRoute, updateSettings, toggleDecorationPlaced } = useUniverse();
  const [activeZone, setActiveZone] = useState<ForestZoneId>('overview');
  const [achFilter, setAchFilter] = useState<'All' | AchievementCategory>('All');

  const achievementEvals = evaluateAchievements(state);
  const achStateById = new Map(state.forest.achievements.map((a) => [a.id, a]));
  const visibleAchievements = achievementEvals.filter((a) =>
    achFilter === 'All' ? true : a.category === achFilter
  );
  const unlockedCount = state.forest.achievements.filter((a) => a.unlocked).length;

  return (
    <div className="space-y-9 md:space-y-11">
      <PageHeader
        eyebrow="Floating sky sanctuary"
        title="My Forest"
        subtitle="Orbit your suspended island across four atmospheric seasons. Every habit bloomed and quiet breath nourishes the Great Tree."
      />

      <figure className="space-y-2.5">
        <Suspense
          fallback={
            <div className="h-[460px] sm:h-[560px] rounded-2xl bg-cloud dark:bg-[#1F1E37] border border-midnight/12 flex flex-col items-center justify-center gap-3 text-plum dark:text-[#C3BFD4]">
              <Sparkles className="w-7 h-7 text-dream-lavender-deep dark:text-[#9DBCD0]" />
              <p className="quote-italic text-lg">Opening the floating sanctuary...</p>
            </div>
          }
        >
          <ForestScene3D
            season={state.settings.season}
            level={levelInfo.level}
            activeZone={activeZone}
            onSelectZone={setActiveZone}
            onSeasonChange={(season) => updateSettings({ season })}
            onNavigate={setRoute}
          />
        </Suspense>
        <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-mist-muted dark:text-[#9893B0] px-1">
          <span className="quote-italic">Drag to orbit, scroll to draw closer, or choose any sky zone above.</span>
          <span className="font-mono text-[10px] tracking-[0.12em] uppercase">
            Season: {state.settings.season}
          </span>
        </figcaption>
      </figure>

      <section className="py-5 border-y border-midnight/12 dark:border-[#F0EDF6]/12 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">Tree maturity</span>
            <h2 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] mt-0.5 tabular-nums">
              Level {levelInfo.level} · {levelInfo.title}
            </h2>
          </div>
          <p className="font-mono text-xs text-mist-muted dark:text-[#C3BFD4] tabular-nums">
            {levelInfo.xpIntoLevel.toLocaleString()} / {levelInfo.totalForNextLevel.toLocaleString()} XP · {levelInfo.remainingXp.toLocaleString()} XP to {levelInfo.nextTitle}
          </p>
        </div>
        <ProgressBar value={levelInfo.progressPercent} tone="lavender" height="h-[4px]" label="Forest level progress" />
        <p className="quote-italic text-xs text-mist-muted dark:text-[#9893B0]">
          No negative XP for missed days; duplicate entries never inflate rewards.
        </p>
      </section>

      <div className="grid lg:grid-cols-12 gap-9 lg:gap-10">
        <section className="lg:col-span-5">
          <SectionTitle
            index="Flora"
            title="Collected blooms"
            meta={`${state.forest.collectedFlowers.length} dream species thriving`}
          />
          <div className="grid grid-cols-3 gap-3">
            {state.forest.collectedFlowers.map((fl) => (
              <SurfaceCard key={fl} className="flex flex-col items-center gap-1.5 py-4 px-2">
                <FlowerIllustration type={fl} progress={1} size={50} />
                <span className="font-serif-display text-base capitalize text-midnight dark:text-[#F0EDF6]">
                  {fl}
                </span>
              </SurfaceCard>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7">
          <SectionTitle index="Sanctuary" title="Keepsakes" meta="Unlocked as your sky island grows" />
          <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
            {state.forest.decorations.map((dec) => {
              const unlocked = levelInfo.level >= dec.unlockLevel;
              return (
                <li key={dec.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6]">
                      {dec.name}
                    </p>
                    <p className="text-xs text-mist-muted dark:text-[#9893B0] mt-0.5">
                      {dec.description} · Level {dec.unlockLevel} · {dec.zone}
                    </p>
                  </div>
                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => toggleDecorationPlaced(dec.id)}
                      className={`px-3.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer ${
                        dec.placed
                          ? 'bg-midnight border-midnight text-cloud-surface dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                          : 'border-midnight/18 text-midnight hover:bg-cloud dark:border-[#F0EDF6]/20 dark:text-[#F0EDF6]'
                      }`}
                    >
                      {dec.placed ? 'Placed' : 'Place'}
                    </button>
                  ) : (
                    <span className="font-mono text-[10px] tracking-[0.1em] uppercase text-mist-muted dark:text-[#9893B0] whitespace-nowrap">
                      Lvl {dec.unlockLevel}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <div className="grid lg:grid-cols-12 gap-9 lg:gap-10">
        <section className="lg:col-span-7 space-y-4">
          <SectionTitle
            index="Milestones"
            title="Achievements"
            meta={`${unlockedCount} of ${achievementEvals.length} unlocked once`}
          />
          <SegmentedTabs
            options={ACH_CATEGORIES.map((c) => ({ value: c, label: c }))}
            value={achFilter}
            onChange={setAchFilter}
            ariaLabel="Filter achievements by category"
          />
          <div className="grid sm:grid-cols-2 gap-3.5">
            {visibleAchievements.map((ev) => {
              const saved = achStateById.get(ev.id);
              const unlocked = Boolean(saved?.unlocked);
              const Icon = ACH_ICONS[ev.icon] ?? Award;
              const pct = ev.target > 0 ? Math.min(100, Math.round((ev.current / ev.target) * 100)) : 0;
              return (
                <div
                  key={ev.id}
                  className={`p-4 rounded-xl border transition-colors ${
                    unlocked
                      ? 'bg-cloud-surface border-midnight/15 dark:bg-[#1F1E37] dark:border-[#9DBCD0]/38'
                      : 'bg-cloud/45 border-dashed border-midnight/14 dark:bg-[#1A1930] dark:border-[#F0EDF6]/14'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg border border-dream-lavender/35 dark:border-[#9DBCD0]/35 flex items-center justify-center text-dream-lavender-deep dark:text-[#9DBCD0] shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[9.5px] tracking-[0.1em] uppercase text-lavender-deep dark:text-[#9DBCD0]">
                        {ev.category}
                      </p>
                      <p className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] leading-tight">
                        {ev.title}
                      </p>
                      <p className="text-xs text-plum/85 dark:text-[#C3BFD4] mt-1 leading-snug">
                        {ev.description}
                      </p>
                      <div className="mt-2.5 space-y-1">
                        <ProgressBar value={unlocked ? 100 : pct} tone={unlocked ? 'sage' : 'lavender'} height="h-[3px]" />
                        <p className="font-mono text-[10px] tracking-[0.06em] uppercase text-mist-muted dark:text-[#9893B0] tabular-nums">
                          {unlocked
                            ? `Unlocked ${saved?.unlockedDate ?? ''} · +${ev.xpBonus} XP`
                            : `${ev.current} / ${ev.target} · +${ev.xpBonus} XP`}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5">
          <SectionTitle index="Log" title="Reward history" meta="Recent milestones logged" />
          <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
            {state.forest.rewardHistory.slice(0, 10).map((r) => (
              <li key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-midnight dark:text-[#F0EDF6] truncate">{r.label}</p>
                  <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums">{r.date}</p>
                </div>
                <span className="font-mono text-xs text-celestial-mint-deep dark:text-[#A8C7B7] tabular-nums shrink-0">
                  +{r.xp} XP
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <BotanicalRule />
    </div>
  );
}
