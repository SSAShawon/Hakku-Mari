import type { UniverseState } from '../types/universe';
import type { WorkspaceCommand } from './workspaceCommands';

export const DEFAULT_API_BASE_URL = 'http://localhost:4000';

export function getApiBaseUrl(): string {
  let configured = '';
  let isProduction = false;
  try {
    configured = import.meta.env?.VITE_API_BASE_URL ?? '';
    isProduction = Boolean(import.meta.env?.PROD);
  } catch {
    configured = '';
  }
  // Production deployments default to same-origin `/api` so a missing build-time
  // env var cannot point browsers at localhost. Local dev still targets :4000.
  const value = configured.trim() || (isProduction ? '' : DEFAULT_API_BASE_URL);
  return value.replace(/\/+$/, '');
}

export interface ApiUser {
  id: string;
  username: string;
  createdAt: string;
}

export interface AuthStatusResponse {
  setupRequired: boolean;
  authenticated: boolean;
  user: ApiUser | null;
}

export interface WorkspaceResponse {
  revision: number;
  state: UniverseState;
  todayKey: string;
  updatedAt: string;
}

export interface WorkspaceMutationResponse extends WorkspaceResponse {
  result: unknown;
  toasts?: Array<{ message: string; tone?: 'sage' | 'honey' | 'blush' | 'lavender' }>;
  replayed?: boolean;
  changed?: boolean;
}

export interface WorkspaceConflictSnapshot {
  revision: number;
  state: UniverseState;
  todayKey: string;
  updatedAt: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;
  readonly body?: unknown;

  constructor(
    status: number,
    message: string,
    options?: { code?: string; details?: unknown; body?: unknown }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options?.code;
    this.details = options?.details;
    this.body = options?.body;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie ? document.cookie.split(';') : [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      try {
        return decodeURIComponent(trimmed.slice(name.length + 1));
      } catch {
        return trimmed.slice(name.length + 1);
      }
    }
  }
  return null;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const upperMethod = method.toUpperCase();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (upperMethod !== 'GET' && upperMethod !== 'HEAD') {
    const csrf = readCookie('hakku_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    throw new ApiError(
      0,
      error instanceof Error && error.message
        ? `Unable to reach the workspace server (${error.message}).`
        : 'Unable to reach the workspace server.',
      { code: 'NETWORK_ERROR' }
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let parsed: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const body = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    const message =
      body && typeof body.error === 'string'
        ? body.error
        : `Request failed with status ${response.status}.`;
    const code = body && typeof body.code === 'string' ? body.code : undefined;
    const details = body && 'details' in body ? body.details : undefined;
    throw new ApiError(response.status, message, { code, details, body: parsed });
  }

  return parsed as T;
}

export function extractConflictSnapshot(error: unknown): WorkspaceConflictSnapshot | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const body = error.body && typeof error.body === 'object'
    ? (error.body as Record<string, unknown>)
    : null;
  if (!body) return null;
  if (
    typeof body.revision !== 'number' ||
    typeof body.todayKey !== 'string' ||
    !body.state ||
    typeof body.state !== 'object'
  ) {
    return null;
  }
  return {
    revision: body.revision,
    state: body.state as UniverseState,
    todayKey: body.todayKey,
    updatedAt: typeof body.updatedAt === 'string' ? body.updatedAt : new Date().toISOString(),
  };
}

export function combineAbortMessages(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Unexpected server error.';
}

// --- Auth API ---

export function getAuthStatus(): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>('/api/auth/status');
}

export function setupOwner(input: {
  setupSecret: string;
  username?: string;
  password: string;
}): Promise<{ user: ApiUser }> {
  return apiRequest<{ user: ApiUser }>('/api/auth/setup', {
    method: 'POST',
    body: input,
  });
}

export function loginOwner(input: {
  username?: string;
  password: string;
}): Promise<{ user: ApiUser }> {
  return apiRequest<{ user: ApiUser }>('/api/auth/login', {
    method: 'POST',
    body: input,
  });
}

export function logoutOwner(): Promise<void> {
  return apiRequest<void>('/api/auth/logout', { method: 'POST' });
}

// --- Workspace API ---

export function fetchWorkspace(): Promise<WorkspaceResponse> {
  return apiRequest<WorkspaceResponse>('/api/workspace');
}

export interface WorkspaceRevisionResponse {
  revision: number;
  updatedAt: string;
}

/** Lightweight probe: current server revision without the full state. */
export function fetchWorkspaceRevision(): Promise<WorkspaceRevisionResponse> {
  return apiRequest<WorkspaceRevisionResponse>('/api/workspace/revision');
}

export interface CommandApiInput {
  requestId: string;
  expectedRevision: number;
  command: WorkspaceCommand;
}

export function postWorkspaceCommand(input: CommandApiInput): Promise<WorkspaceMutationResponse> {
  return apiRequest<WorkspaceMutationResponse>('/api/workspace/commands', {
    method: 'POST',
    body: input,
  });
}

export function postWorkspaceReconcile(input: {
  requestId: string;
  expectedRevision: number;
  announceBlockedCap?: boolean;
}): Promise<WorkspaceMutationResponse> {
  return apiRequest<WorkspaceMutationResponse>('/api/workspace/reconcile', {
    method: 'POST',
    body: input,
  });
}

export function postWorkspaceReset(input: {
  requestId: string;
  expectedRevision: number;
}): Promise<WorkspaceMutationResponse> {
  return apiRequest<WorkspaceMutationResponse>('/api/workspace/reset', {
    method: 'POST',
    body: input,
  });
}

export function postWorkspaceImport(input: {
  requestId: string;
  expectedRevision: number;
  jsonText: string;
}): Promise<WorkspaceMutationResponse> {
  return apiRequest<WorkspaceMutationResponse>('/api/workspace/import', {
    method: 'POST',
    body: input,
  });
}

export function putWorkspaceSnapshot(input: {
  expectedRevision: number;
  state: UniverseState;
}): Promise<WorkspaceMutationResponse> {
  return apiRequest<WorkspaceMutationResponse>('/api/workspace', {
    method: 'PUT',
    body: input,
  });
}
