import { getLocalDateKey } from '../../../src/services/calculations.js';
import { createCleanUniverseState } from '../../../src/services/cleanState.js';
import { reconcileAllRewards } from '../../../src/services/rewardSync.js';
import { migrateAndSanitizeState } from '../../../src/services/schema.js';
import {
  WORKSPACE_COMMAND_TYPES,
  applyWorkspaceCommand,
  buildRewardSyncToasts,
  createCommandContext,
  findFutureDatedRewardClaim,
  type CommandToast,
  type WorkspaceCommand,
  type WorkspaceCommandType,
} from '../../../src/services/workspaceCommands.js';
import type { UniverseState } from '../../../src/types/universe.js';
import { WORKSPACE_RECEIPT_LIMIT, WorkspaceModel, type WorkspaceReceiptDocument } from '../models/Workspace.js';

export interface WorkspaceSnapshot {
  revision: number;
  state: UniverseState;
  todayKey: string;
  updatedAt: string;
}

export interface WorkspaceReceiptView {
  requestId: string;
  commandType: string;
  revision: number;
  result: unknown;
  toasts: CommandToast[];
  createdAt: string;
}

export type WorkspaceMutationResult =
  | {
      kind: 'ok';
      replayed: boolean;
      changed: boolean;
      snapshot: WorkspaceSnapshot;
      result: unknown;
      toasts: CommandToast[];
    }
  | { kind: 'conflict'; snapshot: WorkspaceSnapshot }
  | { kind: 'rejected'; status: number; code: string; message: string };

interface LeanWorkspace {
  _id: unknown;
  ownerId: string;
  revision: number;
  state: Record<string, unknown>;
  receipts: WorkspaceReceiptDocument[];
  createdAt: Date;
  updatedAt: Date;
}

function toSnapshot(doc: LeanWorkspace, todayKey: string): WorkspaceSnapshot {
  return {
    revision: doc.revision,
    state: doc.state as unknown as UniverseState,
    todayKey,
    updatedAt: (doc.updatedAt instanceof Date
      ? doc.updatedAt.toISOString()
      : new Date(doc.updatedAt).toISOString()),
  };
}

function findReceipt(doc: LeanWorkspace, requestId: string): WorkspaceReceiptView | null {
  const receipt = (doc.receipts ?? []).find((item) => item.requestId === requestId);
  if (!receipt) return null;
  return {
    requestId: receipt.requestId,
    commandType: receipt.commandType,
    revision: receipt.revision,
    result: receipt.result,
    toasts: Array.isArray(receipt.toasts) ? (receipt.toasts as CommandToast[]) : [],
    createdAt: receipt.createdAt instanceof Date
      ? receipt.createdAt.toISOString()
      : new Date(receipt.createdAt).toISOString(),
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
  );
}

async function readWorkspace(ownerId: string): Promise<LeanWorkspace | null> {
  return (await WorkspaceModel.findOne({ ownerId }).lean()) as unknown as LeanWorkspace | null;
}

/**
 * Loads the owner's workspace, creating a genuinely clean workspace
 * (no seeded history/XP/achievements) if this owner has none yet.
 * Scoped strictly by ownerId and race-safe on the unique ownerId index.
 */
export async function ensureWorkspace(
  ownerId: string,
  nowMs: number = Date.now()
): Promise<LeanWorkspace> {
  const existing = await readWorkspace(ownerId);
  if (existing) return existing;

  const nowDate = new Date(nowMs);
  const clean = createCleanUniverseState(nowDate.toISOString());
  try {
    const inserted = (await WorkspaceModel.findOneAndUpdate(
      { ownerId },
      {
        $setOnInsert: {
          ownerId,
          revision: 1,
          state: clean as unknown as Record<string, unknown>,
          receipts: [],
          createdAt: nowDate,
          updatedAt: nowDate,
        },
      },
      { upsert: true, new: true, lean: true }
    )) as unknown as LeanWorkspace | null;
    if (inserted) return inserted;
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }

  const raced = await readWorkspace(ownerId);
  if (!raced) {
    throw new Error('Unable to initialize workspace.');
  }
  return raced;
}

