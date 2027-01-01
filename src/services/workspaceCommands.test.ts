import assert from 'node:assert/strict';
import test from 'node:test';
import type { UniverseState } from '../types/universe';
import { createCleanUniverseState } from './cleanState';
import {
  WORKSPACE_COMMAND_TYPES,
  applyWorkspaceCommand,
  createCommandContext,
  findFutureDatedRewardClaim,
  type CommandOutcome,
  type WorkspaceCommand,
} from './workspaceCommands';

interface TestCommandResult {
  ok?: boolean;
  collected?: number;
  awarded?: boolean;
  refunded?: number;
  completed?: boolean;
  id?: string;
}

const TODAY = '2027-01-15';
const TOMORROW = '2027-01-16';
const NOW_MS = Date.parse('2027-01-15T12:00:00.000Z');

function clean(): UniverseState {
  return createCleanUniverseState(new Date(NOW_MS).toISOString());
}

function run(
  state: UniverseState,
  requestId: string,
  command: WorkspaceCommand,
  options?: { todayKey?: string; nowMs?: number }
): CommandOutcome<TestCommandResult> {
  return applyWorkspaceCommand(
    state,
    command,
    createCommandContext(requestId, {
      todayKey: options?.todayKey ?? TODAY,
      nowMs: options?.nowMs ?? NOW_MS,
    })
  ) as CommandOutcome<TestCommandResult>;
}

function habitInput(name = 'Morning stretch') {
  return {
    name,
    category: 'Wellness' as const,
    blossom: 'peony' as const,
    kind: 'binary' as const,
    target: 1,
    unit: 'times',
    xpReward: 20,
    paused: false,
    archived: false,
  };
}

test('workspace commands: clean workspace has no seeded data and unknown commands reject', () => {
  const state = clean();
  assert.equal(state.settings.name, '');
  assert.equal(state.habits.length, 0);
  assert.equal(state.tasks.length, 0);
  assert.equal(state.forest.xp, 0);
  assert.deepEqual(state.forest.rewardHistory, []);
  assert.equal(state.garden.coins, 75);
  assert.equal(state.garden.xp, 0);
  assert.equal(state.activityTargets.length, 5);

  // Every mapped command type is unique and non-empty.
  assert.equal(new Set(WORKSPACE_COMMAND_TYPES).size, WORKSPACE_COMMAND_TYPES.length);
  assert.ok(WORKSPACE_COMMAND_TYPES.includes('garden/claim-quest'));
  assert.ok(WORKSPACE_COMMAND_TYPES.includes('prayer/toggle'));

  const unknown = run(state, 'unknown', {
    type: 'nope/not-a-command',
    payload: {},
  } as unknown as WorkspaceCommand);
  assert.equal(unknown.rejected?.code, 'UNKNOWN_COMMAND');
  assert.equal(unknown.changed, false);
});

test('workspace commands: habit completion, achievement, and profile XP are idempotent', () => {
  const cleanState = clean();
  const created = run(cleanState, 'habit-create', {
    type: 'habit/save',
    payload: { habit: habitInput() },
  });
  assert.equal(created.rejected, undefined);
  assert.equal(created.changed, true);
  assert.equal(created.result.id, 'h-habit-create');
  assert.equal(created.state.habits.length, 1);

  const completed = run(created.state, 'habit-done', {
    type: 'habit/set-progress',
    payload: { habitId: 'h-habit-create', value: 1 },
  });
  assert.equal(completed.rejected, undefined);
  assert.equal(completed.changed, true);
  assert.equal(completed.result.awarded, true);
  assert.equal(completed.state.forest.xp, 70, 'habit 20 XP + First Sprout achievement 50 XP');
  assert.equal(
    completed.state.forest.rewardHistory.filter(
      (r) => r.sourceKey === `habit-h-habit-create-${TODAY}`
    ).length,
    1
  );
  assert.equal(
    completed.state.forest.rewardHistory.filter((r) => r.sourceKey === 'ach-ach-first-sprout')
      .length,
    1
  );

  // Re-applying progress (even via a different command) never pays twice.
  const again = run(completed.state, 'habit-done-again', {
    type: 'habit/toggle-complete',
    payload: { habitId: 'h-habit-create' },
  });
  assert.equal(again.rejected, undefined);
  // Toggle-complete on a completed binary habit unmarks it and reconciles the XP refund.
  assert.equal(again.result.completed, false);
  assert.equal(again.state.forest.xp, 50, 'habit XP refunded; achievement XP remains');
  assert.equal(
    again.state.forest.rewardHistory.some(
      (r) => r.sourceKey === `habit-h-habit-create-${TODAY}`
    ),
    false
  );

  const restored = run(again.state, 'habit-restore', {
    type: 'habit/toggle-complete',
    payload: { habitId: 'h-habit-create' },
  });
  assert.equal(restored.state.forest.xp, 70);
  assert.equal(
    restored.state.forest.rewardHistory.filter(
      (r) => r.sourceKey === `habit-h-habit-create-${TODAY}`
    ).length,
    1
  );
});

