import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig, type ServerConfig } from '../src/config.js';
import { connectDatabase, disconnectDatabase } from '../src/db.js';
import { OwnerModel } from '../src/models/Owner.js';
import { SessionModel } from '../src/models/Session.js';
import { WorkspaceModel } from '../src/models/Workspace.js';
import {
  applyWorkspaceCommandRequest,
  getWorkspaceSnapshot,
  reconcileWorkspaceRequest,
} from '../src/workspace/service.js';
import { getLocalDateKey } from '../../src/services/calculations.js';
import { createCleanUniverseState } from '../../src/services/cleanState.js';

const ALLOWED_ORIGIN = 'http://localhost:3000';
const SETUP_SECRET = 'test-owner-setup-secret-0123456789abcdef';
const OWNER_PASSWORD = 'correct-horse-battery-staple-2027';

let memoryServer: MongoMemoryServer | null = null;
let testDbUri = '';
let testDbName = 'hakku_mari_test';

function validateExternalTestUri(uri: string): { uri: string; dbName: string } {
  const parsed = new URL(uri);
  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!dbName || !/(^|[_-])test([_-]|$)/i.test(dbName)) {
    throw new Error(
      'TEST_MONGODB_URI must reference an isolated database whose name contains "test" (e.g. hakku_mari_test).'
    );
  }
  const productionUri = process.env.MONGODB_URI?.trim();
  if (productionUri && productionUri === uri.trim()) {
    throw new Error('Refusing to run tests against MONGODB_URI (production database).');
  }
  return { uri, dbName };
}

async function startIsolatedTestDatabase(): Promise<{ uri: string; dbName: string }> {
  const external = process.env.TEST_MONGODB_URI;
  if (external && external.trim()) {
    return validateExternalTestUri(external.trim());
  }
  memoryServer = await MongoMemoryServer.create();
  return { uri: memoryServer.getUri(), dbName: 'hakku_mari_test' };
}

before(async () => {
  const db = await startIsolatedTestDatabase();
  testDbUri = db.uri;
  testDbName = db.dbName;
  await connectDatabase(testDbUri, testDbName);
});

after(async () => {
  await disconnectDatabase();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
});

beforeEach(async () => {
  await Promise.all([
    OwnerModel.deleteMany({}),
    SessionModel.deleteMany({}),
    WorkspaceModel.deleteMany({}),
  ]);
});

function baseConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    mongodbUri: testDbUri,
    mongodbDbName: testDbName,
    ownerSetupSecret: SETUP_SECRET,
    sessionTtlMs: 60 * 60 * 1000,
    cookieSecure: false,
    allowedOrigins: [ALLOWED_ORIGIN],
    trustProxy: false,
    authRateLimitWindowMs: 15 * 60 * 1000,
    authRateLimitMax: 500,
    apiRateLimitWindowMs: 15 * 60 * 1000,
    apiRateLimitMax: 5000,
    ...overrides,
  };
}

function makeApp(overrides: Partial<ServerConfig> = {}) {
  return createApp(baseConfig(overrides));
}

function getSetCookies(res: { headers: Record<string, unknown> }): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') return [raw];
  return [];
}

function readCookieValue(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  for (const header of getSetCookies(res)) {
    const pair = header.split(';', 1)[0];
    const prefix = `${name}=`;
    if (pair.startsWith(prefix)) return decodeURIComponent(pair.slice(prefix.length));
  }
  return undefined;
}

type Agent = ReturnType<typeof request.agent>;

async function setupOwner(agent: Agent): Promise<string> {
  const setupRes = await agent
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, username: 'owner', password: OWNER_PASSWORD });
  assert.equal(setupRes.status, 201, `setup failed: ${JSON.stringify(setupRes.body)}`);
  const csrf = readCookieValue(setupRes, 'hakku_csrf');
  assert.ok(csrf, 'setup must issue a CSRF cookie');
  return csrf;
}

function postJson(agent: Agent, csrf: string, path: string, body: object) {
  return agent
    .post(path)
    .set('Origin', ALLOWED_ORIGIN)
    .set('X-CSRF-Token', csrf)
    .send(body);
}

function putJson(agent: Agent, csrf: string, path: string, body: object) {
  return agent
    .put(path)
    .set('Origin', ALLOWED_ORIGIN)
    .set('X-CSRF-Token', csrf)
    .send(body);
}

function sendCommand(
  agent: Agent,
  csrf: string,
  expectedRevision: number,
  requestId: string,
  type: string,
  payload: object = {}
) {
  return postJson(agent, csrf, '/api/workspace/commands', {
    requestId,
    expectedRevision,
    command: { type, payload },
  });
}

function offsetDateKey(days: number, base: Date = new Date()): string {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return getLocalDateKey(d);
}

const sampleTask = (todayKey: string, title = 'Read a chapter') => ({
  title,
  date: todayKey,
  durationMinutes: 30,
  category: 'Study',
  priority: 'medium',
  completed: false,
  recurring: 'none',
});

function habitInput(name = 'Morning stretch') {
  return {
    name,
    category: 'Wellness',
    blossom: 'peony',
    kind: 'binary',
    target: 1,
    unit: 'times',
    xpReward: 20,
    paused: false,
    archived: false,
  };
}

// ---------------------------------------------------------------------------
// 1. Auth / CSRF / Origin
// ---------------------------------------------------------------------------