export async function getWorkspaceSnapshot(
  ownerId: string,
  nowMs: number = Date.now()
): Promise<WorkspaceSnapshot> {
  const doc = await ensureWorkspace(ownerId, nowMs);
  return toSnapshot(doc, getLocalDateKey(new Date(nowMs)));
}

export interface WorkspaceRevision {
  revision: number;
  updatedAt: string;
}

/**
 * Lightweight revision probe for fast cross-device polling. Returns only the
 * revision counter (and updatedAt) without loading the full workspace state,
 * so clients can poll every few seconds and fetch the full snapshot only
 * when another device has actually saved something newer.
 */
export async function getWorkspaceRevision(
  ownerId: string,
  nowMs: number = Date.now()
): Promise<WorkspaceRevision> {
  const existing = (await WorkspaceModel.findOne({ ownerId })
    .select('revision updatedAt')
    .lean()) as unknown as { revision: number; updatedAt: Date | string } | null;
  if (existing) {
    return {
      revision: existing.revision,
      updatedAt:
        existing.updatedAt instanceof Date
          ? existing.updatedAt.toISOString()
          : new Date(existing.updatedAt).toISOString(),
    };
  }
  const created = await ensureWorkspace(ownerId, nowMs);
  return {
    revision: created.revision,
    updatedAt:
      created.updatedAt instanceof Date
        ? created.updatedAt.toISOString()
        : new Date(created.updatedAt).toISOString(),
  };
}

function assertCommandShape(command: { type: string; payload?: unknown }): WorkspaceCommand | null {
  if (!(WORKSPACE_COMMAND_TYPES as readonly string[]).includes(command.type)) return null;
  const payload = command.payload === undefined ? {} : command.payload;
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return null;
  return { type: command.type as WorkspaceCommandType, payload } as WorkspaceCommand;
}

export interface CommandRequestInput {
  requestId: string;
  expectedRevision: number;
  command: { type: string; payload?: unknown };
}

export async function applyWorkspaceCommandRequest(
  ownerId: string,
  input: CommandRequestInput,
  nowMs: number = Date.now()
): Promise<WorkspaceMutationResult> {
  const requestId = input.requestId.trim();
  if (!requestId || requestId.length > 128) {
    return { kind: 'rejected', status: 400, code: 'INVALID_REQUEST_ID', message: 'A valid requestId is required.' };
  }
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { kind: 'rejected', status: 400, code: 'INVALID_REVISION', message: 'A valid expectedRevision is required.' };
  }
  const command = assertCommandShape(input.command);
  if (!command) {
    return { kind: 'rejected', status: 400, code: 'UNKNOWN_COMMAND', message: 'Unknown or malformed workspace command.' };
  }

  const todayKey = getLocalDateKey(new Date(nowMs));
  await ensureWorkspace(ownerId, nowMs);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const doc = await readWorkspace(ownerId);
    if (!doc) throw new Error('Workspace not found after initialization.');

    const replay = findReceipt(doc, requestId);
    if (replay) {
      return {
        kind: 'ok',
        replayed: true,
        changed: false,
        snapshot: toSnapshot(doc, todayKey),
        result: replay.result,
        toasts: replay.toasts,
      };
    }

    if (doc.revision !== input.expectedRevision) {
      return { kind: 'conflict', snapshot: toSnapshot(doc, todayKey) };
    }

    const ctx = createCommandContext(requestId, { todayKey, nowMs });
    const outcome = applyWorkspaceCommand(doc.state as unknown as UniverseState, command, ctx);
    if (outcome.rejected) {
      return {
        kind: 'rejected',
        status: outcome.rejected.status,
        code: outcome.rejected.code,
        message: outcome.rejected.message,
      };
    }

    const nextRevision = outcome.changed ? doc.revision + 1 : doc.revision;
    const nowDate = new Date(nowMs);
    const receipt: WorkspaceReceiptDocument = {
      requestId,
      commandType: command.type,
      revision: nextRevision,
      result: outcome.result ?? null,
      toasts: outcome.toasts,
      createdAt: nowDate,
    };

    const update: Record<string, unknown> = {
      $push: { receipts: { $each: [receipt], $slice: -WORKSPACE_RECEIPT_LIMIT } },
    };
    if (outcome.changed) {
      update.$set = {
        state: outcome.state as unknown as Record<string, unknown>,
        revision: nextRevision,
        updatedAt: nowDate,
      };
    }

    const updated = (await WorkspaceModel.findOneAndUpdate(
      {
        ownerId,
        revision: doc.revision,
        'receipts.requestId': { $ne: requestId },
      },
      update,
      { new: true, lean: true }
    )) as unknown as LeanWorkspace | null;

    if (updated) {
      return {
        kind: 'ok',
        replayed: false,
        changed: outcome.changed,
        snapshot: toSnapshot(updated, todayKey),
        result: outcome.result ?? null,
        toasts: outcome.toasts,
      };
    }
    // CAS failed: another request changed the workspace or recorded the same requestId.
    // Loop re-reads the document so concurrent duplicates replay and true races conflict.
  }

  const latest = await readWorkspace(ownerId);
  if (!latest) throw new Error('Workspace not found after update race.');
  const replay = findReceipt(latest, requestId);
  if (replay) {
    return {
      kind: 'ok',
      replayed: true,
      changed: false,
      snapshot: toSnapshot(latest, todayKey),
      result: replay.result,
      toasts: replay.toasts,
    };
  }
  return { kind: 'conflict', snapshot: toSnapshot(latest, todayKey) };
}

