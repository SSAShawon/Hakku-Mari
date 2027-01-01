import React from 'react';
import { ProgressBar } from './BotanicalUI';
import englishTrophy from '../../assets/badges/english.webp';
import academicTrophy from '../../assets/badges/academic.webp';
import programmingTrophy from '../../assets/badges/programming.webp';
import walkingTrophy from '../../assets/badges/walking.webp';
import workoutTrophy from '../../assets/badges/workout.webp';
import namajTrophy from '../../assets/badges/namaj.webp';
import dailyChampionTrophy from '../../assets/badges/daily-champion.webp';
import perfectDayTrophy from '../../assets/badges/perfect-day.webp';
import goldenDayTrophy from '../../assets/badges/golden-day.webp';
import generalTrophy from '../../assets/badges/general.webp';

export type BadgeFamily =
  | 'english'
  | 'academic'
  | 'programming'
  | 'walking'
  | 'workout'
  | 'namaj'
  | 'daily_champion'
  | 'perfect_day'
  | 'golden_day'
  | 'general';

export function inferBadgeFamily(achievementId: string): BadgeFamily {
  if (achievementId.startsWith('ach-act-english')) return 'english';
  if (achievementId.startsWith('ach-act-academic')) return 'academic';
  if (achievementId.startsWith('ach-act-programming')) return 'programming';
  if (achievementId.startsWith('ach-act-walking')) return 'walking';
  if (achievementId.startsWith('ach-act-workout')) return 'workout';
  if (achievementId.startsWith('ach-namaj')) return 'namaj';
  if (achievementId === 'ach-daily-champion') return 'daily_champion';
  if (achievementId === 'ach-perfect-day') return 'perfect_day';
  if (achievementId === 'ach-golden-day') return 'golden_day';
  return 'general';
}

const FAMILY_PALETTE: Record<BadgeFamily, { stroke: string; fill: string; accent: string }> = {
  english: { stroke: '#6D5D9B', fill: 'rgba(169,154,205,0.24)', accent: '#A99ACD' },
  academic: { stroke: '#4E728A', fill: 'rgba(157,188,208,0.24)', accent: '#9DBCD0' },
  programming: { stroke: '#25243F', fill: 'rgba(157,188,208,0.26)', accent: '#6D5D9B' },
  walking: { stroke: '#4F7866', fill: 'rgba(168,199,183,0.26)', accent: '#A8C7B7' },
  workout: { stroke: '#966078', fill: 'rgba(216,169,189,0.26)', accent: '#D8A9BD' },
  namaj: { stroke: '#4E728A', fill: 'rgba(169,154,205,0.24)', accent: '#9DBCD0' },
  daily_champion: { stroke: '#6D5D9B', fill: 'rgba(216,169,189,0.28)', accent: '#D8A9BD' },
  perfect_day: { stroke: '#4F7866', fill: 'rgba(168,199,183,0.3)', accent: '#9DBCD0' },
  golden_day: { stroke: '#966078', fill: 'rgba(240,219,172,0.32)', accent: '#D8A9BD' },
  general: { stroke: '#6D5D9B', fill: 'rgba(169,154,205,0.2)', accent: '#9DBCD0' },
};

const TROPHY_IMAGES: Record<BadgeFamily, string> = {
  english: englishTrophy,
  academic: academicTrophy,
  programming: programmingTrophy,
  walking: walkingTrophy,
  workout: workoutTrophy,
  namaj: namajTrophy,
  daily_champion: dailyChampionTrophy,
  perfect_day: perfectDayTrophy,
  golden_day: goldenDayTrophy,
  general: generalTrophy,
};

/**
 * Trophy emblem: AI-generated golden trophy artwork per badge family.
 * Falls back to the hand-crafted SVG emblem if an image is unavailable.
 */
