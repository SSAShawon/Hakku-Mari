import React from 'react';
import {
  Backpack,
  BookMarked,
  Coins,
  Flower2,
  Map as MapIcon,
  Moon,
  ScrollText,
  Sun,
  Sunrise,
  Sunset,
  Settings,
  Sparkles,
  Store,
} from 'lucide-react';
import type { SeasonType } from '../../types/universe';
import type { DreamscapePeriod } from '../../services/dreamscapeTime';

export const GARDEN_PERIOD_META: Record<
  DreamscapePeriod,
  { label: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  dawn: { label: 'Dawn', Icon: Sunrise },
  daylight: { label: 'Daylight', Icon: Sun },
  golden: { label: 'Golden Hour', Icon: Sunset },
  moonlight: { label: 'Moonlight', Icon: Moon },
};

export type GardenOverlay =
  | 'world'
  | 'shop'
  | 'inventory'
  | 'quests'
  | 'collection'
  | 'expand'
  | 'settings'
  | 'habits';

export function GardenTopHud({
  level,
  xpIntoLevel,
  xpForNextLevel,
  progressPercent,
  coins,
  season,
  earnedToday,
  dailyCap,
  period,
}: {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPercent: number;
  coins: number;
  season: SeasonType;
  earnedToday: number;
  dailyCap: number;
  period?: DreamscapePeriod;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-midnight/12 dark:border-[#F0EDF6]/14 bg-cloud-surface/92 dark:bg-[#1F1E37]/90 px-4 py-3">
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-9 h-9 rounded-full bg-gradient-to-br from-[#A99ACD]/35 to-[#9DBCD0]/35 border border-dream-lavender-deep/35 dark:border-[#9DBCD0]/40 flex items-center justify-center font-serif-display text-lg text-midnight dark:text-[#F0EDF6] shrink-0">
          {level}
        </span>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
              Garden Lvl {level}
            </span>
            <span className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums">
              {xpIntoLevel}/{xpForNextLevel} XP
            </span>
          </div>
          <div className="mt-1 w-32 sm:w-44 h-[4px] rounded-full bg-midnight/10 dark:bg-[#F0EDF6]/12 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#6D5D9B] to-[#A8C7B7] dark:from-[#A99ACD] dark:to-[#9DBCD0] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        {period && (() => {
          const meta = GARDEN_PERIOD_META[period];
          const PeriodIcon = meta.Icon;
          return (
            <span
              title={`Garden light: ${meta.label}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-dream-lavender/15 text-midnight dark:bg-[#2A2847] dark:text-[#C3BFD4] font-mono text-[10.5px] uppercase tracking-[0.06em]"
            >
              <PeriodIcon className="w-3 h-3 text-dream-lavender-deep dark:text-[#9DBCD0]" />
              {meta.label}
            </span>
          );
        })()}
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-dream-lavender/15 text-midnight dark:bg-[#2A2847] dark:text-[#C3BFD4] font-mono text-[10.5px] uppercase tracking-[0.06em]">
          <Sparkles className="w-3 h-3 text-dream-lavender-deep dark:text-[#9DBCD0]" />
          {season}
        </span>
        <div className="flex flex-col items-end gap-1">
          <span
            title={`Daily activity rewards: ${earnedToday} / ${dailyCap} Coins`}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5ECD4] border border-[#C9A86A]/40 text-[#4B3A1D] dark:bg-[#2E2940] dark:border-[#9DBCD0]/35 dark:text-[#F5E6BE] font-mono text-xs font-medium tabular-nums"
          >
            <Coins className="w-3.5 h-3.5" />
            {coins.toLocaleString()}
          </span>
          <div className="w-[118px] h-[4px] rounded-full bg-midnight/10 dark:bg-[#F0EDF6]/12 overflow-hidden" title={`Today: ${earnedToday} / ${dailyCap} Coins earned`}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#C9A86A] to-[#A8C7B7] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.round((earnedToday / Math.max(1, dailyCap)) * 100))}%` }}
            />
          </div>
          <span className="font-mono text-[9px] tracking-[0.06em] uppercase text-mist-muted dark:text-[#9893B0] tabular-nums">
            Today {earnedToday}/{dailyCap}
          </span>
        </div>
      </div>
    </div>
  );
}

const DOCK_ITEMS: {
  id: GardenOverlay;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'world', label: 'World', icon: Sparkles },
  { id: 'shop', label: 'Shop', icon: Store },
  { id: 'inventory', label: 'Inventory', icon: Backpack },
  { id: 'quests', label: 'Quests', icon: ScrollText },
  { id: 'collection', label: 'Collection', icon: BookMarked },
  { id: 'expand', label: 'Expand', icon: MapIcon },
  { id: 'habits', label: 'Habit Blooms', icon: Flower2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function GardenDock({
  active,
  onChange,
  inventoryCount,
  claimableQuests,
  readyCrops = 0,
}: {
  active: GardenOverlay;
  onChange: (next: GardenOverlay) => void;
  inventoryCount: number;
  claimableQuests: number;
  readyCrops?: number;
}) {
  return (
    <nav
      aria-label="My Garden controls"
      className="flex items-center gap-1.5 overflow-x-auto pb-1"
    >
      {DOCK_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
              isActive
                ? 'bg-midnight text-cloud-surface border-midnight dark:bg-[#9DBCD0] dark:text-[#141326] dark:border-[#9DBCD0]'
                : 'bg-cloud-surface/90 text-midnight border-midnight/12 hover:bg-cloud dark:bg-[#1F1E37] dark:text-[#F0EDF6] dark:border-[#F0EDF6]/14 dark:hover:bg-[#2A2847]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{item.label}</span>
            {item.id === 'inventory' && inventoryCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-dream-lavender/35 text-[9.5px] font-mono tabular-nums">
                {inventoryCount}
              </span>
            )}
            {item.id === 'world' && readyCrops > 0 && (
              <span title={`${readyCrops} crop${readyCrops === 1 ? '' : 's'} ready to collect`} className="ml-0.5 px-1.5 py-0.2 rounded-full bg-celestial-mint text-[#141326] text-[9.5px] font-mono tabular-nums">
                {readyCrops} ready
              </span>
            )}
            {item.id === 'quests' && claimableQuests > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-celestial-mint text-[#141326] text-[9.5px] font-mono tabular-nums">
                {claimableQuests}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