test('workspace commands: Namaj prayer rewards refund on unmark and reject future dates', () => {
  const cleanState = clean();
  const on = run(cleanState, 'prayer-on', {
    type: 'prayer/toggle',
    payload: { dateKey: TODAY, prayer: 'fajr' },
  });
  assert.equal(on.state.forest.xp, 10);
  assert.equal(on.state.namajLogs[TODAY].prayers.fajr, true);

  const off = run(on.state, 'prayer-off', {
    type: 'prayer/toggle',
    payload: { dateKey: TODAY, prayer: 'fajr' },
  });
  assert.equal(off.state.forest.xp, 0);
  assert.equal(
    off.state.forest.rewardHistory.some((r) => r.sourceKey === `namaj-${TODAY}-fajr`),
    false
  );

  const onAgain = run(off.state, 'prayer-on-2', {
    type: 'prayer/toggle',
    payload: { dateKey: TODAY, prayer: 'fajr' },
  });
  assert.equal(onAgain.state.forest.xp, 10);
  assert.equal(
    onAgain.state.forest.rewardHistory.filter((r) => r.sourceKey === `namaj-${TODAY}-fajr`)
      .length,
    1
  );

  const future = run(onAgain.state, 'prayer-future', {
    type: 'prayer/toggle',
    payload: { dateKey: TOMORROW, prayer: 'fajr' },
  });
  assert.equal(future.rejected?.status, 422);
  assert.equal(future.rejected?.code, 'FUTURE_DATE_REWARD');
  assert.equal(future.state, onAgain.state);
});

test('workspace commands: activity manual log awards Profile XP and Garden Coins once', () => {
  const cleanState = clean();
  const logged = run(cleanState, 'walk-log', {
    type: 'activity/add-manual-log',
    payload: { activityId: 'act-walking', dateKey: TODAY, durationMinutes: 60 },
  });
  assert.equal(logged.rejected, undefined);
  assert.equal(logged.state.garden.coins, 90, '75 starter + 15 walking target coins');
  assert.ok(
    logged.state.forest.rewardHistory.some(
      (r) => r.sourceKey === `act-xp-act-walking-${TODAY}`
    )
  );
  assert.ok(logged.state.forest.xp > 0);
  assert.equal(
    logged.state.garden.transactions.filter(
      (tx) => tx.kind === 'activity_reward' && tx.sourceKey === `coin-act-act-walking-${TODAY}`
    ).length,
    1
  );

  // Another accepted command reconciles rewards without duplicating the activity payout.
  const settings = run(logged.state, 'settings-after-walk', {
    type: 'settings/update',
    payload: { patch: { name: 'Mara' } },
  });
  assert.equal(settings.state.garden.coins, 90);
  assert.equal(settings.state.forest.xp, logged.state.forest.xp);
  assert.equal(
    settings.state.forest.rewardHistory.filter(
      (r) => r.sourceKey === `act-xp-act-walking-${TODAY}`
    ).length,
    1
  );

  // Deleting the log refunds Profile XP but never claws back or re-mints Coins.
  const manualLogId = logged.state.manualActivityLogs[0].id;
  const deleted = run(settings.state, 'walk-delete', {
    type: 'activity/delete-manual-log',
    payload: { id: manualLogId },
  });
  assert.equal(deleted.state.garden.coins, 90);
  assert.equal(deleted.state.forest.xp, 0);
  assert.equal(
    deleted.state.forest.rewardHistory.some(
      (r) => r.sourceKey === `act-xp-act-walking-${TODAY}`
    ),
    false
  );
  const restored = run(deleted.state, 'walk-log-2', {
    type: 'activity/add-manual-log',
    payload: { activityId: 'act-walking', dateKey: TODAY, durationMinutes: 60 },
  });
  assert.equal(restored.state.garden.coins, 90, 'coins cannot be claimed twice for the same date');
  assert.equal(restored.state.forest.xp, logged.state.forest.xp);
});

