import type { UniverseState } from '../types/universe';
import { getLocalDateKey } from './calculations';
import {
  collectActivityRewardCandidateDates,
  reconcileAchievements,
  reconcileAllActivityProfileXp,
} from './metrics';
import { claimEligibleActivityCoins, reconcileGardenProgression } from './gardenEngine';

export interface BlockedCoinReward {
  dateKey: string;
  activityName: string;
  reward: number;
  remainingCap: number;
}

export interface RewardSyncResult {
  state: UniverseState;
  changed: boolean;
  profileXpDelta: number;
  gardenXpDelta: number;
  coinsAwarded: number;
  coinClaimsCount: number;
  blockedByCap: BlockedCoinReward[];
  newlyUnlockedAchievements: string[];
  newlyDiscoveredGardenSpecies: string[];
  newlyMaturedGardenSpecies: string[];
  newlyUnlockedGardenAchievements: string[];
}

/**
 * Pure, idempotent reconciliation of every automatic reward stream:
 * 1. Activity Target Profile XP + Daily Champion XP for every elapsed candidate date (refunds corrections too)
 * 2. One-time Achievement unlocks (Perfect Day / Golden Day / badges; no duplicate XP)
 * 3. Activity Target Garden Coin claims (claim-once, 150/day all-or-nothing cap, no clawback)
 * 4. Garden progression (discovery / first-maturity / milestones / achievements)
 */
export function reconcileAllRewards(
  state: UniverseState,
  todayKey: string = getLocalDateKey(),
  nowMs: number = Date.now()
): RewardSyncResult {
  const nowIso = new Date(nowMs).toISOString();

  const xpRes = reconcileAllActivityProfileXp(state, todayKey);
  let current = xpRes.state;

  const achRes = reconcileAchievements(current, todayKey);
  current = achRes.state;

  const candidateDates = collectActivityRewardCandidateDates(current).filter((dk) => dk <= todayKey);
  if (!candidateDates.includes(todayKey)) candidateDates.push(todayKey);
  candidateDates.sort();

  let coinsAwarded = 0;
  let coinClaimsCount = 0;
  const blockedByCap: BlockedCoinReward[] = [];
  for (const dk of candidateDates) {
    if (dk > todayKey) continue;
    const coinRes = claimEligibleActivityCoins(current, dk, nowIso, todayKey);
    if (coinRes.claimedCount > 0) {
      current = { ...current, garden: coinRes.garden };
      coinsAwarded += coinRes.coinsAwarded;
      coinClaimsCount += coinRes.claimedCount;
    }
    for (const block of coinRes.blockedByCap) {
      blockedByCap.push({ dateKey: dk, ...block });
    }
  }

  const gardenRes = reconcileGardenProgression(current.garden, nowMs, nowIso);
  const gardenXpDelta = gardenRes.xpAdded;
  if (gardenRes.garden !== current.garden) {
    current = { ...current, garden: gardenRes.garden };
  }

  const changed = current !== state;

  return {
    state: current,
    changed,
    profileXpDelta: xpRes.xpDelta,
    gardenXpDelta,
    coinsAwarded,
    coinClaimsCount,
    blockedByCap,
    newlyUnlockedAchievements: achRes.newlyUnlocked.map((a) => a.id),
    newlyDiscoveredGardenSpecies: gardenRes.newlyDiscovered,
    newlyMaturedGardenSpecies: gardenRes.newlyMatured,
    newlyUnlockedGardenAchievements: gardenRes.newlyUnlockedAchievements,
  };
}