export interface ReconcileRequestInput {
  requestId: string;
  expectedRevision: number;
  announceBlockedCap?: boolean;
}

export async function reconcileWorkspaceRequest(
  ownerId: string,
  input: ReconcileRequestInput,
  nowMs: number = Date.now()
): Promise<WorkspaceMutationResult> {
  const requestId = input.requestId.trim();
  if (!requestId || requestId.length > 128) {
    return { kind: 'rejected', status: 400, code: 'INVALID_REQUEST_ID', message: 'A valid requestId is required.' };
  }
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { kind: 'rejected', status: 400, code: 'INVALID_REVISION', message: 'A valid expectedRevision is required.' };
  }

  const todayKey = getLocalDateKey(new Date(nowMs));
  await ensureWorkspace(ownerId, nowMs);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const doc = await readWorkspace(ownerId);
    if (!doc) throw new Error('Workspace not found after initialization.');

    const replay = findReceipt(doc, requestId);
    if (replay) {
      return {
        kind: 'ok',
        replayed: true,
        changed: false,
        snapshot: toSnapshot(doc, todayKey),
        result: replay.result,
        toasts: replay.toasts,
      };
    }

    if (doc.revision !== input.expectedRevision) {
      return { kind: 'conflict', snapshot: toSnapshot(doc, todayKey) };
    }

    const sync = reconcileAllRewards(doc.state as unknown as UniverseState, todayKey, nowMs);
    const { toasts } = buildRewardSyncToasts(sync, sync.state, {
      announceBlockedCap: Boolean(input.announceBlockedCap),
    });
    const result = {
      changed: sync.changed,
      profileXpDelta: sync.profileXpDelta,
      gardenXpDelta: sync.gardenXpDelta,
      coinsAwarded: sync.coinsAwarded,
      coinClaimsCount: sync.coinClaimsCount,
      blockedByCap: sync.blockedByCap,
      newlyUnlockedAchievements: sync.newlyUnlockedAchievements,
      newlyDiscoveredGardenSpecies: sync.newlyDiscoveredGardenSpecies,
      newlyMaturedGardenSpecies: sync.newlyMaturedGardenSpecies,
      newlyUnlockedGardenAchievements: sync.newlyUnlockedGardenAchievements,
    };

    const nextRevision = sync.changed ? doc.revision + 1 : doc.revision;
    const nowDate = new Date(nowMs);
    const receipt: WorkspaceReceiptDocument = {
      requestId,
      commandType: 'workspace/reconcile',
      revision: nextRevision,
      result,
      toasts,
      createdAt: nowDate,
    };
    const update: Record<string, unknown> = {
      $push: { receipts: { $each: [receipt], $slice: -WORKSPACE_RECEIPT_LIMIT } },
    };
    if (sync.changed) {
      update.$set = {
        state: sync.state as unknown as Record<string, unknown>,
        revision: nextRevision,
        updatedAt: nowDate,
      };
    }

    const updated = (await WorkspaceModel.findOneAndUpdate(
      {
        ownerId,
        revision: doc.revision,
        'receipts.requestId': { $ne: requestId },
      },
      update,
      { new: true, lean: true }
    )) as unknown as LeanWorkspace | null;

    if (updated) {
      return {
        kind: 'ok',
        replayed: false,
        changed: sync.changed,
        snapshot: toSnapshot(updated, todayKey),
        result,
        toasts,
      };
    }
  }

  const latest = await readWorkspace(ownerId);
  if (!latest) throw new Error('Workspace not found after reconcile race.');
  return { kind: 'conflict', snapshot: toSnapshot(latest, todayKey) };
}