test('workspace commands: Garden purchase, plant, quest, protected landmarks, and refunds are atomic', () => {
  let state = clean();

  const buy = run(state, 'buy-daisy', {
    type: 'garden/purchase',
    payload: { itemId: 'seed-daisy', quantity: 1 },
  });
  state = buy.state;
  assert.equal(buy.result.ok, true);
  assert.equal(state.garden.coins, 55);
  assert.equal(state.garden.inventory['seed-daisy'], 1);
  assert.equal(state.garden.xp, 0);
  assert.equal(state.forest.xp, 0);
  assert.equal(state.garden.transactions[0].id, 'gtx-buy-buy-daisy');
  assert.equal(state.garden.transactions[0].amount, -20);

  const tooMany = run(state, 'buy-too-many', {
    type: 'garden/purchase',
    payload: { itemId: 'seed-daisy', quantity: 10 },
  });
  assert.equal(tooMany.changed, false);
  assert.equal(tooMany.result.ok, false);
  assert.equal(tooMany.state.garden.coins, 55);

  const plant = run(state, 'plant-daisy', {
    type: 'garden/plant',
    payload: { itemId: 'seed-daisy', originX: 16, originY: 16 },
  });
  state = plant.state;
  assert.equal(plant.result.ok, true);
  assert.equal(state.garden.inventory['seed-daisy'], undefined);
  assert.ok(state.garden.plantedCrops.some((c) => c.id === 'crop-plant-daisy'));

  const quest = run(state, 'claim-place', {
    type: 'garden/claim-quest',
    payload: { questId: 'dq-place' },
  });
  state = quest.state;
  assert.equal(quest.result.ok, true);
  assert.equal(state.garden.coins, 70);
  assert.equal(state.garden.xp, 15);
  assert.ok(state.garden.claimedQuestKeys[`dq-place::${TODAY}`]);
  assert.equal(
    state.garden.transactions.filter(
      (tx) => tx.kind === 'quest_reward' && tx.sourceKey === `dq-place::${TODAY}`
    ).length,
    1
  );

  const claimAgain = run(state, 'claim-place-again', {
    type: 'garden/claim-quest',
    payload: { questId: 'dq-place' },
  });
  assert.equal(claimAgain.changed, false);
  assert.equal(claimAgain.result.ok, false);
  assert.equal(claimAgain.state.garden.coins, 70);
  assert.equal(claimAgain.state.garden.xp, 15);

  const protectedPickup = run(state, 'pickup-cottage', {
    type: 'garden/pickup',
    payload: { objectId: 'starter-cottage' },
  });
  assert.equal(protectedPickup.changed, false);
  assert.equal(protectedPickup.result.ok, false);
  assert.ok(
    protectedPickup.state.garden.placedObjects.some(
      (o) => o.id === 'starter-cottage' && o.protected
    )
  );

  const buyTulip = run(state, 'buy-tulip', {
    type: 'garden/purchase',
    payload: { itemId: 'seed-tulip', quantity: 1 },
  });
  state = buyTulip.state;
  assert.equal(state.garden.coins, 35);
  const refund = run(state, 'refund-tulip', {
    type: 'garden/refund',
    payload: { itemId: 'seed-tulip', quantity: 1 },
  });
  state = refund.state;
  assert.equal(refund.result.ok, true);
  assert.equal(state.garden.coins, 56);
  assert.equal(state.garden.inventory['seed-tulip'], undefined);
  assert.equal(state.garden.transactions[0].kind, 'refund');
  assert.equal(state.garden.transactions[0].amount, 21);

  const refundAgain = run(state, 'refund-tulip-again', {
    type: 'garden/refund',
    payload: { itemId: 'seed-tulip', quantity: 1 },
  });
  assert.equal(refundAgain.changed, false);
  assert.equal(refundAgain.result.ok, false);
  assert.equal(refundAgain.state.garden.coins, 56);
});