test('workspace: authentication, CSRF, and origin checks protect all workspace routes', async () => {
  const app = makeApp();
  const anonymous = request.agent(app);

  const unauthGet = await anonymous.get('/api/workspace');
  assert.equal(unauthGet.status, 401);

  const unauthCommand = await postJson(anonymous, 'x'.repeat(40), '/api/workspace/commands', {
    requestId: 'unauth',
    expectedRevision: 1,
    command: { type: 'settings/update', payload: { patch: { name: 'Intruder' } } },
  });
  assert.equal(unauthCommand.status, 401);

  const agent = request.agent(app);
  const csrf = await setupOwner(agent);

  const initial = await agent.get('/api/workspace');
  assert.equal(initial.status, 200);
  assert.equal(initial.body.revision, 1);

  const noCsrf = await agent
    .post('/api/workspace/commands')
    .set('Origin', ALLOWED_ORIGIN)
    .send({
      requestId: 'no-csrf',
      expectedRevision: 1,
      command: { type: 'settings/update', payload: { patch: { name: 'No Csrf' } } },
    });
  assert.equal(noCsrf.status, 403);
  assert.equal(noCsrf.body.error, 'CSRF check failed.');

  const foreignOrigin = await agent
    .post('/api/workspace/commands')
    .set('Origin', 'https://evil.example.com')
    .set('X-CSRF-Token', csrf)
    .send({
      requestId: 'foreign-origin',
      expectedRevision: 1,
      command: { type: 'settings/update', payload: { patch: { name: 'Foreign' } } },
    });
  assert.equal(foreignOrigin.status, 403);
  assert.equal(foreignOrigin.body.error, 'Origin check failed.');

  const afterRejected = await agent.get('/api/workspace');
  assert.equal(afterRejected.body.revision, 1);
  assert.equal(afterRejected.body.state.settings.name, '');

  const logout = await agent
    .post('/api/auth/logout')
    .set('Origin', ALLOWED_ORIGIN)
    .set('X-CSRF-Token', csrf);
  assert.equal(logout.status, 204);
  assert.equal((await agent.get('/api/workspace')).status, 401);
});

// ---------------------------------------------------------------------------
// 2. Clean initialization
// ---------------------------------------------------------------------------

test('workspace: first load creates a clean owner workspace with no demo history', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  await setupOwner(agent);

  const res = await agent.get('/api/workspace');
  assert.equal(res.status, 200);
  assert.equal(res.body.revision, 1);
  assert.equal(res.body.todayKey, getLocalDateKey(new Date()));
  assert.ok(typeof res.body.updatedAt === 'string');
  assert.equal(res.body.state.version, 6);

  const state = res.body.state;
  for (const key of [
    'habits',
    'tasks',
    'events',
    'goals',
    'visionItems',
    'journalEntries',
    'memories',
    'focusSessions',
    'manualActivityLogs',
  ]) {
    assert.deepEqual(state[key], [], `${key} must start empty`);
  }
  assert.deepEqual(state.forest.xp, 0);
  assert.deepEqual(state.forest.rewardHistory, []);
  assert.deepEqual(state.forest.achievements, []);
  assert.deepEqual(state.forest.claimedXpKeys, {});
  assert.deepEqual(state.namajLogs, {});
  assert.equal(state.settings.name, '');

  // Approved starter Garden policy A.
  assert.equal(state.garden.coins, 75);
  assert.equal(state.garden.xp, 0);
  assert.equal(state.garden.placedObjects.filter((o: { protected?: boolean }) => o.protected).length, 3);
  assert.equal(state.garden.plantedCrops.length, 4);
  assert.equal(state.garden.transactions.length, 0);
  assert.equal(state.activityTargets.length, 5);

  const docs = await WorkspaceModel.find({}).lean();
  assert.equal(docs.length, 1);
  assert.equal(docs[0].ownerId, 'owner');
  assert.equal(docs[0].revision, 1);
  assert.equal(docs[0].receipts.length, 0);

  // Reloading does not re-create or reset the workspace.
  const second = await agent.get('/api/workspace');
  assert.equal(second.body.revision, 1);
  assert.equal(await WorkspaceModel.countDocuments({}), 1);
});

// ---------------------------------------------------------------------------
// 3. CRUD persistence across sessions
// ---------------------------------------------------------------------------

test('workspace: CRUD commands persist to MongoDB and survive a new login session', async () => {
  const app = makeApp();
  const ownerAgent = request.agent(app);
  const csrf = await setupOwner(ownerAgent);
  const initial = await ownerAgent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;

  const settingsRes = await sendCommand(ownerAgent, csrf, 1, 'req-settings', 'settings/update', {
    patch: { name: 'Mara', theme: 'dark' },
  });
  assert.equal(settingsRes.status, 200);
  assert.equal(settingsRes.body.revision, 2);
  assert.equal(settingsRes.body.state.settings.name, 'Mara');
  assert.equal(settingsRes.body.state.settings.theme, 'dark');

  const taskRes = await sendCommand(ownerAgent, csrf, 2, 'req-task', 'task/save', {
    task: sampleTask(todayKey),
  });
  assert.equal(taskRes.status, 200);
  assert.equal(taskRes.body.revision, 3);
  assert.equal(taskRes.body.result.id, 't-req-task');
  assert.equal(taskRes.body.state.tasks.length, 1);

  const toggleRes = await sendCommand(ownerAgent, csrf, 3, 'req-toggle', 'task/toggle-complete', {
    taskId: 't-req-task',
  });
  assert.equal(toggleRes.status, 200);
  assert.equal(toggleRes.body.revision, 4);
  assert.equal(toggleRes.body.state.tasks[0].completed, true);
  assert.equal(toggleRes.body.state.forest.xp, 15);
  assert.equal(toggleRes.body.state.forest.rewardHistory.length, 1);
  assert.equal(
    toggleRes.body.state.forest.rewardHistory[0].sourceKey,
    'task-t-req-task'
  );

  const updateTaskRes = await sendCommand(ownerAgent, csrf, 4, 'req-task-update', 'task/save', {
    task: { ...sampleTask(todayKey, 'Read two chapters'), id: 't-req-task', completed: true },
  });
  assert.equal(updateTaskRes.status, 200);
  assert.equal(updateTaskRes.body.revision, 5);
  assert.equal(updateTaskRes.body.state.tasks[0].title, 'Read two chapters');

  const deleteRes = await sendCommand(ownerAgent, csrf, 5, 'req-task-delete', 'task/delete', {
    taskId: 't-req-task',
  });
  assert.equal(deleteRes.status, 200);
  assert.equal(deleteRes.body.revision, 6);
  assert.equal(deleteRes.body.state.tasks.length, 0);
  assert.equal(deleteRes.body.state.forest.xp, 15, 'deleting a task does not silently erase earned XP');

  // A new login session sees the persisted server state.
  const secondAgent = request.agent(app);
  const loginRes = await secondAgent
    .post('/api/auth/login')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ username: 'owner', password: OWNER_PASSWORD });
  assert.equal(loginRes.status, 200);
  const reloaded = await secondAgent.get('/api/workspace');
  assert.equal(reloaded.status, 200);
  assert.equal(reloaded.body.revision, 6);
  assert.equal(reloaded.body.state.settings.name, 'Mara');
  assert.equal(reloaded.body.state.tasks.length, 0);
});

// ---------------------------------------------------------------------------
// 4. Ownership isolation
// ---------------------------------------------------------------------------

