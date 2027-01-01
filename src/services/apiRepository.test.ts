import assert from 'node:assert/strict';
import test from 'node:test';
import type { UniverseState } from '../types/universe';
import { ApiError } from './apiClient';
import { ApiRepository } from './apiRepository';
import { createCleanUniverseState } from './cleanState';

type FetchCall = { url: string; init: RequestInit };

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installFetch(
  handler: (call: FetchCall) => Response | Promise<Response>
): { calls: FetchCall[]; restore: () => void } {
  const previous = globalThis.fetch;
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: FetchCall = { url: String(input), init: init ?? {} };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return {
    calls,
    restore() {
      globalThis.fetch = previous;
    },
  };
}

function snapshot(revision: number, overrides?: Partial<UniverseState>) {
  return {
    revision,
    state: { ...createCleanUniverseState('2027-01-15T00:00:00.000Z'), ...overrides },
    todayKey: '2027-01-15',
    updatedAt: '2027-01-15T12:00:00.000Z',
  };
}

function installDocumentCookie(cookie: string): () => void {
  const previous = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = { cookie };
  return () => {
    if (previous === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = previous;
  };
}

test('api repository: loads workspace, applies commands with revision, and saves via PUT', async () => {
  const restoreCookie = installDocumentCookie('hakku_csrf=csrf-token-value');
  const harness = installFetch((call) => {
    if (call.url.endsWith('/api/workspace') && call.init.method === 'GET') {
      return jsonResponse(200, snapshot(4));
    }
    if (call.url.endsWith('/api/workspace/commands')) {
      return jsonResponse(200, {
        ...snapshot(5, { settings: { ...createCleanUniverseState().settings, name: 'Mara' } }),
        result: { ok: true },
        changed: true,
        toasts: [{ message: 'Saved.', tone: 'sage' }],
      });
    }
    if (call.url.endsWith('/api/workspace') && call.init.method === 'PUT') {
      return jsonResponse(200, {
        ...snapshot(6),
        result: { ok: true },
      });
    }
    return jsonResponse(404, { error: 'Unexpected request' });
  });

  try {
    const repo = new ApiRepository();
    const loaded = await repo.loadWorkspace('owner');
    assert.equal(loaded.revision, 4);
    assert.equal(repo.getAuthenticatedUserId(), 'owner');
    assert.equal(repo.getRevision(), 4);
    assert.equal(harness.calls[0].url, 'http://localhost:4000/api/workspace');
    assert.equal(harness.calls[0].init.method, 'GET');
    assert.equal(harness.calls[0].init.credentials, 'include');

    const mutation = await repo.applyCommand({
      requestId: 'req-1',
      expectedRevision: 4,
      command: { type: 'settings/update', payload: { patch: { name: 'Mara' } } },
    });
    assert.equal(mutation.revision, 5);
    assert.equal(repo.getRevision(), 5);
    const commandCall = harness.calls[1];
    assert.equal(commandCall.url, 'http://localhost:4000/api/workspace/commands');
    assert.equal(commandCall.init.method, 'POST');
    assert.equal(
      (commandCall.init.headers as Record<string, string>)['X-CSRF-Token'],
      'csrf-token-value'
    );
    const commandBody = JSON.parse(String(commandCall.init.body));
    assert.equal(commandBody.requestId, 'req-1');
    assert.equal(commandBody.expectedRevision, 4);
    assert.equal(commandBody.command.type, 'settings/update');

    const saved = await repo.save(createCleanUniverseState('2027-01-15T00:00:00.000Z'));
    assert.equal(saved.ok, true);
    const putCall = harness.calls[2];
    assert.equal(putCall.url, 'http://localhost:4000/api/workspace');
    assert.equal(putCall.init.method, 'PUT');
    const putBody = JSON.parse(String(putCall.init.body));
    assert.equal(putBody.expectedRevision, 5);
    assert.equal(repo.getRevision(), 6);
  } finally {
    harness.restore();
    restoreCookie();
  }
});

test('api repository: 409 conflict adopts latest server revision and reports conflict honestly', async () => {
  const conflictState = {
    ...createCleanUniverseState('2027-01-15T00:00:00.000Z'),
    settings: { ...createCleanUniverseState().settings, name: 'Server Keeper' },
  };
  const harness = installFetch((call) => {
    if (call.init.method === 'GET') {
      return jsonResponse(200, snapshot(2));
    }
    return jsonResponse(409, {
      code: 'WORKSPACE_CONFLICT',
      error: 'Workspace revision conflict.',
      revision: 5,
      state: conflictState,
      todayKey: '2027-01-15',
      updatedAt: '2027-01-15T12:05:00.000Z',
    });
  });

  try {
    const repo = new ApiRepository();
    await repo.loadWorkspace('owner');
    const push = await repo.pushRemoteSnapshot('owner', createCleanUniverseState(), '2');
    assert.equal(push.conflict, true);
    assert.equal(push.revision, '5');
    assert.equal(repo.getRevision(), 5);
    assert.equal(repo.getCachedState()?.settings.name, 'Server Keeper');

    const saved = await repo.save(createCleanUniverseState());
    assert.equal(saved.ok, false);
    assert.match(saved.error ?? '', /conflict/i);
    assert.equal(repo.getRevision(), 5);
  } finally {
    harness.restore();
  }
});

test('api repository: enforces ownership locally, surfaces 401, and reports network failures', async () => {
  const harness = installFetch((call) => {
    if (call.init.method === 'GET') {
      return jsonResponse(200, snapshot(3));
    }
    return jsonResponse(401, { error: 'Authentication required.' });
  });

  try {
    const repo = new ApiRepository();
    await repo.loadWorkspace('owner');

    await assert.rejects(
      () => repo.pullRemoteSnapshot('someone-else'),
      (error: unknown) => error instanceof ApiError && error.status === 403
    );
    await assert.rejects(
      () => repo.pushRemoteSnapshot('someone-else', createCleanUniverseState(), '3'),
      (error: unknown) => error instanceof ApiError && error.status === 403
    );

    await assert.rejects(
      () =>
        repo.applyCommand({
          requestId: 'expired',
          expectedRevision: 3,
          command: { type: 'settings/update', payload: { patch: { name: 'X' } } },
        }),
      (error: unknown) => error instanceof ApiError && error.status === 401
    );
  } finally {
    harness.restore();
  }

  const networkHarness = installFetch(() => {
    throw new TypeError('fetch failed');
  });
  try {
    const repo = new ApiRepository();
    await assert.rejects(() => repo.loadWorkspace('owner'), (error: unknown) => {
      return (
        error instanceof ApiError &&
        error.status === 0 &&
        error.code === 'NETWORK_ERROR' &&
        /Unable to reach the workspace server/.test(error.message)
      );
    });
  } finally {
    networkHarness.restore();
  }
});

test('api repository: reset uses requestId and current revision; backups are empty in Phase C', async () => {
  const harness = installFetch((call) => {
    if (call.init.method === 'GET') {
      return jsonResponse(200, snapshot(7));
    }
    if (call.url.endsWith('/api/workspace/reset')) {
      return jsonResponse(200, {
        ...snapshot(8),
        result: { ok: true },
        changed: true,
      });
    }
    return jsonResponse(404, { error: 'Unexpected request' });
  });

  try {
    const repo = new ApiRepository();
    await repo.loadWorkspace('owner');
    await repo.clear();
    assert.equal(repo.getRevision(), 8);
    const resetCall = harness.calls.find((c) => c.url.endsWith('/api/workspace/reset'));
    assert.ok(resetCall);
    assert.equal(resetCall.init.method, 'POST');
    const body = JSON.parse(String(resetCall.init.body));
    assert.equal(body.expectedRevision, 7);
    assert.ok(typeof body.requestId === 'string' && body.requestId.length > 0);
    assert.deepEqual(await repo.listCloudBackups('owner'), []);
  } finally {
    harness.restore();
  }
});
