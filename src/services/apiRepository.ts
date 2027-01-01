import type {
  ActiveTimerState,
  FocusSession,
  PersistenceStatus,
  UniverseState,
} from '../types/universe';
import type {
  CloudRepository,
  RepositorySaveResult,
  WorkspaceRepository,
} from './repository';
import { createCleanUniverseState } from './cleanState';
import {
  ApiError,
  extractConflictSnapshot,
  fetchWorkspace,
  fetchWorkspaceRevision,
  postWorkspaceCommand,
  postWorkspaceImport,
  postWorkspaceReconcile,
  postWorkspaceReset,
  putWorkspaceSnapshot,
  type CommandApiInput,
  type WorkspaceMutationResponse,
  type WorkspaceResponse,
} from './apiClient';
import type { WorkspaceCommand } from './workspaceCommands';

/**
 * ApiRepository: backend-backed repository implementing the existing
 * WorkspaceRepository/CloudRepository contracts on top of the authenticated
 * workspace API. The owner identity is enforced server-side; the user id passed
 * to CloudRepository methods is verified against the loaded owner and never
 * sent as an ownership filter.
 */
export class ApiRepository implements CloudRepository {
  readonly kind = 'cloud' as const;

  private userId: string | null = null;
  private revision: number | null = null;
  private cachedState: UniverseState | null = null;
  private listeners = new Set<(status: PersistenceStatus, detail?: string) => void>();

  getAuthenticatedUserId(): string | null {
    return this.userId;
  }

  getRevision(): number | null {
    return this.revision;
  }

  getCachedState(): UniverseState | null {
    return this.cachedState;
  }

  subscribeStatus(listener: (status: PersistenceStatus, detail?: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(status: PersistenceStatus, detail?: string): void {
    for (const listener of this.listeners) listener(status, detail);
  }

  private applySnapshot(snapshot: {
    revision: number;
    state: UniverseState;
    updatedAt: string;
  }): void {
    this.revision = snapshot.revision;
    this.cachedState = snapshot.state;
  }

  /**
   * Synchronous WorkspaceRepository.load contract. Cloud loading is async via
   * loadWorkspace(); before a server snapshot exists, callers receive clean
   * defaults rather than any caller-supplied or fabricated state.
   */
  load(_fallback?: () => UniverseState): UniverseState {
    return this.cachedState ?? createCleanUniverseState();
  }

  async loadWorkspace(userId?: string): Promise<WorkspaceResponse> {
    const response = await fetchWorkspace();
    if (userId) this.userId = userId;
    this.applySnapshot(response);
    this.emit('saved', response.updatedAt);
    return response;
  }

  /** Lightweight revision probe used by fast cross-device sync polling. */
  async fetchRevision(): Promise<{ revision: number; updatedAt: string }> {
    return fetchWorkspaceRevision();
  }

  async pullRemoteSnapshot(
    userId: string
  ): Promise<{ state: UniverseState; revision: string } | null> {
    if (this.userId && userId !== this.userId) {
      throw new ApiError(403, 'Workspace ownership mismatch.');
    }
    const response = await this.loadWorkspace(userId);
    this.userId = userId;
    return { state: response.state, revision: String(response.revision) };
  }

  async pushRemoteSnapshot(
    userId: string,
    state: UniverseState,
    baseRevision?: string
  ): Promise<{ revision: string; conflict: boolean }> {
    if (this.userId && userId !== this.userId) {
      throw new ApiError(403, 'Workspace ownership mismatch.');
    }
    const expectedRevision =
      baseRevision !== undefined ? Number(baseRevision) : this.revision ?? 0;
    if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
      throw new ApiError(400, 'A valid base revision is required.');
    }
    try {
      const response = await putWorkspaceSnapshot({ expectedRevision, state });
      this.userId = userId;
      this.applySnapshot(response);
      this.emit('saved', response.updatedAt);
      return { revision: String(response.revision), conflict: false };
    } catch (error) {
      const conflict = extractConflictSnapshot(error);
      if (conflict) {
        this.applySnapshot(conflict);
        this.emit('error', 'Workspace revision conflict.');
        return { revision: String(conflict.revision), conflict: true };
      }
      throw error;
    }
  }

  // --- Authenticated workspace mutation helpers used by the UI command queue ---

  async applyCommand(input: CommandApiInput): Promise<WorkspaceMutationResponse> {
    const response = await postWorkspaceCommand(input);
    this.applySnapshot(response);
    return response;
  }

  async reconcileWorkspace(input: {
    requestId: string;
    expectedRevision: number;
    announceBlockedCap?: boolean;
  }): Promise<WorkspaceMutationResponse> {
    const response = await postWorkspaceReconcile(input);
    this.applySnapshot(response);
    return response;
  }

  async resetWorkspace(input: {
    requestId: string;
    expectedRevision: number;
  }): Promise<WorkspaceMutationResponse> {
    const response = await postWorkspaceReset(input);
    this.applySnapshot(response);
    return response;
  }

  async importWorkspace(input: {
    requestId: string;
    expectedRevision: number;
    jsonText: string;
  }): Promise<WorkspaceMutationResponse> {
    const response = await postWorkspaceImport(input);
    this.applySnapshot(response);
    return response;
  }

  // --- WorkspaceRepository contract ---

  async save(state: UniverseState): Promise<RepositorySaveResult> {
    if (!this.userId) {
      return { ok: false, error: 'No authenticated owner session.' };
    }
    this.emit('saving');
    try {
      const result = await this.pushRemoteSnapshot(
        this.userId,
        state,
        String(this.revision ?? 0)
      );
      if (result.conflict) {
        return {
          ok: false,
          error: 'Workspace revision conflict. The latest server state was reloaded.',
        };
      }
      return { ok: true, savedAt: new Date().toISOString() };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save workspace.';
      this.emit('error', message);
      return { ok: false, error: message };
    }
  }

  async clear(): Promise<void> {
    this.emit('saving');
    try {
      const response = await postWorkspaceReset({
        requestId: randomRequestId(),
        expectedRevision: this.revision ?? 0,
      });
      this.applySnapshot(response);
      this.emit('saved', response.updatedAt);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to reset workspace.';
      this.emit('error', message);
      throw error;
    }
  }

  saveActiveTimer(
    timer: ActiveTimerState | null,
    state: UniverseState
  ): Promise<RepositorySaveResult> {
    return this.save({ ...state, activeTimer: timer });
  }

  async appendFocusSession(
    session: FocusSession,
    state: UniverseState
  ): Promise<{ state: UniverseState; added: boolean }> {
    const duplicate = state.focusSessions.some(
      (s) => s.id === session.id || (session.dedupKey && s.dedupKey === session.dedupKey)
    );
    if (duplicate) return { state, added: false };
    const nextState: UniverseState = {
      ...state,
      focusSessions: [session, ...state.focusSessions],
      focusSessionsCompleted: state.focusSessionsCompleted + 1,
      activeTimer: null,
    };
    await this.save(nextState);
    return { state: nextState, added: true };
  }

  async listCloudBackups(
    _userId: string
  ): Promise<{ id: string; createdAt: string; sizeBytes: number }[]> {
    // Cloud backup history is not part of the Phase C workspace contract.
    return [];
  }
}

function randomRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createApiRepository(): ApiRepository & WorkspaceRepository {
  return new ApiRepository();
}