test('workspace: workspaces are owner-scoped and the ownerId index is unique', async () => {
  const indexes = await WorkspaceModel.collection.indexes();
  assert.ok(
    indexes.some((idx) => idx.key.ownerId === 1 && idx.unique === true),
    'workspaces must have a unique ownerId index'
  );

  const app = makeApp();
  const ownerAgent = request.agent(app);
  const csrf = await setupOwner(ownerAgent);
  const initial = await ownerAgent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;

  await sendCommand(ownerAgent, csrf, 1, 'owner-task', 'task/save', {
    task: sampleTask(todayKey, 'Owner private task'),
  });

  // Another owner has a separate workspace document (created directly at the service layer,
  // since the single-owner setup endpoint intentionally only allows one owner).
  const otherResult = await applyWorkspaceCommandRequest('other-owner', {
    requestId: 'other-task',
    expectedRevision: 1,
    command: { type: 'task/save', payload: { task: sampleTask(todayKey, 'Other owner task') } },
  });
  assert.equal(otherResult.kind, 'ok');

  // Even if a client tries to inject ownerId into the request body, routes derive owner from session.
  const injected = await sendCommand(ownerAgent, csrf, 2, 'owner-injected', 'task/save', {
    task: sampleTask(todayKey, 'Session-owned task'),
    ownerId: 'other-owner',
  });
  assert.equal(injected.status, 200);
  assert.equal(injected.body.revision, 3);
  assert.equal(injected.body.state.tasks.length, 2);

  const ownerSnapshot = await ownerAgent.get('/api/workspace');
  assert.equal(ownerSnapshot.status, 200);
  assert.equal(ownerSnapshot.body.state.tasks.length, 2);
  assert.ok(ownerSnapshot.body.state.tasks.every((t: { title: string }) => !t.title.includes('Other owner')));

  const otherDoc = await WorkspaceModel.findOne({ ownerId: 'other-owner' }).lean();
  assert.ok(otherDoc);
  const otherState = otherDoc.state as unknown as { tasks: Array<{ title: string }> };
  assert.equal(otherState.tasks.length, 1);
  assert.equal(otherState.tasks[0].title, 'Other owner task');
  assert.equal(await WorkspaceModel.countDocuments({}), 2);

  // A second owner cannot be created through setup.
  const secondSetup = await request(app)
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, username: 'second', password: OWNER_PASSWORD });
  assert.equal(secondSetup.status, 409);
});

// ---------------------------------------------------------------------------
// 5. Revision conflicts
// ---------------------------------------------------------------------------

test('workspace: stale expectedRevision returns a 409 conflict with the latest snapshot', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  await agent.get('/api/workspace');

  const first = await sendCommand(agent, csrf, 1, 'rev-first', 'settings/update', {
    patch: { name: 'First' },
  });
  assert.equal(first.status, 200);
  assert.equal(first.body.revision, 2);

  const stale = await sendCommand(agent, csrf, 1, 'rev-stale', 'settings/update', {
    patch: { name: 'Stale overwrite' },
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'WORKSPACE_CONFLICT');
  assert.equal(stale.body.revision, 2);
  assert.equal(stale.body.state.settings.name, 'First');
  assert.ok(typeof stale.body.todayKey === 'string');
  assert.ok(typeof stale.body.updatedAt === 'string');
  assert.ok(typeof stale.body.error === 'string');

  const retry = await sendCommand(agent, csrf, 2, 'rev-retry', 'settings/update', {
    patch: { name: 'Second' },
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.revision, 3);
  assert.equal(retry.body.state.settings.name, 'Second');

  const snapshot = await agent.get('/api/workspace');
  assert.equal(snapshot.body.revision, 3);
  assert.equal(snapshot.body.state.settings.name, 'Second');
});

// ---------------------------------------------------------------------------
// 6. Duplicate request idempotency + concurrency
// ---------------------------------------------------------------------------

test('workspace: duplicate requestIds replay receipts without double-applying commands or purchases', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  const initial = await agent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;

  const first = await sendCommand(agent, csrf, 1, 'dup-task', 'task/save', {
    task: sampleTask(todayKey, 'Only once'),
  });
  assert.equal(first.status, 200);
  assert.equal(first.body.replayed, false);
  assert.equal(first.body.changed, true);
  assert.equal(first.body.revision, 2);
  assert.equal(first.body.state.tasks.length, 1);

  // Replay with the original (now stale) expectedRevision; receipt wins and no duplicate is created.
  const replay = await sendCommand(agent, csrf, 1, 'dup-task', 'task/save', {
    task: sampleTask(todayKey, 'Only once'),
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.changed, false);
  assert.equal(replay.body.revision, 2);
  assert.equal(replay.body.state.tasks.length, 1);
  assert.equal(replay.body.result.id, 't-dup-task');

  const purchase = await sendCommand(agent, csrf, 2, 'dup-buy', 'garden/purchase', {
    itemId: 'seed-daisy',
    quantity: 1,
  });
  assert.equal(purchase.status, 200);
  assert.equal(purchase.body.revision, 3);
  assert.equal(purchase.body.state.garden.coins, 55);
  assert.equal(purchase.body.state.garden.inventory['seed-daisy'], 1);
  assert.equal(purchase.body.state.garden.transactions.length, 1);

  const purchaseReplay = await sendCommand(agent, csrf, 2, 'dup-buy', 'garden/purchase', {
    itemId: 'seed-daisy',
    quantity: 1,
  });
  assert.equal(purchaseReplay.status, 200);
  assert.equal(purchaseReplay.body.replayed, true);
  assert.equal(purchaseReplay.body.revision, 3);
  assert.equal(purchaseReplay.body.state.garden.coins, 55);
  assert.equal(purchaseReplay.body.state.garden.inventory['seed-daisy'], 1);
  assert.equal(purchaseReplay.body.state.garden.transactions.length, 1);

  const doc = await WorkspaceModel.findOne({ ownerId: 'owner' }).lean();
  assert.ok(doc);
  assert.equal(doc.receipts.filter((r) => r.requestId === 'dup-task').length, 1);
  assert.equal(doc.receipts.filter((r) => r.requestId === 'dup-buy').length, 1);
});

test('workspace: concurrent duplicate requests apply once and concurrent distinct writes conflict safely', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  const initial = await agent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;

  const sameRequest = { requestId: 'conc-same', expectedRevision: 1, command: { type: 'task/save', payload: { task: sampleTask(todayKey, 'Concurrent same') } } };
  const sameResponses = await Promise.all([
    postJson(agent, csrf, '/api/workspace/commands', sameRequest),
    postJson(agent, csrf, '/api/workspace/commands', sameRequest),
  ]);
  const sameStatuses = sameResponses.map((r) => r.status);
  assert.deepEqual(sameStatuses, [200, 200]);
  const applied = sameResponses.filter((r) => r.body.replayed === false);
  const replayed = sameResponses.filter((r) => r.body.replayed === true);
  assert.equal(applied.length, 1);
  assert.equal(replayed.length, 1);
  assert.equal(applied[0].body.revision, 2);
  assert.equal(replayed[0].body.revision, 2);
  assert.equal(applied[0].body.state.tasks.length, 1);

  const distinctResponses = await Promise.all([
    sendCommand(agent, csrf, 2, 'race-a', 'task/save', { task: sampleTask(todayKey, 'Race A') }),
    sendCommand(agent, csrf, 2, 'race-b', 'task/save', { task: sampleTask(todayKey, 'Race B') }),
  ]);
  const statuses = distinctResponses.map((r) => r.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);
  const winner = distinctResponses.find((r) => r.status === 200);
  const loser = distinctResponses.find((r) => r.status === 409);
  assert.ok(winner);
  assert.ok(loser);
  assert.equal(winner.body.revision, 3);
  assert.equal(loser.body.code, 'WORKSPACE_CONFLICT');
  assert.equal(loser.body.revision, 3);
  assert.equal(loser.body.state.tasks.length, 2);

  const snapshot = await agent.get('/api/workspace');
  assert.equal(snapshot.body.revision, 3);
  assert.equal(snapshot.body.state.tasks.length, 2);
});

