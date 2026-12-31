import React, { useMemo, useState } from 'react';
import { Award, Check, Coins, Lock, MapPin, PackageOpen, Sparkles } from 'lucide-react';
import { useUniverse } from '../../hooks/useUniverse';
import {
  COLLECTION_MILESTONES,
  GARDEN_ACHIEVEMENTS,
  GARDEN_CATALOG,
  GARDEN_CATALOG_MAP,
  GARDEN_CATEGORY_LABELS,
  GARDEN_REGIONS,
} from '../../services/gardenCatalog';
import {
  evaluateGardenQuests,
  getGardenLevelInfo,
  getRefundUnitPrice,
} from '../../services/gardenEngine';
import type { GardenItemCategory, SeasonType } from '../../types/universe';
import { EmptyState, ProgressBar, SegmentedTabs, SurfaceCard } from '../ui/BotanicalUI';

export function GardenShopPanel({
  onEnterPlacement,
}: {
  onEnterPlacement: (itemId: string) => void;
}) {
  const { state, purchaseGardenItem } = useUniverse();
  const [category, setCategory] = useState<'all' | GardenItemCategory>('all');
  const garden = state.garden;
  const levelInfo = useMemo(() => getGardenLevelInfo(garden.xp), [garden.xp]);

  const items = useMemo(
    () =>
      category === 'all'
        ? GARDEN_CATALOG
        : GARDEN_CATALOG.filter((i) => i.category === category),
    [category]
  );

  return (
    <div className="space-y-5">
      <div className="overflow-x-auto">
        <SegmentedTabs
          options={[
            { value: 'all', label: 'All' },
            ...(Object.entries(GARDEN_CATEGORY_LABELS) as [GardenItemCategory, string][]).map(
              ([value, label]) => ({ value, label })
            ),
          ]}
          value={category}
          onChange={setCategory}
          ariaLabel="Garden shop categories"
        />
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item) => {
          const locked = levelInfo.level < item.unlockLevel;
          const canAfford = garden.coins >= item.price;
          const owned = garden.inventory[item.id] ?? 0;

          return (
            <SurfaceCard key={item.id} muted={locked} className="p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-dream-lavender-deep dark:text-[#9DBCD0]">
                    {GARDEN_CATEGORY_LABELS[item.category]} · {item.rarity}
                  </span>
                  {item.growthDurationHours && (
                    <span className="font-mono text-[9.5px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                      {Math.round(item.growthDurationHours / 24)}d growth
                    </span>
                  )}
                </div>
                <h3 className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6] leading-tight">
                  {item.name}
                </h3>
                <p className="text-xs text-plum/85 dark:text-[#C3BFD4] leading-relaxed">
                  {item.description}
                </p>
                <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                  {item.width}×{item.height} tiles
                  {item.discoverXp ? ` · +${item.discoverXp} discover XP` : ''}
                  {owned > 0 ? ` · ${owned} owned` : ''}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
                <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-midnight dark:text-[#F0EDF6] tabular-nums">
                  <Coins className="w-3.5 h-3.5 text-[#9E7B3B] dark:text-[#F5E6BE]" />
                  {item.price}
                </span>
                <div className="flex items-center gap-1.5">
                  {owned > 0 && (
                    <button
                      type="button"
                      onClick={() => onEnterPlacement(item.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-celestial-mint-deep/40 text-[11px] font-medium text-midnight hover:bg-celestial-mint/15 dark:border-[#A8C7B7]/40 dark:text-[#F0EDF6] cursor-pointer"
                    >
                      {item.plantable ? 'Plant' : 'Place'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={locked || !canAfford}
                    onClick={() => purchaseGardenItem(item.id, 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-midnight text-cloud-surface text-[11px] font-medium hover:bg-plum disabled:opacity-40 dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                  >
                    {locked ? <Lock className="w-3 h-3" /> : null}
                    {locked ? `Lvl ${item.unlockLevel}` : 'Buy'}
                  </button>
                </div>
              </div>
            </SurfaceCard>
          );
        })}
      </div>
    </div>
  );
}

export function GardenInventoryPanel({
  onEnterPlacement,
}: {
  onEnterPlacement: (itemId: string) => void;
}) {
  const { state, refundGardenItem } = useUniverse();
  const entries = useMemo(
    () =>
      Object.entries(state.garden.inventory)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, qty]) => ({ itemId, qty, def: GARDEN_CATALOG_MAP.get(itemId) }))
        .filter((e): e is { itemId: string; qty: number; def: NonNullable<typeof e.def> } => Boolean(e.def)),
    [state.garden.inventory]
  );

  if (entries.length === 0) {
    return (
      <EmptyState
        title="Your satchel is empty"
        description="Purchase seeds, trees, furniture, or decorations from the Shop to plant and arrange in Starter Meadow."
      />
    );
  }

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {entries.map(({ itemId, qty, def }) => (
        <SurfaceCard key={itemId} className="p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase text-dream-lavender-deep dark:text-[#9DBCD0]">
                {GARDEN_CATEGORY_LABELS[def.category]}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-midnight dark:text-[#F0EDF6] tabular-nums">
                <PackageOpen className="w-3.5 h-3.5 opacity-70" />×{qty}
              </span>
            </div>
            <h3 className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6] mt-1">
              {def.name}
            </h3>
            <p className="text-xs text-mist-muted dark:text-[#9893B0] mt-0.5">
              Refund value: {getRefundUnitPrice(def.price)} Coins (60%)
            </p>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <button
              type="button"
              onClick={() => refundGardenItem(itemId, 1)}
              className="px-2.5 py-1.5 rounded-lg border border-midnight/15 text-[11px] text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
            >
              Refund 1
            </button>
            <button
              type="button"
              onClick={() => onEnterPlacement(itemId)}
              className="px-3 py-1.5 rounded-lg bg-midnight text-cloud-surface text-[11px] font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              {def.plantable ? 'Plant on map' : 'Place on map'}
            </button>
          </div>
        </SurfaceCard>
      ))}
    </div>
  );
}

export function GardenQuestsPanel() {
  const { state, todayKey, claimGardenQuest } = useUniverse();
  const quests = useMemo(
    () => evaluateGardenQuests(state.garden, todayKey),
    [state.garden, todayKey]
  );

  const groups: { kind: 'daily' | 'weekly' | 'long_term'; title: string }[] = [
    { kind: 'daily', title: 'Daily Quests' },
    { kind: 'weekly', title: 'Weekly Quests' },
    { kind: 'long_term', title: 'Long-Term Quests' },
  ];

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g.kind} className="space-y-3">
          <h3 className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">{g.title}</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {quests
              .filter((q) => q.kind === g.kind)
              .map((q) => (
                <SurfaceCard key={q.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6]">
                        {q.title}
                      </h4>
                      <p className="text-xs text-plum/85 dark:text-[#C3BFD4] mt-0.5">
                        {q.description}
                      </p>
                    </div>
                    {q.claimed && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-celestial-mint-deep dark:text-[#A8C7B7] shrink-0">
                        <Check className="w-3 h-3" /> Claimed
                      </span>
                    )}
                  </div>
                  <ProgressBar
                    value={Math.round((q.current / q.target) * 100)}
                    tone={q.claimed ? 'sage' : 'lavender'}
                    label={`${q.title} progress`}
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                    <span className="text-mist-muted dark:text-[#9893B0]">
                      {q.current}/{q.target} · +{q.coinReward} Coins · +{q.xpReward} XP
                    </span>
                    {!q.claimed && (
                      <button
                        type="button"
                        disabled={!q.completed}
                        onClick={() => claimGardenQuest(q.id)}
                        className="px-3 py-1 rounded-lg bg-midnight text-cloud-surface text-[10.5px] font-medium hover:bg-plum disabled:opacity-35 dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                      >
                        Claim
                      </button>
                    )}
                  </div>
                </SurfaceCard>
              ))}
          </div>
        </div>
      ))}

      {/* Permanent Garden Achievements */}
      <div className="space-y-3 pt-2">
        <h3 className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
          Garden Achievements (Permanent)
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {GARDEN_ACHIEVEMENTS.map((ach) => {
            const unlockedAt = state.garden.unlockedAchievements[ach.id];
            return (
              <SurfaceCard key={ach.id} muted={!unlockedAt} className="p-4 flex items-start gap-3">
                <Award
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    unlockedAt
                      ? 'text-dream-lavender-deep dark:text-[#9DBCD0]'
                      : 'text-mist-muted/50 dark:text-[#9893B0]/40'
                  }`}
                />
                <div>
                  <p className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] leading-tight">
                    {ach.title}
                  </p>
                  <p className="text-xs text-mist-muted dark:text-[#9893B0] mt-0.5">
                    {ach.description}
                  </p>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function GardenCollectionPanel() {
  const { state } = useUniverse();
  const species = useMemo(() => GARDEN_CATALOG.filter((i) => i.plantable), []);
  const discoveredCount = Object.keys(state.garden.discoveredSpecies).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {COLLECTION_MILESTONES.map((ms) => {
          const claimed = Boolean(state.garden.claimedXpKeys[ms.key]);
          return (
            <SurfaceCard key={ms.key} muted={!claimed} className="p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums">
                  {ms.count}
                </span>
                <span className="font-mono text-[10px] text-dream-lavender-deep dark:text-[#9DBCD0] tabular-nums">
                  +{ms.xp} XP
                </span>
              </div>
              <ProgressBar value={Math.min(100, Math.round((discoveredCount / ms.count) * 100))} tone={claimed ? 'sage' : 'lavender'} />
              <p className="font-mono text-[9.5px] uppercase text-mist-muted dark:text-[#9893B0]">
                {claimed ? 'Claimed permanently' : `${Math.max(0, ms.count - discoveredCount)} more`}
              </p>
            </SurfaceCard>
          );
        })}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {species.map((item) => {
          const discoveredAt = state.garden.discoveredSpecies[item.id];
          const firstMatureAt = state.garden.claimedXpKeys[`g-first-mature-${item.id}`];
          return (
            <SurfaceCard key={item.id} muted={!discoveredAt} className="p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9.5px] uppercase text-dream-lavender-deep dark:text-[#9DBCD0]">
                  {item.rarity}
                </span>
                <span className="font-mono text-[9.5px] text-mist-muted dark:text-[#9893B0]">
                  {firstMatureAt ? 'Bloom mastered' : discoveredAt ? 'Discovered' : 'Undiscovered'}
                </span>
              </div>
              <h3 className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6]">
                {discoveredAt ? item.name : 'Unknown bloom'}
              </h3>
              <p className="text-xs text-mist-muted dark:text-[#9893B0]">
                {discoveredAt
                  ? item.description
                  : `Unlocks in shop at Garden Level ${item.unlockLevel}.`}
              </p>
            </SurfaceCard>
          );
        })}
      </div>
    </div>
  );
}

export function GardenExpandPanel() {
  const { state, unlockGardenRegion } = useUniverse();
  const levelInfo = useMemo(() => getGardenLevelInfo(state.garden.xp), [state.garden.xp]);

  return (
    <div className="grid sm:grid-cols-2 gap-4">
      {GARDEN_REGIONS.map((reg) => {
        const unlocked = state.garden.unlockedRegions.includes(reg.id);
        const canUnlock =
          !unlocked &&
          levelInfo.level >= reg.unlockLevel &&
          state.garden.coins >= reg.coinCost;

        return (
          <SurfaceCard key={reg.id} muted={!unlocked} className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-dream-lavender-deep dark:text-[#9DBCD0]">
                  <MapPin className="w-3.5 h-3.5" />
                  {reg.width}×{reg.height} tiles
                </span>
                <span className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0]">
                  {unlocked ? 'Unlocked' : `Lvl ${reg.unlockLevel} · ${reg.coinCost} Coins`}
                </span>
              </div>
              <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6]">
                {reg.name}
              </h3>
              <p className="text-xs text-plum/85 dark:text-[#C3BFD4]">{reg.description}</p>
            </div>

            {!unlocked ? (
              <button
                type="button"
                disabled={!canUnlock}
                onClick={() => unlockGardenRegion(reg.id)}
                className="self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum disabled:opacity-40 dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Unlock ({reg.coinCost} Coins · +100 XP)
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-mono text-celestial-mint-deep dark:text-[#A8C7B7]">
                <Check className="w-3.5 h-3.5" /> Explorable in World
              </span>
            )}
          </SurfaceCard>
        );
      })}
    </div>
  );
}

export function GardenSettingsPanel() {
  const { state, updateGardenSettings } = useUniverse();
  const garden = state.garden;

  return (
    <div className="space-y-6 max-w-2xl">
      <SurfaceCard className="p-5 space-y-4">
        <div>
          <label className="block specimen-label text-dream-lavender-deep dark:text-[#9DBCD0] mb-2">
            Season preview override
          </label>
          <select
            value={garden.seasonOverride}
            onChange={(e) =>
              updateGardenSettings({ seasonOverride: e.target.value as 'auto' | SeasonType })
            }
            className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
          >
            <option value="auto">Follow Sanctuary Season ({state.settings.season})</option>
            <option value="spring">Spring (Blossom petals)</option>
            <option value="summer">Summer (Fireflies)</option>
            <option value="autumn">Autumn (Amber leaves)</option>
            <option value="winter">Winter (Soft snow)</option>
          </select>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-midnight dark:text-[#F0EDF6] cursor-pointer">
          <input
            type="checkbox"
            checked={garden.ambientEnabled}
            onChange={(e) => updateGardenSettings({ ambientEnabled: e.target.checked })}
          />
          Enable drifting seasonal particles
        </label>
      </SurfaceCard>

      <SurfaceCard muted className="p-5 space-y-3">
        <p className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
          Recent Garden Ledger ({garden.transactions.length})
        </p>
        {garden.transactions.length === 0 ? (
          <p className="text-xs text-mist-muted dark:text-[#9893B0]">
            No transactions yet. Complete Activity Targets in My Planner to earn Garden Coins.
          </p>
        ) : (
          <ul className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10 max-h-60 overflow-y-auto">
            {garden.transactions.slice(0, 30).map((tx) => (
              <li key={tx.id} className="py-2 flex items-baseline justify-between gap-2 text-xs">
                <span className="text-midnight dark:text-[#F0EDF6] truncate">
                  {tx.labelSnapshot}
                </span>
                <span
                  className={`font-mono tabular-nums shrink-0 ${
                    tx.amount >= 0
                      ? 'text-celestial-mint-deep dark:text-[#A8C7B7]'
                      : 'text-misty-rose-deep dark:text-[#D8A9BD]'
                  }`}
                >
                  {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SurfaceCard>
    </div>
  );
}