test('workspace commands: garden/collect-all collects every mature crop once and leaves growing crops alone', () => {
  const base = clean();
  const state: UniverseState = {
    ...base,
    garden: {
      ...base.garden,
      plantedCrops: [
        { id: 'crop-ready', itemId: 'seed-daisy', originX: 17, originY: 17, width: 1, height: 1, growthDurationHours: 1, plantedAtIso: '2027-01-15T09:00:00.000Z' },
        { id: 'crop-growing', itemId: 'seed-tulip', originX: 18, originY: 17, width: 1, height: 1, growthDurationHours: 8, plantedAtIso: '2027-01-15T11:00:00.000Z' },
        { id: 'crop-done', itemId: 'seed-rose', originX: 19, originY: 17, width: 1, height: 1, growthDurationHours: 1, plantedAtIso: '2027-01-14T09:00:00.000Z', collectedAtIso: '2027-01-15T10:00:00.000Z' },
      ],
    },
  };

  const collected = run(state, 'collect-all-1', { type: 'garden/collect-all', payload: {} });
  assert.equal(collected.result.ok, true);
  assert.equal(collected.result.collected, 1);
  assert.equal(collected.changed, true);
  const byId = new Map(collected.state.garden.plantedCrops.map((c) => [c.id, c]));
  assert.equal(byId.get('crop-ready')?.collectedAtIso, '2027-01-15T12:00:00.000Z');
  assert.equal(byId.get('crop-growing')?.collectedAtIso, undefined);
  assert.equal(byId.get('crop-done')?.collectedAtIso, '2027-01-15T10:00:00.000Z');

  const again = run(collected.state, 'collect-all-2', { type: 'garden/collect-all', payload: {} });
  assert.equal(again.changed, false);
  assert.equal(again.result.ok, false);
  assert.equal(again.result.collected, 0);
});

test('workspace commands: reset-clean produces a genuinely empty starter workspace', () => {
  let state = clean();
  state = run(state, 'set-name', {
    type: 'settings/update',
    payload: { patch: { name: 'Keeper' } },
  }).state;
  state = run(state, 'add-task', {
    type: 'task/save',
    payload: {
      task: {
        title: 'Temporary task',
        date: TODAY,
        durationMinutes: 20,
        category: 'Study',
        priority: 'medium',
        completed: false,
        recurring: 'none',
      },
    },
  }).state;
  const toggle = run(state, 'done-task', {
    type: 'task/toggle-complete',
    payload: { taskId: 't-add-task' },
  });
  state = toggle.state;
  assert.equal(state.forest.xp, 15);

  const reset = run(state, 'reset-clean', {
    type: 'workspace/reset-clean',
    payload: {},
  });
  assert.equal(reset.changed, true);
  assert.equal(reset.state.settings.name, '');
  assert.equal(reset.state.tasks.length, 0);
  assert.equal(reset.state.forest.xp, 0);
  assert.deepEqual(reset.state.forest.rewardHistory, []);
  assert.equal(reset.state.forest.achievements.filter((a) => a.unlocked).length, 0);
  assert.equal(reset.state.forest.claimedXpKeys?.['ach-ach-first-sprout'], undefined);
  assert.equal(reset.state.garden.coins, 75);
  assert.equal(reset.state.garden.xp, 0);
  assert.equal(reset.state.garden.transactions.length, 0);
  assert.equal(reset.state.activityTargets.length, 5);
});

test('workspace commands: future-dated reward claims are detected in snapshots', () => {
  const state = clean();
  assert.equal(findFutureDatedRewardClaim(state, TODAY), null);

  const withFutureReward: UniverseState = {
    ...state,
    forest: {
      ...state.forest,
      rewardHistory: [
        {
          id: 'rew-future',
          date: TOMORROW,
          sourceKey: 'namaj-future-fajr',
          label: 'Future',
          xp: 10,
        },
      ],
    },
  };
  assert.equal(findFutureDatedRewardClaim(withFutureReward, TODAY), TOMORROW);

  const withFutureLog: UniverseState = {
    ...state,
    manualActivityLogs: [
      {
        id: 'ml-future',
        activityId: 'act-walking',
        date: TOMORROW,
        durationMinutes: 60,
        createdAt: new Date(NOW_MS).toISOString(),
      },
    ],
  };
  assert.equal(findFutureDatedRewardClaim(withFutureLog, TODAY), TOMORROW);

  const withFutureGardenTx: UniverseState = {
    ...state,
    garden: {
      ...state.garden,
      transactions: [
        {
          id: 'gtx-future',
          dateKey: TOMORROW,
          createdAt: new Date(NOW_MS).toISOString(),
          kind: 'quest_reward',
          labelSnapshot: 'Future quest',
          amount: 15,
        },
      ],
    },
  };
  assert.equal(findFutureDatedRewardClaim(withFutureGardenTx, TODAY), TOMORROW);
});