// ---------------------------------------------------------------------------
// 7. Future-dated reward rejection
// ---------------------------------------------------------------------------

test('workspace: future-dated reward commands, imports, and PUT snapshots are rejected', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  const initial = await agent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;
  const tomorrow = offsetDateKey(1, new Date(`${todayKey}T12:00:00`));

  const futureCommands: Array<{ type: string; payload: object }> = [
    { type: 'prayer/toggle', payload: { dateKey: tomorrow, prayer: 'fajr' } },
    { type: 'habit/set-progress', payload: { habitId: 'h-any', value: 1, dateKey: tomorrow } },
    { type: 'habit/toggle-complete', payload: { habitId: 'h-any', dateKey: tomorrow } },
    { type: 'workout/add', payload: { entry: { date: tomorrow, type: 'Walking', durationMinutes: 30 } } },
    {
      type: 'journal/save',
      payload: {
        entry: {
          date: tomorrow,
          title: 'Future',
          mood: 'good',
          energy: 3,
          goodThings: ['', '', ''],
          body: 'Future entry',
          tags: [],
        },
      },
    },
    { type: 'activity/add-manual-log', payload: { activityId: 'act-walking', dateKey: tomorrow, durationMinutes: 60 } },
  ];

  for (let i = 0; i < futureCommands.length; i += 1) {
    const res = await sendCommand(
      agent,
      csrf,
      1,
      `future-${i}`,
      futureCommands[i].type,
      futureCommands[i].payload
    );
    assert.equal(res.status, 422, `${futureCommands[i].type} should reject future date`);
    assert.equal(res.body.code, 'FUTURE_DATE_REWARD');
  }

  // Import and PUT with future reward data are also rejected.
  const futureState = JSON.parse(JSON.stringify(initial.body.state));
  futureState.forest.xp = 10;
  futureState.forest.rewardHistory = [
    { id: 'rew-future', date: tomorrow, sourceKey: 'prayer-future-fajr', label: 'Future', xp: 10 },
  ];

  const futureImport = await postJson(agent, csrf, '/api/workspace/import', {
    requestId: 'future-import',
    expectedRevision: 1,
    jsonText: JSON.stringify(futureState),
  });
  assert.equal(futureImport.status, 422);
  assert.equal(futureImport.body.code, 'FUTURE_DATE_REWARD');

  const futurePut = await putJson(agent, csrf, '/api/workspace', {
    expectedRevision: 1,
    state: futureState,
  });
  assert.equal(futurePut.status, 422);
  assert.equal(futurePut.body.code, 'FUTURE_DATE_REWARD');

  const afterRejections = await agent.get('/api/workspace');
  assert.equal(afterRejections.body.revision, 1);
  assert.equal(afterRejections.body.state.forest.xp, 0);
  assert.equal(afterRejections.body.state.forest.rewardHistory.length, 0);
  assert.equal(afterRejections.body.state.namajLogs[tomorrow], undefined);
});

// ---------------------------------------------------------------------------
// 8. Server-authoritative reward idempotency across reward paths
// ---------------------------------------------------------------------------