export function BadgeEmblem({
  family,
  unlocked,
  size = 44,
}: {
  family: BadgeFamily;
  unlocked: boolean;
  size?: number;
}) {
  const pal = FAMILY_PALETTE[family];
  const stroke = unlocked ? pal.stroke : 'currentColor';
  const fill = unlocked ? pal.fill : 'none';
  const opacity = unlocked ? 1 : 0.42;
  const trophyImage = TROPHY_IMAGES[family];

  if (trophyImage) {
    return (
      <img
        src={trophyImage}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={`shrink-0 rounded-full object-cover ring-2 ${
          unlocked
            ? 'ring-[#C99A4B]/80 shadow-[0_2px_10px_rgba(180,140,60,0.35)]'
            : 'ring-midnight/10 grayscale opacity-45 dark:ring-white/10'
        }`}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      style={{ opacity }}
      className={`shrink-0 ${unlocked ? '' : 'text-mist-muted dark:text-[#9893B0]'}`}
    >
      {/* Distinct outer frame silhouette per family */}
      {family === 'namaj' ? (
        <path
          d="M24 4C33 4 40 11.5 40 21V37C40 40.5 37 43 33.5 43H14.5C11 43 8 40.5 8 37V21C8 11.5 15 4 24 4Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.4"
        />
      ) : family === 'programming' || family === 'academic' ? (
        <polygon
          points="24,4 42,14 42,34 24,44 6,34 6,14"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.4"
        />
      ) : family === 'perfect_day' || family === 'golden_day' || family === 'daily_champion' ? (
        <path
          d="M24 3L29.5 10.5L38.5 9.5L37.5 18.5L45 24L37.5 29.5L38.5 38.5L29.5 37.5L24 45L18.5 37.5L9.5 38.5L10.5 29.5L3 24L10.5 18.5L9.5 9.5L18.5 10.5Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.35"
        />
      ) : (
        <circle cx="24" cy="24" r="19" fill={fill} stroke={stroke} strokeWidth="1.4" />
      )}

      {/* Inner symbolic glyph */}
      {family === 'english' && (
        <path
          d="M17 31C21 29 27 23 31 15C25 17 20 22 17 31ZM17 31L14 34"
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {family === 'academic' && (
        <path
          d="M15 18L24 14L33 18V30L24 34L15 30V18ZM24 14V34"
          stroke={stroke}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      )}
      {family === 'programming' && (
        <path
          d="M19 19L14 24L19 29M29 19L34 24L29 29M26 17L22 31"
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {family === 'walking' && (
        <path
          d="M16 32C18 25 22 21 31 17C29 25 24 30 16 32ZM18 27L24 23"
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {family === 'workout' && (
        <path
          d="M24 14C28 19 30 22 30 26C30 30 27.3 33 24 33C20.7 33 18 30 18 26C18 22 21 18 24 14Z"
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {family === 'namaj' && (
        <>
          <path
            d="M26 16A7.5 7.5 0 1 0 30 28.5A6 6 0 1 1 26 16Z"
            stroke={stroke}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="29" cy="18" r="1.2" fill={stroke} />
        </>
      )}
      {(family === 'daily_champion' || family === 'perfect_day' || family === 'golden_day' || family === 'general') && (
        <path
          d="M24 14C25.2 20.5 27.5 22.8 34 24C27.5 25.2 25.2 27.5 24 34C22.8 27.5 20.5 25.2 14 24C20.5 22.8 22.8 20.5 24 14Z"
          stroke={stroke}
          strokeWidth="1.4"
          fill={unlocked ? pal.accent : 'none'}
          fillOpacity={0.35}
        />
      )}
    </svg>
  );
}

export function CollectibleBadgeCard({
  id,
  title,
  description,
  unlocked,
  unlockedDate,
  current,
  target,
  xpBonus,
}: {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  unlockedDate?: string;
  current: number;
  target: number;
  xpBonus: number;
}) {
  const family = inferBadgeFamily(id);
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

  return (
    <div
      className={`rounded-xl border p-4 transition-colors ${
        unlocked
          ? 'bg-cloud-surface border-midnight/15 dark:bg-[#1F1E37] dark:border-[#9DBCD0]/38'
          : 'bg-cloud/45 border-dashed border-midnight/14 dark:bg-[#1A1930]/75 dark:border-[#F0EDF6]/14'
      }`}
    >
      <div className="flex items-start gap-3">
        <BadgeEmblem family={family} unlocked={unlocked} size={54} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] leading-tight">
            {title}
          </p>
          <p className="text-xs text-plum/85 dark:text-[#C3BFD4] leading-snug">{description}</p>
          <ProgressBar
            value={unlocked ? 100 : pct}
            tone={unlocked ? 'sage' : 'lavender'}
            height="h-[3px]"
          />
          <p className="font-mono text-[10px] tracking-[0.06em] uppercase text-mist-muted dark:text-[#9893B0] tabular-nums">
            {unlocked
              ? xpBonus > 0
                ? `Unlocked ${unlockedDate ?? ''} · +${xpBonus} XP`
                : `Unlocked ${unlockedDate ?? ''} · Daily badge`
              : xpBonus > 0
              ? `${current} / ${target} · +${xpBonus} XP`
              : `${current} / ${target} · Daily reward badge`}
          </p>
        </div>
      </div>
    </div>
  );
}
