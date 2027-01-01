import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Backpack,
  Check,
  Clock,
  Coins,
  Edit3,
  Flower2,
  Minus,
  Move,
  Package,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScrollText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { DREAMSCAPE_GARDEN_BLOOM } from '../constants/images';
import { getDreamscapePeriod, resolveCurrentDreamscapeDate } from '../services/dreamscapeTime';
import { DAILY_GARDEN_COIN_CAP, GARDEN_CATALOG_MAP, LANDMARK_ITEMS } from '../services/gardenCatalog';
import {
  evaluateGardenQuests,
  formatRemainingGrowth,
  getEarnedActivityCoinsForDate,
  getGardenLevelInfo,
  getPlantGrowthInfo,
} from '../services/gardenEngine';
import { GardenCanvas, type SelectedEntity } from '../components/garden/GardenCanvas';
import { GardenDock, GardenTopHud, type GardenOverlay } from '../components/garden/GardenHud';
import {
  GardenCollectionPanel,
  GardenExpandPanel,
  GardenInventoryPanel,
  GardenQuestsPanel,
  GardenSettingsPanel,
  GardenShopPanel,
} from '../components/garden/GardenPanels';
import {
  getDailyHabitStats,
  getHabitProgressRatio,
  getOffsetDateKey,
  isHabitCompletedOn,
  isHabitRestOn,
} from '../services/calculations';
import {
  WEEKDAY_SHORT,
  calculateBestHabitStreak,
  calculateCurrentHabitStreak,
  calculateHabitConsistency28,
  isHabitScheduledOn,
} from '../services/metrics';
import type { BlossomType, Habit, HabitCategory } from '../types/universe';
import {
  ConfirmDialog,
  EmptyState,
  FlowerIllustration,
  ModalDialog,
  PageHeader,
  ProgressBar,
  SafeImage,
  SectionTitle,
  SegmentedTabs,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

const CATEGORIES: ('All' | HabitCategory)[] = [
  'All',
  'Wellness',
  'Mindfulness',
  'Growth',
  'Work',
  'Connection',
  'Finance',
];

const BLOSSOMS: BlossomType[] = ['peony', 'lavender', 'daisy', 'camellia', 'lotus', 'poppy'];

const DREAM_NAMES: Record<BlossomType, string> = {
  peony: 'Misty rose peony',
  lavender: 'Twilight lavender',
  daisy: 'Cloud star daisy',
  camellia: 'Dusk camellia',
  lotus: 'Moonlit pool lotus',
  poppy: 'Celestial mint poppy',
};

export function GardenPage() {
  const {
    state,
    todayKey,
    levelInfo,
    setRoute,
    setHabitProgress,
    toggleHabitComplete,
    toggleHabitRestDay,
    toggleHabitPaused,
    archiveHabit,
    deleteHabit,
    saveHabit,
    syncGardenRewardsAndProgression,
    plantGardenSeed,
    collectGardenCrop,
    collectAllGardenCrops,
    uprootGardenCrop,
    placeGardenObject,
    moveGardenObject,
    pickupGardenObject,
  } = useUniverse();

  const [gardenView, setGardenView] = useState<GardenOverlay>('world');
  const [placementItemId, setPlacementItemId] = useState<string | null>(null);
  const [movingObject, setMovingObject] = useState<{ id: string; itemId: string; originX: number; originY: number; width: number; height: number; placedAtIso: string } | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<SelectedEntity>(null);
  const [uprootTargetId, setUprootTargetId] = useState<string | null>(null);

  // Sync eligible Activity Coins & automatic discovery/first-maturity XP on mount and gently every 60s
  useEffect(() => {
    syncGardenRewardsAndProgression();
    const id = window.setInterval(syncGardenRewardsAndProgression, 60_000);
    return () => window.clearInterval(id);
  }, [syncGardenRewardsAndProgression]);

  const gardenLevel = useMemo(() => getGardenLevelInfo(state.garden.xp), [state.garden.xp]);
  const earnedToday = useMemo(
    () => getEarnedActivityCoinsForDate(state.garden, todayKey),
    [state.garden, todayKey]
  );
  const inventoryTotal = useMemo(
    () => Object.values(state.garden.inventory).reduce((s, q) => s + q, 0),
    [state.garden.inventory]
  );
  const claimableQuestsCount = useMemo(
    () => evaluateGardenQuests(state.garden, todayKey).filter((q) => q.completed && !q.claimed).length,
    [state.garden, todayKey]
  );
  const readyCrops = useMemo(
    () =>
      state.garden.plantedCrops.filter(
        (c) => !c.collectedAtIso && getPlantGrowthInfo(c).isMature
      ),
    [state.garden.plantedCrops]
  );
  const nextBloom = useMemo(() => {
    const growing = state.garden.plantedCrops
      .filter((c) => !c.collectedAtIso)
      .map((c) => ({ crop: c, growth: getPlantGrowthInfo(c) }))
      .filter((x) => !x.growth.isMature)
      .sort((a, b) => a.growth.remainingMs - b.growth.remainingMs);
    return growing[0] ?? null;
  }, [state.garden.plantedCrops]);
  const handleCollectAll = () => {
    if (collectAllGardenCrops()) {
      setSelectedEntity(null);
    }
  };
  const activeSeason =
    state.garden.seasonOverride === 'auto' ? state.settings.season : state.garden.seasonOverride;
  const activePeriod = getDreamscapePeriod(resolveCurrentDreamscapeDate());

  const handleEnterPlacement = (itemId: string) => {
    setMovingObject(null);
    setSelectedEntity(null);
    setPlacementItemId(itemId);
    setGardenView('world');
  };

  const handlePlaceAtTile = (tileX: number, tileY: number) => {
    if (movingObject) {
      if (moveGardenObject(movingObject.id, tileX, tileY)) {
        setMovingObject(null);
      }
      return;
    }
    if (!placementItemId) return;
    const def = GARDEN_CATALOG_MAP.get(placementItemId);
    if (!def) return;
    const ok = def.plantable
      ? plantGardenSeed(placementItemId, tileX, tileY)
      : placeGardenObject(placementItemId, tileX, tileY);
    if (ok && (state.garden.inventory[placementItemId] ?? 0) <= 1) {
      setPlacementItemId(null);
    }
  };

  const [category, setCategory] = useState<'All' | HabitCategory>('All');
  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Habit | null>(null);

  const [name, setName] = useState('');
  const [formCategory, setFormCategory] = useState<HabitCategory>('Wellness');
  const [blossom, setBlossom] = useState<BlossomType>('peony');
  const [kind, setKind] = useState<'binary' | 'measurable'>('binary');
  const [target, setTarget] = useState('1');
  const [unit, setUnit] = useState('session');
  const [xpReward, setXpReward] = useState('25');
  const [scheduledDays, setScheduledDays] = useState<number[]>([]);
  const [historyRange, setHistoryRange] = useState<'7' | '28'>('7');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');

  const stats = useMemo(() => getDailyHabitStats(state.habits, todayKey), [state.habits, todayKey]);
  const last7Keys = useMemo(() => Array.from({ length: 7 }, (_, i) => getOffsetDateKey(i - 6)), []);
  const last28Keys = useMemo(() => Array.from({ length: 28 }, (_, i) => getOffsetDateKey(i - 27)), []);
  const matrixKeys = historyRange === '28' ? last28Keys : last7Keys;

  const filtered = useMemo(() => {
    return state.habits.filter((h) => {
      if (showArchived ? !h.archived : h.archived) return false;
      if (category !== 'All' && h.category !== category) return false;
      return true;
    });
  }, [state.habits, category, showArchived]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setFormCategory('Wellness');
    setBlossom('peony');
    setKind('binary');
    setTarget('1');
    setUnit('session');
    setXpReward('25');
    setScheduledDays([]);
    setNote('');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (h: Habit) => {
    setEditing(h);
    setName(h.name);
    setFormCategory(h.category);
    setBlossom(h.blossom);
    setKind(h.kind);
    setTarget(String(h.target));
    setUnit(h.unit);
    setXpReward(String(h.xpReward));
    setScheduledDays(h.scheduledDays ?? []);
    setNote(h.note ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Please give this habit a gentle name.');
      return;
    }
    const numTarget = Math.max(1, Number(target) || 1);
    const numXp = Math.max(5, Math.min(100, Number(xpReward) || 20));
    saveHabit({
      id: editing?.id,
      name: name.trim(),
      category: formCategory,
      blossom,
      kind,
      target: kind === 'binary' ? 1 : numTarget,
      unit: kind === 'binary' ? 'session' : unit.trim() || 'units',
      xpReward: numXp,
      paused: editing?.paused ?? false,
      archived: editing?.archived ?? false,
      scheduledDays: scheduledDays.length > 0 && scheduledDays.length < 7 ? [...scheduledDays].sort((a, b) => a - b) : undefined,
      note: note.trim(),
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-6 md:space-y-8">
      <PageHeader
        eyebrow="Cozy fantasy sanctuary"
        title="My Garden"
        subtitle="Grow your world, one day at a time. Complete Activity Targets in My Planner to earn Garden Coins — your existing habits remain safe inside Habit Blooms."
        action={
          gardenView === 'habits' ? (
            <>
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="px-4 py-2 rounded-lg border border-midnight/16 text-xs font-medium text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] dark:hover:bg-[#2A2847] cursor-pointer"
              >
                {showArchived ? 'Active blooms' : 'Resting archive'}
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New habit
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={syncGardenRewardsAndProgression}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-midnight/16 text-xs font-medium text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] dark:hover:bg-[#2A2847] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-dream-lavender-deep dark:text-[#9DBCD0]" />
              Claim rewards
            </button>
          )
        }
      />

      <GardenTopHud
        level={gardenLevel.level}
        xpIntoLevel={gardenLevel.xpIntoLevel}
        xpForNextLevel={gardenLevel.xpForNextLevel}
        progressPercent={gardenLevel.progressPercent}
        coins={state.garden.coins}
        season={activeSeason}
        earnedToday={earnedToday}
        dailyCap={DAILY_GARDEN_COIN_CAP}
        period={activePeriod}
      />

      <GardenDock
        active={gardenView}
        onChange={(next) => {
          setGardenView(next);
          if (next !== 'world') {
            setPlacementItemId(null);
            setMovingObject(null);
            setSelectedEntity(null);
          }
        }}
        inventoryCount={inventoryTotal}
        claimableQuests={claimableQuestsCount}
        readyCrops={readyCrops.length}
      />

      {gardenView === 'world' && (
        <div className="space-y-4">
          {/* Smart next-step tip: surfaces the most rewarding thing to do right now */}
          {readyCrops.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-celestial-mint-deep/35 bg-celestial-mint/15 px-4 py-3 dark:border-[#A8C7B7]/35 dark:bg-[#223438]/60">
              <div className="flex items-start gap-2.5 min-w-0">
                <Flower2 className="w-4.5 h-4.5 text-celestial-mint-deep dark:text-[#A8C7B7] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6]">
                    {readyCrops.length} crop{readyCrops.length === 1 ? ' is' : 's are'} blooming and ready
                  </p>
                  <p className="font-mono text-[10.5px] text-mist-muted dark:text-[#9893B0] tabular-nums mt-0.5">
                    {readyCrops.map((c) => GARDEN_CATALOG_MAP.get(c.itemId)?.name ?? c.itemId).slice(0, 3).join(' · ')}
                    {readyCrops.length > 3 ? ` · +${readyCrops.length - 3} more` : ''}
                    {nextBloom ? ` · Next bloom in ${formatRemainingGrowth(nextBloom.growth.remainingMs)}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCollectAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer shrink-0"
              >
                <Flower2 className="w-3.5 h-3.5" />
                Collect all ({readyCrops.length})
              </button>
            </div>
          ) : claimableQuestsCount > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-dream-lavender-deep/35 bg-dream-lavender/12 px-4 py-3 dark:border-[#9DBCD0]/35 dark:bg-[#2A2847]/60">
              <div className="flex items-start gap-2.5 min-w-0">
                <ScrollText className="w-4.5 h-4.5 text-dream-lavender-deep dark:text-[#9DBCD0] shrink-0 mt-0.5" />
                <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6]">
                  {claimableQuestsCount} quest reward{claimableQuestsCount === 1 ? '' : 's'} waiting to be claimed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGardenView('quests')}
                className="inline-flex items-center px-3.5 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer shrink-0"
              >
                Open Quests
              </button>
            </div>
          ) : inventoryTotal > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-midnight/14 bg-cloud-surface px-4 py-3 dark:border-[#F0EDF6]/14 dark:bg-[#1F1E37]/80">
              <div className="flex items-start gap-2.5 min-w-0">
                <Backpack className="w-4.5 h-4.5 text-dream-lavender-deep dark:text-[#9DBCD0] shrink-0 mt-0.5" />
                <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6]">
                  You have {inventoryTotal} item{inventoryTotal === 1 ? '' : 's'} in your bag — place {inventoryTotal === 1 ? 'it' : 'them'} in the garden
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGardenView('inventory')}
                className="inline-flex items-center px-3.5 py-2 rounded-lg border border-midnight/16 text-xs font-medium text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer shrink-0"
              >
                Open Inventory
              </button>
            </div>
          ) : earnedToday < DAILY_GARDEN_COIN_CAP ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#C9A86A]/40 bg-[#F5ECD4]/60 px-4 py-3 dark:border-[#9DBCD0]/30 dark:bg-[#2E2940]/70">
              <div className="flex items-start gap-2.5 min-w-0">
                <Coins className="w-4.5 h-4.5 text-[#9E7B3B] dark:text-[#F5E6BE] shrink-0 mt-0.5" />
                <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6]">
                  Earn Garden Coins today — {earnedToday}/{DAILY_GARDEN_COIN_CAP} earned
                  {nextBloom ? <span className="font-mono text-[10.5px] font-normal text-mist-muted dark:text-[#9893B0] tabular-nums"> · Next bloom in {formatRemainingGrowth(nextBloom.growth.remainingMs)}</span> : null}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('planner')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer shrink-0"
              >
                <Clock className="w-3.5 h-3.5" />
                Open My Planner
              </button>
            </div>
          ) : nextBloom ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-midnight/14 bg-cloud-surface px-4 py-3 dark:border-[#F0EDF6]/14 dark:bg-[#1F1E37]/80">
              <Clock className="w-4.5 h-4.5 text-dream-lavender-deep dark:text-[#9DBCD0] shrink-0" />
              <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6] tabular-nums">
                Next bloom: {GARDEN_CATALOG_MAP.get(nextBloom.crop.itemId)?.name ?? nextBloom.crop.itemId} in {formatRemainingGrowth(nextBloom.growth.remainingMs)}
              </p>
            </div>
          ) : null}
          {(placementItemId || movingObject) && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-celestial-mint-deep/35 bg-celestial-mint/15 px-4 py-2.5 text-xs text-midnight dark:border-[#A8C7B7]/35 dark:bg-[#223438]/60 dark:text-[#F0EDF6]">
              <span>
                {movingObject
                  ? 'Click any valid unlocked tile to move this object.'
                  : `Click a valid unlocked tile to place ${GARDEN_CATALOG_MAP.get(placementItemId ?? '')?.name ?? 'item'}.`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPlacementItemId(null);
                  setMovingObject(null);
                }}
                className="inline-flex items-center gap-1 font-medium underline cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
            </div>
          )}

          <GardenCanvas
            garden={state.garden}
            season={activeSeason}
            period={activePeriod}
            placementItemId={placementItemId}
            movingObject={movingObject}
            selectedId={
              selectedEntity?.kind === 'crop'
                ? selectedEntity.crop.id
                : selectedEntity?.kind === 'object'
                ? selectedEntity.obj.id
                : null
            }
            reducedMotion={state.settings.reducedMotion}
            onSelectEntity={setSelectedEntity}
            onPlaceAtTile={handlePlaceAtTile}
          />

          {/* Compact Selected Entity Inspector */}
          {selectedEntity?.kind === 'crop' && (() => {
            const crop =
              state.garden.plantedCrops.find((c) => c.id === selectedEntity.crop.id) ??
              selectedEntity.crop;
            const def = GARDEN_CATALOG_MAP.get(crop.itemId);
            const growth = getPlantGrowthInfo(crop);
            return (
              <SurfaceCard className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6]">
                      {def?.name ?? crop.itemId}
                    </h3>
                    <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded-full bg-dream-lavender/20 text-dream-lavender-deep dark:bg-[#2A2847] dark:text-[#9DBCD0]">
                      {growth.stage}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                    {Math.round(growth.progress * 100)}% · {formatRemainingGrowth(growth.remainingMs)}
                    {crop.collectedAtIso ? ' · Collected (blooming forever)' : ''}
                  </p>
                  <ProgressBar
                    value={Math.round(growth.progress * 100)}
                    tone={growth.isMature ? 'sage' : 'lavender'}
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {growth.isMature && !crop.collectedAtIso && (
                    <button
                      type="button"
                      onClick={() => collectGardenCrop(crop.id)}
                      className="px-3.5 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                    >
                      Collect
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setUprootTargetId(crop.id)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-misty-rose-deep/40 text-xs text-misty-rose-deep dark:border-[#D8A9BD]/40 dark:text-[#D8A9BD] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>
              </SurfaceCard>
            );
          })()}

          {selectedEntity?.kind === 'object' && (() => {
            const obj =
              state.garden.placedObjects.find((o) => o.id === selectedEntity.obj.id) ??
              selectedEntity.obj;
            const landmark = LANDMARK_ITEMS[obj.itemId];
            const def = GARDEN_CATALOG_MAP.get(obj.itemId);
            return (
              <SurfaceCard className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6]">
                    {landmark?.name ?? def?.name ?? obj.itemId}
                  </h3>
                  <p className="font-mono text-[10.5px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                    Tile ({obj.originX}, {obj.originY}) · {obj.width}×{obj.height}
                    {obj.protected ? ' · Protected landmark' : ''}
                  </p>
                </div>
                {!obj.protected && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMovingObject(obj);
                        setSelectedEntity(null);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-midnight/16 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
                    >
                      <Move className="w-3.5 h-3.5" /> Move
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pickupGardenObject(obj.id);
                        setSelectedEntity(null);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-midnight/16 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
                    >
                      <Package className="w-3.5 h-3.5" /> Store
                    </button>
                  </div>
                )}
              </SurfaceCard>
            );
          })()}

          <ConfirmDialog
            open={Boolean(uprootTargetId)}
            onClose={() => setUprootTargetId(null)}
            onConfirm={() => {
              if (uprootTargetId) {
                uprootGardenCrop(uprootTargetId);
                setSelectedEntity(null);
              }
            }}
            title="Clear this plant?"
            message="This clears the tile for a new seed. All species discoveries, achievements, and Garden XP remain permanently preserved."
            confirmLabel="Clear plant"
          />
        </div>
      )}

      {gardenView === 'shop' && <GardenShopPanel onEnterPlacement={handleEnterPlacement} />}
      {gardenView === 'inventory' && <GardenInventoryPanel onEnterPlacement={handleEnterPlacement} />}
      {gardenView === 'quests' && <GardenQuestsPanel />}
      {gardenView === 'collection' && <GardenCollectionPanel />}
      {gardenView === 'expand' && <GardenExpandPanel />}
      {gardenView === 'settings' && <GardenSettingsPanel />}

      {gardenView === 'habits' && (
        <div className="space-y-9 md:space-y-11">

      {/* Atmospheric Split Showcase Banner */}
      <section className="grid lg:grid-cols-12 rounded-2xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/14 bg-cloud-surface dark:bg-[#1F1E37]">
        <div className="lg:col-span-5 relative min-h-[220px] sm:min-h-[250px] overflow-hidden">
          <SafeImage
            src={DREAMSCAPE_GARDEN_BLOOM}
            alt="Translucent lavender, mint, and misty rose dream flowers emerging above a dark moonlit pool"
            className="w-full h-full object-cover object-center"
            accent="lavender"
            fallbackTitle="Moonlit Blooms"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#141326]/72 via-transparent to-transparent flex items-end p-5"
          >
            <p className="quote-italic text-lg text-[#F0EDF6]">
              Level {levelInfo.level} · {levelInfo.title}
            </p>
          </div>
        </div>
        <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">Daily bloom pool</span>
              <h2 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] mt-1 tabular-nums">
                {stats.percentage}% in bloom · {stats.completedCount} tended · {stats.restCount} resting
              </h2>
            </div>
            <span className="font-mono text-xs text-mist-muted dark:text-[#9893B0] tabular-nums">
              {levelInfo.xpIntoLevel.toLocaleString()} XP
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {state.habits
              .filter((h) => !h.archived)
              .slice(0, 10)
              .map((h) => {
                const ratio = getHabitProgressRatio(h, todayKey);
                const done = isHabitCompletedOn(h, todayKey);
                const resting = isHabitRestOn(h, todayKey);
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => toggleHabitComplete(h.id, todayKey)}
                    title={`${h.name} — click to toggle`}
                    className="flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl hover:bg-cloud dark:hover:bg-[#2A2847]/70 transition-colors cursor-pointer"
                  >
                    <FlowerIllustration type={h.blossom} progress={resting ? 0.45 : ratio} size={42} />
                    <span className="text-[11px] font-medium text-midnight dark:text-[#F0EDF6] truncate w-full text-center">
                      {h.name.split(' ')[0]}
                    </span>
                    <span className="font-mono text-[9.5px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                      {h.paused ? 'PAUSE' : resting ? 'REST' : done ? 'FULL' : `${Math.round(ratio * 100)}%`}
                    </span>
                  </button>
                );
              })}
          </div>
          <ProgressBar value={stats.percentage} tone="sage" height="h-[4px]" label="Overall garden bloom" />
        </div>
      </section>

      <SegmentedTabs
        options={CATEGORIES.map((c) => ({ value: c, label: c }))}
        value={category}
        onChange={setCategory}
        ariaLabel="Filter habits by category"
      />

      {filtered.length === 0 ? (
        <EmptyState
          title={showArchived ? 'No resting habits' : 'No blooms in this bed yet'}
          description={
            showArchived
              ? 'Habits you step back from remain safely stored here.'
              : 'Plant a small, realistic habit to begin growing your sky garden.'
          }
          actionLabel={!showArchived ? 'New habit' : undefined}
          onAction={!showArchived ? openCreate : undefined}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filtered.map((habit) => {
            const val = habit.history[todayKey] ?? 0;
            const ratio = getHabitProgressRatio(habit, todayKey);
            const done = isHabitCompletedOn(habit, todayKey);
            const resting = isHabitRestOn(habit, todayKey);
            const streak = calculateCurrentHabitStreak(habit);
            const bestStreak = calculateBestHabitStreak(habit);
            const consistency = calculateHabitConsistency28(habit);
            const scheduledLabel =
              habit.scheduledDays && habit.scheduledDays.length > 0 && habit.scheduledDays.length < 7
                ? habit.scheduledDays.map((d) => WEEKDAY_SHORT[d]).join(', ')
                : 'Daily';

            return (
              <SurfaceCard key={habit.id} className="p-5 sm:p-6 flex flex-col gap-5">
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-midnight/8 dark:border-[#F0EDF6]/10">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-mist-muted dark:text-[#9DBCD0] min-w-0">
                    <span className="text-xs truncate">{DREAM_NAMES[habit.blossom]}</span>
                    <span aria-hidden="true" className="opacity-45">·</span>
                    <span className="font-mono text-[10.5px] tabular-nums shrink-0">{streak}d streak (best {bestStreak}d)</span>
                    <span aria-hidden="true" className="opacity-45">·</span>
                    <span className="font-mono text-[10.5px] tabular-nums shrink-0">
                      {consistency.rate !== null ? `${consistency.rate}% (28d)` : '— (28d)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(habit)}
                      aria-label={`Edit ${habit.name}`}
                      className="p-1.5 text-mist-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleHabitPaused(habit.id)}
                      aria-label={habit.paused ? `Resume ${habit.name}` : `Pause ${habit.name}`}
                      className="p-1.5 text-mist-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      {habit.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => archiveHabit(habit.id)}
                      aria-label={habit.archived ? `Restore ${habit.name}` : `Archive ${habit.name}`}
                      className="p-1.5 text-mist-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(habit)}
                      aria-label={`Delete ${habit.name}`}
                      className="p-1.5 text-mist-muted hover:text-misty-rose-deep dark:text-[#9893B0] dark:hover:text-[#D8A9BD] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="p-2 rounded-xl bg-cloud/85 dark:bg-[#17162A] border border-midnight/8 dark:border-[#F0EDF6]/10 shrink-0">
                    <FlowerIllustration type={habit.blossom} progress={resting ? 0.45 : ratio} size={58} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] leading-tight">
                      {habit.name}
                    </h3>
                    <p className="text-xs text-mist-muted dark:text-[#9893B0] tabular-nums mt-1">
                      {habit.category} · {scheduledLabel} · +{habit.xpReward} XP
                    </p>
                    {habit.note && (
                      <p className="quote-italic text-sm text-plum/85 dark:text-[#C3BFD4] mt-2 leading-snug">
                        “{habit.note}”
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums text-mist-muted dark:text-[#C3BFD4]">
                    <span>
                      {resting
                        ? 'Resting today — honored gently'
                        : habit.paused
                        ? 'Paused gently'
                        : `${val} / ${habit.target} ${habit.unit}`}
                    </span>
                    <span>{Math.round(ratio * 100)}%</span>
                  </div>
                  <ProgressBar
                    value={resting ? 50 : ratio * 100}
                    tone={resting ? 'lavender' : done ? 'sage' : 'honey'}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
                  <div className="flex items-center gap-2">
                    {habit.kind === 'measurable' ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setHabitProgress(habit.id, val - (habit.target >= 25 ? 5 : 1), todayKey)
                          }
                          aria-label={`Decrease ${habit.name}`}
                          className="w-8 h-8 rounded-lg border border-midnight/16 text-midnight flex items-center justify-center hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] dark:hover:bg-[#2A2847] cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setHabitProgress(habit.id, val + (habit.target >= 25 ? 5 : 1), todayKey)
                          }
                          className="px-3.5 py-1.5 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                        >
                          +{habit.target >= 25 ? 5 : 1} {habit.unit}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleHabitComplete(habit.id, todayKey)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          done
                            ? 'border border-celestial-mint-deep/40 text-midnight hover:bg-cloud dark:border-[#A8C7B7]/45 dark:text-[#F0EDF6]'
                            : 'bg-midnight text-cloud-surface hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326]'
                        }`}
                      >
                        {done ? <RotateCcw className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                        {done ? 'Undo' : 'Mark complete'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleHabitRestDay(habit.id, todayKey)}
                      className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                        resting
                          ? 'bg-dream-lavender/20 border-dream-lavender text-midnight dark:bg-[#2A2847] dark:border-[#A99ACD]/50 dark:text-[#F0EDF6]'
                          : 'border-midnight/14 text-mist-muted hover:text-midnight dark:border-[#F0EDF6]/14 dark:text-[#9893B0]'
                      }`}
                    >
                      {resting ? 'Resting' : 'Rest day'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1" aria-label="Last 7 days history">
                    {last7Keys.map((dk) => {
                      const dDone = isHabitCompletedOn(habit, dk);
                      const dRest = isHabitRestOn(habit, dk);
                      return (
                        <button
                          key={dk}
                          type="button"
                          onClick={() => toggleHabitComplete(habit.id, dk)}
                          title={`${dk}: ${dRest ? 'Rest' : dDone ? 'Done' : 'Open'}`}
                          className={`w-3.5 h-3.5 rounded-[4px] transition-colors cursor-pointer ${
                            dDone
                              ? 'bg-celestial-mint-deep dark:bg-[#A8C7B7]'
                              : dRest
                              ? 'bg-dream-lavender/55 dark:bg-[#A99ACD]/55'
                              : 'border border-midnight/18 dark:border-[#F0EDF6]/20'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      {/* 7-Day / 28-Day Rhythm Matrix */}
      <section className="overflow-x-auto">
        <SectionTitle
          index="History"
          title={historyRange === '28' ? 'Twenty-eight-day rhythm' : 'Seven-day rhythm'}
          meta="Select any square to toggle completion or undo (XP reconciles automatically)"
          action={
            <SegmentedTabs
              options={[
                { value: '7', label: '7 days' },
                { value: '28', label: '28 days' },
              ]}
              value={historyRange}
              onChange={setHistoryRange}
              ariaLabel="Habit history window"
            />
          }
        />
        <table className={`w-full ${historyRange === '28' ? 'min-w-[780px]' : 'min-w-[540px]'} text-left border-collapse border-t border-midnight/12 dark:border-[#F0EDF6]/12`}>
          <thead>
            <tr className="border-b border-midnight/12 dark:border-[#F0EDF6]/12">
              <th className="py-3 pr-4 specimen-label text-mist-muted dark:text-[#9893B0] font-normal">
                Habit
              </th>
              {matrixKeys.map((dk) => (
                <th key={dk} className={`py-3 ${historyRange === '28' ? 'px-0.5' : 'px-2'} text-center specimen-label text-mist-muted dark:text-[#9893B0] font-normal tabular-nums`}>
                  {historyRange === '28'
                    ? dk.slice(-2)
                    : new Date(`${dk}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
            {state.habits
              .filter((h) => !h.archived)
              .map((h) => (
                <tr key={h.id}>
                  <td className="py-3 pr-4 font-serif-display text-lg text-midnight dark:text-[#F0EDF6] whitespace-nowrap">
                    {h.name}
                  </td>
                  {matrixKeys.map((dk) => {
                    const done = isHabitCompletedOn(h, dk);
                    const rest = isHabitRestOn(h, dk);
                    const scheduled = isHabitScheduledOn(h, dk);
                    return (
                      <td key={dk} className={`py-2.5 ${historyRange === '28' ? 'px-0.5' : 'px-2'} text-center`}>
                        <button
                          type="button"
                          onClick={() => toggleHabitComplete(h.id, dk)}
                          title={`${h.name} · ${dk}: ${!scheduled ? 'Unscheduled' : rest ? 'Rest day' : done ? 'Completed' : 'Open'}`}
                          aria-label={`${h.name} on ${dk}: ${!scheduled ? 'Unscheduled' : rest ? 'Rest day' : done ? 'Completed' : 'Open'}`}
                          className={`mx-auto ${historyRange === '28' ? 'w-5 h-5 rounded-[4px]' : 'w-6 h-6 rounded-md'} flex items-center justify-center font-mono text-[9.5px] transition-colors cursor-pointer ${
                            done
                              ? 'bg-celestial-mint-deep text-cloud-surface dark:bg-[#A8C7B7] dark:text-[#141326]'
                              : rest
                              ? 'bg-dream-lavender/25 text-midnight border border-dream-lavender/45 dark:bg-[#2A2847] dark:text-[#F0EDF6]'
                              : !scheduled
                              ? 'bg-midnight/5 text-mist-muted/30 dark:bg-[#F0EDF6]/5'
                              : 'border border-midnight/14 text-mist-muted/45 hover:border-dream-lavender-deep dark:border-[#F0EDF6]/16'
                          }`}
                        >
                          {done ? <Check className="w-2.5 h-2.5" /> : rest ? 'R' : '·'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit habit' : 'Plant a new habit'}
        description="Small, unhurried rituals create lasting blooms."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p className="text-xs font-medium text-misty-rose-deep border border-misty-rose/45 bg-misty-rose/12 px-3 py-2 rounded-lg">
              {formError}
            </p>
          )}
          <div>
            <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">Habit name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Evening stretch"
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] outline-none focus:border-dream-lavender-deep"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">Category</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as HabitCategory)}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] outline-none"
              >
                {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">Bloom</label>
              <select
                value={blossom}
                onChange={(e) => setBlossom(e.target.value as BlossomType)}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] outline-none capitalize"
              >
                {BLOSSOMS.map((b) => (
                  <option key={b} value={b} className="capitalize">{b}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">Type</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as 'binary' | 'measurable')}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] outline-none"
              >
                <option value="binary">Check-in</option>
                <option value="measurable">Measurable</option>
              </select>
            </div>
            <div>
              <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">Target</label>
              <input
                type="number"
                min={1}
                disabled={kind === 'binary'}
                value={kind === 'binary' ? '1' : target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 disabled:opacity-45 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">Unit</label>
              <input
                type="text"
                disabled={kind === 'binary'}
                value={kind === 'binary' ? 'session' : unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pages"
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 disabled:opacity-45 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">XP reward</label>
              <input
                type="number"
                min={5}
                max={100}
                value={xpReward}
                onChange={(e) => setXpReward(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] outline-none tabular-nums"
              />
            </div>
            <div className="flex items-center justify-center gap-3 rounded-lg border border-midnight/10 dark:border-[#F0EDF6]/12 py-1.5 bg-cloud dark:bg-[#17162A]">
              <FlowerIllustration type={blossom} progress={1} size={44} />
              <span className="quote-italic text-xs text-mist-muted dark:text-[#C3BFD4]">
                {DREAM_NAMES[blossom]}
              </span>
            </div>
          </div>

          <div>
            <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">
              Scheduled days {scheduledDays.length === 0 ? '(every day)' : `(${scheduledDays.length}/7)`}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_SHORT.map((label, idx) => {
                const selected = scheduledDays.includes(idx);
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() =>
                      setScheduledDays((prev) =>
                        prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]
                      )
                    }
                    className={`px-2.5 py-1 rounded-md font-mono text-[11px] border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-midnight text-cloud border-midnight dark:bg-[#9DBCD0] dark:text-[#141326] dark:border-[#9DBCD0]'
                        : 'border-midnight/15 text-mist-muted hover:text-midnight dark:border-[#F0EDF6]/18 dark:text-[#C3BFD4]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">Note</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional cue or quiet encouragement"
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-midnight/16 text-xs font-medium text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-xs font-medium bg-midnight text-cloud-surface hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              {editing ? 'Save changes' : 'Add habit'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteHabit(deleteTarget.id)}
        title="Remove habit?"
        message={`This will permanently remove "${deleteTarget?.name ?? ''}" and its history. Consider archiving instead to preserve its record.`}
        confirmLabel="Remove"
      />
        </div>
      )}
    </div>
  );
}