test('workspace: reward paths are server-authoritative and idempotent (XP, Namaj, coins, achievements)', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  const initial = await agent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;

  let rev: number = initial.body.revision;

  // --- Habit completion + first achievement (claim-once) ---
  const habitCreate = await sendCommand(agent, csrf, rev, 'h-create', 'habit/save', {
    habit: habitInput(),
  });
  assert.equal(habitCreate.status, 200);
  rev = habitCreate.body.revision;
  const habitId = habitCreate.body.result.id;
  assert.equal(habitCreate.body.state.habits.length, 1);

  const habitDone = await sendCommand(agent, csrf, rev, 'h-done', 'habit/set-progress', {
    habitId,
    value: 1,
  });
  assert.equal(habitDone.status, 200);
  rev = habitDone.body.revision;
  const habitReward = habitDone.body.state.forest.rewardHistory.find(
    (r: { sourceKey: string }) => r.sourceKey === `habit-${habitId}-${todayKey}`
  );
  assert.ok(habitReward);
  assert.equal(habitReward.xp, 20);
  const firstSprout = habitDone.body.state.forest.achievements.find(
    (a: { id: string }) => a.id === 'ach-first-sprout'
  );
  assert.ok(firstSprout?.unlocked);
  assert.equal(firstSprout.xpBonus, 50);
  const achReward = habitDone.body.state.forest.rewardHistory.find(
    (r: { sourceKey: string }) => r.sourceKey === 'ach-ach-first-sprout'
  );
  assert.ok(achReward);
  assert.equal(achReward.xp, 50);
  assert.equal(habitDone.body.state.forest.xp, 70);

  // New request updating progress again must not award the habit XP or achievement twice.
  const habitAgain = await sendCommand(agent, csrf, rev, 'h-done-again', 'habit/set-progress', {
    habitId,
    value: 1,
  });
  assert.equal(habitAgain.status, 200);
  rev = habitAgain.body.revision;
  assert.equal(habitAgain.body.state.forest.xp, 70);
  assert.equal(
    habitAgain.body.state.forest.rewardHistory.filter(
      (r: { sourceKey: string }) => r.sourceKey === `habit-${habitId}-${todayKey}`
    ).length,
    1
  );

  // --- Namaj prayer reward, duplicate request replay, unmark refund, re-mark ---
  const prayerFirst = await sendCommand(agent, csrf, rev, 'prayer-1', 'prayer/toggle', {
    dateKey: todayKey,
    prayer: 'fajr',
  });
  assert.equal(prayerFirst.status, 200);
  rev = prayerFirst.body.revision;
  assert.equal(prayerFirst.body.state.forest.xp, 80);
  assert.equal(prayerFirst.body.state.namajLogs[todayKey].prayers.fajr, true);

  const prayerReplay = await sendCommand(agent, csrf, rev - 1, 'prayer-1', 'prayer/toggle', {
    dateKey: todayKey,
    prayer: 'fajr',
  });
  assert.equal(prayerReplay.status, 200);
  assert.equal(prayerReplay.body.replayed, true);
  assert.equal(prayerReplay.body.state.forest.xp, 80);

  const prayerOff = await sendCommand(agent, csrf, rev, 'prayer-off', 'prayer/toggle', {
    dateKey: todayKey,
    prayer: 'fajr',
  });
  assert.equal(prayerOff.status, 200);
  rev = prayerOff.body.revision;
  assert.equal(prayerOff.body.state.forest.xp, 70);
  assert.equal(
    prayerOff.body.state.forest.rewardHistory.some(
      (r: { sourceKey: string }) => r.sourceKey === `namaj-${todayKey}-fajr`
    ),
    false
  );

  const prayerOnAgain = await sendCommand(agent, csrf, rev, 'prayer-on-2', 'prayer/toggle', {
    dateKey: todayKey,
    prayer: 'fajr',
  });
  assert.equal(prayerOnAgain.status, 200);
  rev = prayerOnAgain.body.revision;
  assert.equal(prayerOnAgain.body.state.forest.xp, 80);
  assert.equal(
    prayerOnAgain.body.state.forest.rewardHistory.filter(
      (r: { sourceKey: string }) => r.sourceKey === `namaj-${todayKey}-fajr`
    ).length,
    1
  );

  // --- Task completion reward + reopen refund ---
  const taskCreate = await sendCommand(agent, csrf, rev, 'task-r', 'task/save', {
    task: sampleTask(todayKey, 'Reward task'),
  });
  rev = taskCreate.body.revision;
  const taskId = taskCreate.body.result.id;
  const taskDone = await sendCommand(agent, csrf, rev, 'task-r-done', 'task/toggle-complete', {
    taskId,
  });
  rev = taskDone.body.revision;
  assert.equal(taskDone.body.state.forest.xp, 95);
  const taskReopen = await sendCommand(agent, csrf, rev, 'task-r-reopen', 'task/toggle-complete', {
    taskId,
  });
  rev = taskReopen.body.revision;
  assert.equal(taskReopen.body.state.forest.xp, 80);

  // --- Workout claim-once per date + type ---
  const workout1 = await sendCommand(agent, csrf, rev, 'wo-1', 'workout/add', {
    entry: { date: todayKey, type: 'Walking', durationMinutes: 30 },
  });
  rev = workout1.body.revision;
  assert.equal(workout1.body.state.forest.xp, 100);
  const workout2 = await sendCommand(agent, csrf, rev, 'wo-2', 'workout/add', {
    entry: { date: todayKey, type: 'Walking', durationMinutes: 45 },
  });
  rev = workout2.body.revision;
  assert.equal(workout2.body.state.workouts.length, 2);
  assert.equal(workout2.body.state.forest.xp, 100, 'same-day workout type cannot pay twice');

  // --- Journal reward once per date ---
  const journal1 = await sendCommand(agent, csrf, rev, 'j-1', 'journal/save', {
    entry: {
      date: todayKey,
      title: 'Evening',
      mood: 'good',
      energy: 3,
      goodThings: ['', '', ''],
      body: 'Reflection',
      tags: [],
    },
  });
  rev = journal1.body.revision;
  assert.equal(journal1.body.state.forest.xp, 120);
  const journal2 = await sendCommand(agent, csrf, rev, 'j-2', 'journal/save', {
    entry: {
      date: todayKey,
      title: 'Evening 2',
      mood: 'good',
      energy: 3,
      goodThings: ['', '', ''],
      body: 'Second reflection same date',
      tags: [],
    },
  });
  rev = journal2.body.revision;
  assert.equal(journal2.body.state.forest.xp, 120, 'journal XP is once per date');

  // --- Focus quick sessions are legitimately repeatable but retries are not ---
  const focus1 = await sendCommand(agent, csrf, rev, 'focus-1', 'focus/log-quick');
  rev = focus1.body.revision;
  assert.equal(focus1.body.state.forest.xp, 145);
  const focusReplay = await sendCommand(agent, csrf, rev - 1, 'focus-1', 'focus/log-quick');
  assert.equal(focusReplay.body.replayed, true);
  assert.equal(focusReplay.body.state.forest.xp, 145);
  const focus2 = await sendCommand(agent, csrf, rev, 'focus-2', 'focus/log-quick');
  rev = focus2.body.revision;
  assert.equal(focus2.body.state.forest.xp, 170);

  // --- Activity Target manual log drives Profile XP + Garden Coin claim-once ---
  const beforeActivity = focus2.body.state;
  assert.equal(beforeActivity.garden.coins, 75);
  const manualLog = await sendCommand(agent, csrf, rev, 'manual-walk', 'activity/add-manual-log', {
    activityId: 'act-walking',
    dateKey: todayKey,
    durationMinutes: 60,
  });
  assert.equal(manualLog.status, 200);
  rev = manualLog.body.revision;
  const afterActivity = manualLog.body.state;
  assert.equal(afterActivity.garden.coins, 90, 'walking target awards +15 Garden Coins');
  const walkingReward = afterActivity.forest.rewardHistory.find(
    (r: { sourceKey: string }) => r.sourceKey === `act-xp-act-walking-${todayKey}`
  );
  assert.ok(walkingReward, 'walking target awards Profile XP');
  assert.equal(afterActivity.forest.xp, 170 + walkingReward.xp);
  assert.equal(afterActivity.garden.claimedRewardKeys[`coin-act-act-walking-${todayKey}`] !== undefined, true);
  assert.equal(
    afterActivity.garden.transactions.filter(
      (tx: { kind: string; sourceKey?: string }) =>
        tx.kind === 'activity_reward' && tx.sourceKey === `coin-act-act-walking-${todayKey}`
    ).length,
    1
  );

  // Reconcile must be idempotent: no extra XP, coins, or transactions.
  const reconcile1 = await postJson(agent, csrf, '/api/workspace/reconcile', {
    requestId: 'rec-idem-1',
    expectedRevision: rev,
  });
  assert.equal(reconcile1.status, 200);
  rev = reconcile1.body.revision;
  assert.equal(reconcile1.body.state.forest.xp, afterActivity.forest.xp);
  assert.equal(reconcile1.body.state.garden.coins, 90);
  assert.equal(reconcile1.body.result.coinsAwarded, 0);
  assert.equal(reconcile1.body.result.profileXpDelta, 0);

  const reconcile2 = await postJson(agent, csrf, '/api/workspace/reconcile', {
    requestId: 'rec-idem-2',
    expectedRevision: rev,
  });
  assert.equal(reconcile2.status, 200);
  assert.equal(reconcile2.body.changed, false);
  assert.equal(reconcile2.body.revision, rev);
  assert.equal(reconcile2.body.state.forest.xp, afterActivity.forest.xp);
  assert.equal(reconcile2.body.state.garden.coins, 90);

  // Achievement count/reward unlocked once only.
  assert.equal(
    reconcile2.body.state.forest.rewardHistory.filter(
      (r: { sourceKey: string }) => r.sourceKey === 'ach-ach-first-sprout'
    ).length,
    1
  );
});