export interface ImportRequestInput {
  requestId: string;
  expectedRevision: number;
  jsonText: string;
}

export async function importWorkspaceRequest(
  ownerId: string,
  input: ImportRequestInput,
  nowMs: number = Date.now()
): Promise<WorkspaceMutationResult> {
  const requestId = input.requestId.trim();
  if (!requestId || requestId.length > 128) {
    return { kind: 'rejected', status: 400, code: 'INVALID_REQUEST_ID', message: 'A valid requestId is required.' };
  }
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { kind: 'rejected', status: 400, code: 'INVALID_REVISION', message: 'A valid expectedRevision is required.' };
  }
  if (typeof input.jsonText !== 'string' || !input.jsonText.trim()) {
    return { kind: 'rejected', status: 400, code: 'INVALID_IMPORT', message: 'Backup JSON text is required.' };
  }

  const todayKey = getLocalDateKey(new Date(nowMs));
  await ensureWorkspace(ownerId, nowMs);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const doc = await readWorkspace(ownerId);
    if (!doc) throw new Error('Workspace not found after initialization.');

    const replay = findReceipt(doc, requestId);
    if (replay) {
      return {
        kind: 'ok',
        replayed: true,
        changed: false,
        snapshot: toSnapshot(doc, todayKey),
        result: replay.result,
        toasts: replay.toasts,
      };
    }

    if (doc.revision !== input.expectedRevision) {
      return { kind: 'conflict', snapshot: toSnapshot(doc, todayKey) };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(input.jsonText);
    } catch (error) {
      return {
        kind: 'rejected',
        status: 400,
        code: 'INVALID_IMPORT',
        message: `Invalid JSON syntax: ${error instanceof Error ? error.message : 'Unable to parse file.'}`,
      };
    }

    const validation = migrateAndSanitizeState(parsed, undefined, {
      migrationDate: todayKey,
      nowIso: new Date(nowMs).toISOString(),
    });
    if (!validation.ok || !validation.state) {
      return {
        kind: 'rejected',
        status: 422,
        code: 'IMPORT_VALIDATION_FAILED',
        message: validation.errors[0] ?? 'Backup validation failed.',
      };
    }

    const futureClaimDate = findFutureDatedRewardClaim(validation.state, todayKey);
    if (futureClaimDate) {
      return {
        kind: 'rejected',
        status: 422,
        code: 'FUTURE_DATE_REWARD',
        message: `Backup contains future-dated reward data (${futureClaimDate} is after server date ${todayKey}).`,
      };
    }

    const sync = reconcileAllRewards(validation.state, todayKey, nowMs);
    const { toasts } = buildRewardSyncToasts(sync, sync.state);
    const result = {
      ok: true,
      errors: validation.errors,
      warnings: validation.warnings,
      stats: validation.stats,
      rewardSync: {
        changed: sync.changed,
        profileXpDelta: sync.profileXpDelta,
        gardenXpDelta: sync.gardenXpDelta,
        coinsAwarded: sync.coinsAwarded,
      },
    };

    const nextRevision = doc.revision + 1;
    const nowDate = new Date(nowMs);
    const receipt: WorkspaceReceiptDocument = {
      requestId,
      commandType: 'workspace/import',
      revision: nextRevision,
      result,
      toasts,
      createdAt: nowDate,
    };
    const updated = (await WorkspaceModel.findOneAndUpdate(
      {
        ownerId,
        revision: doc.revision,
        'receipts.requestId': { $ne: requestId },
      },
      {
        $set: {
          state: sync.state as unknown as Record<string, unknown>,
          revision: nextRevision,
          updatedAt: nowDate,
        },
        $push: { receipts: { $each: [receipt], $slice: -WORKSPACE_RECEIPT_LIMIT } },
      },
      { new: true, lean: true }
    )) as unknown as LeanWorkspace | null;

    if (updated) {
      return {
        kind: 'ok',
        replayed: false,
        changed: true,
        snapshot: toSnapshot(updated, todayKey),
        result,
        toasts,
      };
    }
  }

  const latest = await readWorkspace(ownerId);
  if (!latest) throw new Error('Workspace not found after import race.');
  return { kind: 'conflict', snapshot: toSnapshot(latest, todayKey) };
}

