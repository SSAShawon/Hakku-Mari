import type {
  ActiveTimerState,
  FocusSession,
  PersistenceStatus,
  UniverseState,
} from '../types/universe';
import { migrateAndSanitizeState } from './schema';

export const WORKSPACE_STORAGE_KEY = 'hakku_mari_universe_v1';
export const PRE_V4_BACKUP_KEY = 'hakku_mari_backup_pre_v4';
export const PRE_V4_BACKUP_FORMAT_VERSION = 1 as const;
export const WORKSPACE_MARKER = 'DAY_OF_HAKKU_MARI' as const;

export interface PreV4BackupEnvelope {
  backupFormatVersion: typeof PRE_V4_BACKUP_FORMAT_VERSION;
  workspaceMarker: typeof WORKSPACE_MARKER;
  sourceSchemaVersion: 1 | 2 | 3;
  createdAt: string;
  /** Exact, unmodified raw JSON string read from WORKSPACE_STORAGE_KEY */
  rawPayload: string;
}

export function isValidPreV4Backup(value: unknown): value is PreV4BackupEnvelope {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (v.backupFormatVersion !== PRE_V4_BACKUP_FORMAT_VERSION) return false;
  if (v.workspaceMarker !== WORKSPACE_MARKER) return false;
  if (v.sourceSchemaVersion !== 1 && v.sourceSchemaVersion !== 2 && v.sourceSchemaVersion !== 3) return false;
  if (typeof v.createdAt !== 'string' || !Number.isFinite(Date.parse(v.createdAt))) return false;
  if (typeof v.rawPayload !== 'string' || !v.rawPayload.trim()) return false;
  try {
    const parsed = JSON.parse(v.rawPayload) as unknown;
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

export function readPreV4BackupRaw(): PreV4BackupEnvelope | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PRE_V4_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isValidPreV4Backup(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export interface BackupEnsureResult {
  ok: boolean;
  error?: string;
  created?: boolean;
}

/**
 * Creates a byte-for-byte verified pre-v4 backup before migrating v1/v2/v3 data to v4.
 * - Never overwrites a valid existing backup.
 * - Aborts cleanly if existing backup is foreign/corrupt or read-back verification fails.
 */
export function ensurePreV4Backup(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  originalRaw: string,
  sourceSchemaVersion: 1 | 2 | 3,
  nowIso: string = new Date().toISOString()
): BackupEnsureResult {
  const existingRaw = storage.getItem(PRE_V4_BACKUP_KEY);
  if (existingRaw !== null) {
    try {
      const existingParsed = JSON.parse(existingRaw) as unknown;
      if (isValidPreV4Backup(existingParsed)) {
        return { ok: true, created: false };
      }
      return {
        ok: false,
        error: 'Existing pre-v4 backup is invalid or belongs to another workspace. Migration aborted to protect your data.',
      };
    } catch {
      return {
        ok: false,
        error: 'Existing pre-v4 backup could not be parsed. Migration aborted to protect your data.',
      };
    }
  }

  const envelope: PreV4BackupEnvelope = {
    backupFormatVersion: PRE_V4_BACKUP_FORMAT_VERSION,
    workspaceMarker: WORKSPACE_MARKER,
    sourceSchemaVersion,
    createdAt: nowIso,
    rawPayload: originalRaw,
  };

  try {
    storage.setItem(PRE_V4_BACKUP_KEY, JSON.stringify(envelope));
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Could not create pre-v4 backup: ${err.message}. Migration aborted; original data untouched.`
          : 'Could not create pre-v4 backup (storage quota exceeded). Migration aborted; original data untouched.',
    };
  }

  // Strict read-back verification: rawPayload must match originalRaw byte-for-byte
  try {
    const readBackStr = storage.getItem(PRE_V4_BACKUP_KEY);
    if (!readBackStr) {
      return { ok: false, error: 'Pre-v4 backup read-back verification failed (empty). Migration aborted.' };
    }
    const readBack = JSON.parse(readBackStr) as unknown;
    if (!isValidPreV4Backup(readBack) || readBack.rawPayload !== originalRaw) {
      return {
        ok: false,
        error: 'Pre-v4 backup read-back verification mismatch. Migration aborted; original data untouched.',
      };
    }
    return { ok: true, created: true };
  } catch {
    return { ok: false, error: 'Pre-v4 backup read-back verification threw an error. Migration aborted.' };
  }
}

export interface RepositorySaveResult {
  ok: boolean;
  savedAt?: string;
  error?: string;
}

/**
 * Abstract WorkspaceRepository contract.
 * Keeps every page decoupled from storage technology so a future CloudRepository
 * (accounts, private user-owned records, sync) can drop in without rewriting UI.
 */
export interface WorkspaceRepository {
  readonly kind: 'local' | 'cloud';
  load(fallback: () => UniverseState): UniverseState;
  save(state: UniverseState): Promise<RepositorySaveResult>;
  clear(): Promise<void>;
  saveActiveTimer(timer: ActiveTimerState | null, state: UniverseState): Promise<RepositorySaveResult>;
  appendFocusSession(session: FocusSession, state: UniverseState): Promise<{ state: UniverseState; added: boolean }>;
  subscribeStatus?(listener: (status: PersistenceStatus, detail?: string) => void): () => void;
}

/**
 * Future CloudRepository contract (interface only — no backend connected in this phase).
 * Defines authentication, ownership scoping, sync checkpoints, and cloud backups.
 */
export interface CloudRepository extends WorkspaceRepository {
  readonly kind: 'cloud';
  getAuthenticatedUserId(): string | null;
  pullRemoteSnapshot(userId: string): Promise<{ state: UniverseState; revision: string } | null>;
  pushRemoteSnapshot(
    userId: string,
    state: UniverseState,
    baseRevision?: string
  ): Promise<{ revision: string; conflict: boolean }>;
  listCloudBackups(userId: string): Promise<{ id: string; createdAt: string; sizeBytes: number }[]>;
}

/**
 * LocalRepository: browser persistence backed by localStorage with a reliable
 * sequential write queue and honest persistence status reporting.
 */
export async function runWithCrossTabLock<T>(
  lockName: string,
  task: (hasWebLock: boolean) => Promise<T> | T
): Promise<T> {
  const nav = typeof navigator !== 'undefined'
    ? (navigator as Navigator & {
        locks?: { request: <R>(name: string, cb: () => Promise<R> | R) => Promise<R> };
      })
    : undefined;
  if (nav?.locks && typeof nav.locks.request === 'function') {
    return nav.locks.request(lockName, () => task(true));
  }
  // Safe fallback for environments without Web Locks API (single-tab serialized only;
  // cannot guarantee strict multi-tab mutual exclusion on simultaneous writes).
  return task(false);
}

export class LocalRepository implements WorkspaceRepository {
  readonly kind = 'local' as const;
  private readonly storageKey: string;
  private writeChain: Promise<RepositorySaveResult> = Promise.resolve({ ok: true });
  private listeners = new Set<(status: PersistenceStatus, detail?: string) => void>();
  private migrationAborted = false;
  private migrationError: string | null = null;

  constructor(storageKey: string = WORKSPACE_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  isMigrationAborted(): boolean {
    return this.migrationAborted;
  }

  getMigrationError(): string | null {
    return this.migrationError;
  }

  readLatestRaw(): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(this.storageKey);
    } catch {
      return null;
    }
  }

  saveImmediate(state: UniverseState): RepositorySaveResult {
    if (this.migrationAborted) {
      return {
        ok: false,
        error: 'Saving paused because pre-v4 migration safety check failed. Original local data is untouched.',
      };
    }
    if (typeof window === 'undefined') {
      return { ok: false, error: 'Browser storage unavailable.' };
    }
    try {
      const savedAt = new Date().toISOString();
      const payload = JSON.stringify({ ...state, lastUpdated: savedAt });
      window.localStorage.setItem(this.storageKey, payload);
      this.emit('saved', savedAt);
      return { ok: true, savedAt };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Storage quota exceeded or blocked.';
      this.emit('error', message);
      return { ok: false, error: message };
    }
  }

  subscribeStatus(listener: (status: PersistenceStatus, detail?: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(status: PersistenceStatus, detail?: string) {
    for (const listener of this.listeners) {
      listener(status, detail);
    }
  }

  load(fallback: () => UniverseState): UniverseState {
    if (typeof window === 'undefined') return fallback();
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return fallback();
      const parsed = JSON.parse(raw) as unknown;

      // Before migrating v1/v2/v3 -> v4, ensure a byte-for-byte verified pre-v4 backup
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        const ver = Number((parsed as Record<string, unknown>).version);
        if (ver === 1 || ver === 2 || ver === 3) {
          const backupRes = ensurePreV4Backup(window.localStorage, raw, ver);
          if (!backupRes.ok) {
            this.migrationAborted = true;
            this.migrationError = backupRes.error ?? 'Pre-v4 backup failed. Migration aborted.';
            this.emit('error', this.migrationError);
            return fallback();
          }
        }
      }

      const result = migrateAndSanitizeState(parsed, fallback);
      if (result.ok && result.state) {
        this.migrationAborted = false;
        this.migrationError = null;
        return result.state;
      }
      this.migrationAborted = true;
      this.migrationError = result.errors[0] ?? 'Stored data could not be migrated.';
      this.emit('error', this.migrationError);
      return fallback();
    } catch (err) {
      this.emit('error', err instanceof Error ? err.message : 'Unable to read local archive.');
      return fallback();
    }
  }

  save(state: UniverseState): Promise<RepositorySaveResult> {
    if (this.migrationAborted) {
      return Promise.resolve({
        ok: false,
        error: 'Saving paused because pre-v4 migration safety check failed. Original local data is untouched.',
      });
    }
    this.emit('saving');
    const queued = this.writeChain.then(async (): Promise<RepositorySaveResult> => {
      if (typeof window === 'undefined') {
        return { ok: false, error: 'Browser storage unavailable.' };
      }
      try {
        const savedAt = new Date().toISOString();
        const payload = JSON.stringify({
          ...state,
          lastUpdated: savedAt,
        });
        window.localStorage.setItem(this.storageKey, payload);
        this.emit('saved', savedAt);
        return { ok: true, savedAt };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Storage quota exceeded or blocked.';
        this.emit('error', message);
        return { ok: false, error: message };
      }
    });
    this.writeChain = queued;
    return queued;
  }

  async clear(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(this.storageKey);
      this.emit('idle');
    } catch (err) {
      this.emit('error', err instanceof Error ? err.message : 'Unable to clear local storage.');
    }
  }

  saveActiveTimer(timer: ActiveTimerState | null, state: UniverseState): Promise<RepositorySaveResult> {
    return this.save({ ...state, activeTimer: timer });
  }

  async appendFocusSession(
    session: FocusSession,
    state: UniverseState
  ): Promise<{ state: UniverseState; added: boolean }> {
    const duplicate = state.focusSessions.some(
      (s) => s.id === session.id || (session.dedupKey && s.dedupKey === session.dedupKey)
    );
    if (duplicate) {
      return { state, added: false };
    }
    const nextState: UniverseState = {
      ...state,
      focusSessions: [session, ...state.focusSessions],
      focusSessionsCompleted: state.focusSessionsCompleted + 1,
      activeTimer: null,
    };
    await this.save(nextState);
    return { state: nextState, added: true };
  }
}

export const defaultLocalRepository = new LocalRepository();