// ---------------------------------------------------------------------------
// 9. Garden transactions and claim-once rules
// ---------------------------------------------------------------------------

test('workspace: Garden purchases, refunds, protected landmarks, quests, and claims are transactional', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  const initial = await agent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;
  let rev: number = initial.body.revision;

  // Purchase seed (20 Coins), zero Garden/Profile XP.
  const buy = await sendCommand(agent, csrf, rev, 'g-buy', 'garden/purchase', {
    itemId: 'seed-daisy',
    quantity: 1,
  });
  assert.equal(buy.status, 200);
  rev = buy.body.revision;
  assert.equal(buy.body.state.garden.coins, 55);
  assert.equal(buy.body.state.garden.inventory['seed-daisy'], 1);
  assert.equal(buy.body.state.garden.xp, 0);
  assert.equal(buy.body.state.forest.xp, 0);
  assert.equal(buy.body.state.garden.transactions.length, 1);
  assert.equal(buy.body.state.garden.transactions[0].id, 'gtx-buy-g-buy');
  assert.equal(buy.body.state.garden.transactions[0].amount, -20);

  // Insufficient funds / duplicate claim is a business rejection: changed=false, no state mutation.
  const tooMany = await sendCommand(agent, csrf, rev, 'g-buy-toomany', 'garden/purchase', {
    itemId: 'seed-daisy',
    quantity: 10,
  });
  assert.equal(tooMany.status, 200);
  assert.equal(tooMany.body.changed, false);
  assert.equal(tooMany.body.result.ok, false);
  assert.equal(tooMany.body.state.garden.coins, 55);

  // Plant at a free starter tile; inventory decreases and crop is recorded with deterministic id.
  const plant = await sendCommand(agent, csrf, rev, 'g-plant', 'garden/plant', {
    itemId: 'seed-daisy',
    originX: 16,
    originY: 16,
  });
  assert.equal(plant.status, 200);
  rev = plant.body.revision;
  assert.equal(plant.body.state.garden.inventory['seed-daisy'], undefined);
  assert.equal(plant.body.state.garden.plantedCrops.length, 5);
  assert.ok(plant.body.state.garden.plantedCrops.some((c: { id: string }) => c.id === 'crop-g-plant'));

  // Claim daily placement quest once (+15 Coins, +15 Garden XP, transaction recorded).
  const quest = await sendCommand(agent, csrf, rev, 'g-quest', 'garden/claim-quest', {
    questId: 'dq-place',
  });
  assert.equal(quest.status, 200);
  rev = quest.body.revision;
  assert.equal(quest.body.result.ok, true);
  const coinsAfterQuest: number = quest.body.state.garden.coins;
  const gardenXpAfterQuest: number = quest.body.state.garden.xp;
  assert.equal(coinsAfterQuest, 70);
  assert.ok(gardenXpAfterQuest >= 15);
  const claimKey = `dq-place::${todayKey}`;
  assert.ok(quest.body.state.garden.claimedQuestKeys[claimKey]);
  assert.equal(
    quest.body.state.garden.transactions.filter(
      (tx: { kind: string; sourceKey?: string }) =>
        tx.kind === 'quest_reward' && tx.sourceKey === claimKey
    ).length,
    1
  );

  // Claiming again with a new requestId is rejected and pays nothing.
  const questAgain = await sendCommand(agent, csrf, rev, 'g-quest-again', 'garden/claim-quest', {
    questId: 'dq-place',
  });
  assert.equal(questAgain.status, 200);
  assert.equal(questAgain.body.changed, false);
  assert.equal(questAgain.body.result.ok, false);
  assert.equal(questAgain.body.state.garden.coins, coinsAfterQuest);
  assert.equal(questAgain.body.state.garden.xp, gardenXpAfterQuest);

  // Protected starter landmarks cannot be picked up.
  const pickupProtected = await sendCommand(agent, csrf, rev, 'g-pickup-protected', 'garden/pickup', {
    objectId: 'starter-cottage',
  });
  assert.equal(pickupProtected.status, 200);
  assert.equal(pickupProtected.body.changed, false);
  assert.equal(pickupProtected.body.result.ok, false);
  assert.ok(
    pickupProtected.body.state.garden.placedObjects.some(
      (o: { id: string; protected?: boolean }) => o.id === 'starter-cottage' && o.protected
    )
  );

  // Refund an unplaced item: 60% back and recorded transaction.
  const buyTulip = await sendCommand(agent, csrf, rev, 'g-buy-tulip', 'garden/purchase', {
    itemId: 'seed-tulip',
    quantity: 1,
  });
  rev = buyTulip.body.revision;
  assert.equal(buyTulip.body.state.garden.coins, 35);
  const refund = await sendCommand(agent, csrf, rev, 'g-refund', 'garden/refund', {
    itemId: 'seed-tulip',
    quantity: 1,
  });
  assert.equal(refund.status, 200);
  rev = refund.body.revision;
  assert.equal(refund.body.state.garden.inventory['seed-tulip'], undefined);
  assert.equal(refund.body.state.garden.coins, 56); // 35 + floor(35 * 0.6)
  assert.equal(refund.body.state.garden.transactions[0].kind, 'refund');
  assert.equal(refund.body.state.garden.transactions[0].amount, 21);

  // Refunding again cannot mint coins.
  const refundAgain = await sendCommand(agent, csrf, rev, 'g-refund-again', 'garden/refund', {
    itemId: 'seed-tulip',
    quantity: 1,
  });
  assert.equal(refundAgain.status, 200);
  assert.equal(refundAgain.body.changed, false);
  assert.equal(refundAgain.body.result.ok, false);
  assert.equal(refundAgain.body.state.garden.coins, 56);
});