export interface SnapshotPutInput {
  expectedRevision: number;
  state: unknown;
}

export async function putWorkspaceSnapshot(
  ownerId: string,
  input: SnapshotPutInput,
  nowMs: number = Date.now()
): Promise<WorkspaceMutationResult> {
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { kind: 'rejected', status: 400, code: 'INVALID_REVISION', message: 'A valid expectedRevision is required.' };
  }
  if (typeof input.state !== 'object' || input.state === null || Array.isArray(input.state)) {
    return { kind: 'rejected', status: 400, code: 'INVALID_STATE', message: 'A workspace state object is required.' };
  }

  const todayKey = getLocalDateKey(new Date(nowMs));
  await ensureWorkspace(ownerId, nowMs);

  const validation = migrateAndSanitizeState(input.state, undefined, {
    migrationDate: todayKey,
    nowIso: new Date(nowMs).toISOString(),
  });
  if (!validation.ok || !validation.state) {
    return {
      kind: 'rejected',
      status: 422,
      code: 'INVALID_STATE',
      message: validation.errors[0] ?? 'Workspace state validation failed.',
    };
  }
  const futureClaimDate = findFutureDatedRewardClaim(validation.state, todayKey);
  if (futureClaimDate) {
    return {
      kind: 'rejected',
      status: 422,
      code: 'FUTURE_DATE_REWARD',
      message: `Workspace contains future-dated reward data (${futureClaimDate} is after server date ${todayKey}).`,
    };
  }

  const sync = reconcileAllRewards(validation.state, todayKey, nowMs);
  const { toasts } = buildRewardSyncToasts(sync, sync.state);
  const nowDate = new Date(nowMs);
  const nextRevision = input.expectedRevision + 1;

  const updated = (await WorkspaceModel.findOneAndUpdate(
    { ownerId, revision: input.expectedRevision },
    {
      $set: {
        state: sync.state as unknown as Record<string, unknown>,
        revision: nextRevision,
        updatedAt: nowDate,
      },
    },
    { new: true, lean: true }
  )) as unknown as LeanWorkspace | null;

  if (!updated) {
    const latest = await ensureWorkspace(ownerId, nowMs);
    return { kind: 'conflict', snapshot: toSnapshot(latest, todayKey) };
  }

  return {
    kind: 'ok',
    replayed: false,
    changed: true,
    snapshot: toSnapshot(updated, todayKey),
    result: { ok: true },
    toasts,
  };
}