// ---------------------------------------------------------------------------
// 10. Reconcile endpoint
// ---------------------------------------------------------------------------

test('workspace: reconcile endpoint reconciles clean state once and replays duplicate requests', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  const initial = await agent.get('/api/workspace');

  const rec = await postJson(agent, csrf, '/api/workspace/reconcile', {
    requestId: 'rec-clean-1',
    expectedRevision: initial.body.revision,
    announceBlockedCap: true,
  });
  assert.equal(rec.status, 200);
  const rev: number = rec.body.revision;
  assert.equal(rec.body.result.coinsAwarded, 0);
  assert.equal(rec.body.result.profileXpDelta, 0);
  assert.equal(rec.body.state.forest.xp, 0);
  assert.equal(rec.body.state.garden.coins, 75);
  assert.equal(rec.body.state.garden.xp, 0);
  // Baseline starter crops legitimately unlock First Sprout (no XP, no fake history).
  assert.ok(rec.body.state.garden.unlockedAchievements['gach-first-sprout']);
  assert.equal(rec.body.state.forest.rewardHistory.length, 0);

  const replay = await postJson(agent, csrf, '/api/workspace/reconcile', {
    requestId: 'rec-clean-1',
    expectedRevision: initial.body.revision,
    announceBlockedCap: true,
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.revision, rev);

  const second = await postJson(agent, csrf, '/api/workspace/reconcile', {
    requestId: 'rec-clean-2',
    expectedRevision: rev,
  });
  assert.equal(second.status, 200);
  assert.equal(second.body.changed, false);
  assert.equal(second.body.revision, rev);
  assert.equal(second.body.result.coinsAwarded, 0);
  assert.equal(second.body.state.garden.coins, 75);
});

// ---------------------------------------------------------------------------
// 11. Import
// ---------------------------------------------------------------------------

test('workspace: import validates backups, rejects malformed data, and restores valid snapshots', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  const initial = await agent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;
  let rev: number = initial.body.revision;

  const invalidJson = await postJson(agent, csrf, '/api/workspace/import', {
    requestId: 'imp-bad-json',
    expectedRevision: rev,
    jsonText: '{"broken"',
  });
  assert.equal(invalidJson.status, 400);
  assert.equal(invalidJson.body.code, 'INVALID_IMPORT');

  const invalidShape = await postJson(agent, csrf, '/api/workspace/import', {
    requestId: 'imp-bad-shape',
    expectedRevision: rev,
    jsonText: JSON.stringify({ version: 999, foo: 'bar' }),
  });
  assert.equal(invalidShape.status, 422);
  assert.equal(invalidShape.body.code, 'IMPORT_VALIDATION_FAILED');

  // Valid backup derived from a clean workspace with some user data.
  const importState = JSON.parse(JSON.stringify(initial.body.state));
  importState.settings.name = 'Imported Keeper';
  importState.tasks = [
    {
      id: 'imp-task',
      ...sampleTask(todayKey, 'Imported task'),
    },
  ];
  const jsonText = JSON.stringify(importState);

  const imported = await postJson(agent, csrf, '/api/workspace/import', {
    requestId: 'imp-good',
    expectedRevision: rev,
    jsonText,
  });
  assert.equal(imported.status, 200);
  rev = imported.body.revision;
  assert.equal(imported.body.result.ok, true);
  assert.equal(imported.body.result.stats.tasks, 1);
  assert.equal(imported.body.state.settings.name, 'Imported Keeper');
  assert.equal(imported.body.state.tasks.length, 1);
  assert.equal(imported.body.state.forest.xp, 0);

  const reloaded = await agent.get('/api/workspace');
  assert.equal(reloaded.body.revision, rev);
  assert.equal(reloaded.body.state.settings.name, 'Imported Keeper');

  const replay = await postJson(agent, csrf, '/api/workspace/import', {
    requestId: 'imp-good',
    expectedRevision: rev - 1,
    jsonText,
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.revision, rev);
});

// ---------------------------------------------------------------------------
// 12. PUT snapshot + reset
// ---------------------------------------------------------------------------

test('workspace: PUT snapshot replaces state with CAS and reset returns to a clean workspace', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const csrf = await setupOwner(agent);
  const initial = await agent.get('/api/workspace');
  const todayKey: string = initial.body.todayKey;
  let rev: number = initial.body.revision;

  const putState = JSON.parse(JSON.stringify(initial.body.state));
  putState.settings.name = 'Snapshot Keeper';
  const putRes = await putJson(agent, csrf, '/api/workspace', {
    expectedRevision: rev,
    state: putState,
  });
  assert.equal(putRes.status, 200);
  rev = putRes.body.revision;
  assert.equal(putRes.body.state.settings.name, 'Snapshot Keeper');

  const stalePut = await putJson(agent, csrf, '/api/workspace', {
    expectedRevision: rev - 1,
    state: putState,
  });
  assert.equal(stalePut.status, 409);
  assert.equal(stalePut.body.code, 'WORKSPACE_CONFLICT');
  assert.equal(stalePut.body.revision, rev);
  assert.equal(stalePut.body.state.settings.name, 'Snapshot Keeper');

  // Seed some work then reset cleanly.
  const taskRes = await sendCommand(agent, csrf, rev, 'pre-reset-task', 'task/save', {
    task: sampleTask(todayKey, 'Will be reset'),
  });
  rev = taskRes.body.revision;
  assert.equal(taskRes.body.state.tasks.length, 1);

  const resetRes = await postJson(agent, csrf, '/api/workspace/reset', {
    requestId: 'reset-1',
    expectedRevision: rev,
  });
  assert.equal(resetRes.status, 200);
  rev = resetRes.body.revision;
  const resetState = resetRes.body.state;
  assert.equal(resetState.settings.name, '');
  assert.equal(resetState.tasks.length, 0);
  assert.equal(resetState.forest.xp, 0);
  assert.equal(resetState.forest.rewardHistory.length, 0);
  assert.equal(resetState.garden.coins, 75);
  assert.equal(resetState.garden.xp, 0);
  assert.equal(resetState.garden.transactions.length, 0);
  assert.equal(resetState.activityTargets.length, 5);

  const resetReplay = await postJson(agent, csrf, '/api/workspace/reset', {
    requestId: 'reset-1',
    expectedRevision: rev - 1,
  });
  assert.equal(resetReplay.status, 200);
  assert.equal(resetReplay.body.replayed, true);
  assert.equal(resetReplay.body.revision, rev);

  const staleReset = await postJson(agent, csrf, '/api/workspace/reset', {
    requestId: 'reset-stale',
    expectedRevision: rev - 1,
  });
  assert.equal(staleReset.status, 409);
  assert.equal(staleReset.body.code, 'WORKSPACE_CONFLICT');

  const final = await agent.get('/api/workspace');
  assert.equal(final.body.revision, rev);
  assert.equal(final.body.state.tasks.length, 0);
});

// ---------------------------------------------------------------------------
// 13. Server-time authority + Garden maturity/collect
// ---------------------------------------------------------------------------

test('workspace service: fixed server time drives todayKey and Garden maturity rewards are claim-once', async () => {
  const t0 = Date.UTC(2027, 2, 15, 12, 0, 0); // 2027-03-15 in server local time for typical zones
  const todayKey = getLocalDateKey(new Date(t0));
  const tomorrow = offsetDateKey(1, new Date(t0));

  const snapshot = await getWorkspaceSnapshot('time-owner', t0);
  assert.equal(snapshot.todayKey, todayKey);
  assert.equal(snapshot.revision, 1);

  const future = await applyWorkspaceCommandRequest(
    'time-owner',
    {
      requestId: 'fixed-future',
      expectedRevision: 1,
      command: { type: 'prayer/toggle', payload: { dateKey: tomorrow, prayer: 'fajr' } },
    },
    t0
  );
  assert.equal(future.kind, 'rejected');
  if (future.kind === 'rejected') {
    assert.equal(future.status, 422);
    assert.equal(future.code, 'FUTURE_DATE_REWARD');
  }

  const allowed = await applyWorkspaceCommandRequest(
    'time-owner',
    {
      requestId: 'fixed-today',
      expectedRevision: 1,
      command: { type: 'prayer/toggle', payload: { dateKey: todayKey, prayer: 'fajr' } },
    },
    t0
  );
  assert.equal(allowed.kind, 'ok');
  if (allowed.kind === 'ok') {
    assert.equal(allowed.snapshot.revision, 2);
    assert.equal(allowed.snapshot.state.forest.xp, 10);
  }

  // 25 hours later the starter daisies are mature; reconciliation grants first-maturity XP once.
  const t1 = t0 + 25 * 60 * 60 * 1000;
  const rec1 = await reconcileWorkspaceRequest(
    'time-owner',
    { requestId: 'fixed-mature-1', expectedRevision: 2 },
    t1
  );
  assert.equal(rec1.kind, 'ok');
  if (rec1.kind !== 'ok') return;
  const gardenXpAfterMaturity: number = rec1.snapshot.state.garden.xp;
  assert.ok(gardenXpAfterMaturity > 0);
  assert.ok(rec1.snapshot.state.garden.unlockedAchievements['gach-first-bloom']);
  const revisionAfterMaturity = rec1.snapshot.revision;

  // Collecting a mature crop adds no XP/coins and cannot be repeated.
  const collect1 = await applyWorkspaceCommandRequest(
    'time-owner',
    {
      requestId: 'collect-1',
      expectedRevision: revisionAfterMaturity,
      command: { type: 'garden/collect', payload: { cropId: 'starter-daisy-1' } },
    },
    t1
  );
  assert.equal(collect1.kind, 'ok');
  if (collect1.kind !== 'ok') return;
  assert.equal(collect1.changed, true);
  assert.equal(collect1.snapshot.state.garden.xp, gardenXpAfterMaturity);
  assert.equal(collect1.snapshot.state.garden.coins, 75);

  const collect2 = await applyWorkspaceCommandRequest(
    'time-owner',
    {
      requestId: 'collect-2',
      expectedRevision: collect1.snapshot.revision,
      command: { type: 'garden/collect', payload: { cropId: 'starter-daisy-1' } },
    },
    t1
  );
  assert.equal(collect2.kind, 'ok');
  if (collect2.kind === 'ok') {
    assert.equal(collect2.changed, false);
    assert.equal(collect2.result && (collect2.result as { ok?: boolean }).ok, false);
  }

  const rec2 = await reconcileWorkspaceRequest(
    'time-owner',
    {
      requestId: 'fixed-mature-2',
      expectedRevision: collect1.snapshot.revision,
    },
    t1
  );
  assert.equal(rec2.kind, 'ok');
  if (rec2.kind === 'ok') {
    assert.equal(rec2.changed, false);
    assert.equal(rec2.snapshot.state.garden.xp, gardenXpAfterMaturity);
    assert.equal(rec2.snapshot.state.forest.xp, 10);
  }
});

// Keep config loader imported/covered alongside tests.
test('workspace test harness: loadConfig accepts test configuration', () => {
  const config = loadConfig({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/hakku_mari_test',
    OWNER_SETUP_SECRET: SETUP_SECRET,
  });
  assert.equal(config.nodeEnv, 'test');
});
