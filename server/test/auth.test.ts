import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig, type ServerConfig } from '../src/config.js';
import { connectDatabase, disconnectDatabase } from '../src/db.js';
import { OwnerModel } from '../src/models/Owner.js';
import { SessionModel } from '../src/models/Session.js';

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
  // Explicitly use TEST_MONGODB_URI only — never production MONGODB_URI.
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
  await Promise.all([OwnerModel.deleteMany({}), SessionModel.deleteMany({})]);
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
    authRateLimitMax: 100,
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

function readCookieHeader(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  return getSetCookies(res).find((header) => header.startsWith(`${name}=`));
}

async function createOwnerViaApi(agent: ReturnType<typeof request.agent>) {
  const setupRes = await agent
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, username: 'owner', password: OWNER_PASSWORD });
  assert.equal(setupRes.status, 201, `setup failed: ${JSON.stringify(setupRes.body)}`);
  return setupRes;
}

test('config: MONGODB_URI and OWNER_SETUP_SECRET are required and production defaults cookies to Secure', () => {
  assert.throws(
    () => loadConfig({ NODE_ENV: 'test', MONGODB_URI: 'mongodb://127.0.0.1:27017/test' }),
    /OWNER_SETUP_SECRET/
  );
  assert.throws(
    () => loadConfig({ NODE_ENV: 'test', OWNER_SETUP_SECRET: SETUP_SECRET }),
    /MONGODB_URI/
  );
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'test',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        OWNER_SETUP_SECRET: 'replace-with-a-long-random-setup-secret',
      }),
    /placeholder/
  );

  const production = loadConfig({
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/hakku_mari',
    OWNER_SETUP_SECRET: SETUP_SECRET,
    CORS_ORIGINS: 'https://app.example.com',
  });
  assert.equal(production.cookieSecure, true);
  assert.deepEqual(production.allowedOrigins, ['https://app.example.com']);

  const development = loadConfig({
    NODE_ENV: 'development',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/hakku_mari',
    OWNER_SETUP_SECRET: SETUP_SECRET,
  });
  assert.equal(development.cookieSecure, false);

  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/hakku_mari',
        OWNER_SETUP_SECRET: SETUP_SECRET,
        TRUST_PROXY: 'true',
      }),
    /TRUST_PROXY/
  );
  assert.equal(
    loadConfig({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/hakku_mari',
      OWNER_SETUP_SECRET: SETUP_SECRET,
      TRUST_PROXY: '1',
    }).trustProxy,
    1
  );
});

test('database indexes: session TTL + unique token hash exist for expiry and session isolation', async () => {
  const indexes = await SessionModel.collection.indexes();
  assert.ok(
    indexes.some(
      (index) => index.key.tokenHash === 1 && index.unique === true
    ),
    'session tokenHash must have a unique index'
  );
  assert.ok(
    indexes.some(
      (index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0
    ),
    'sessions must have a TTL index on expiresAt'
  );
});

test('auth: status, required setup secret, Argon2id hash, hashed session token, and cookie flags', async () => {
  const app = makeApp();
  const agent = request.agent(app);

  const beforeStatus = await agent.get('/api/auth/status');
  assert.equal(beforeStatus.status, 200);
  assert.deepEqual(beforeStatus.body, { setupRequired: true, authenticated: false, user: null });

  const meBefore = await agent.get('/api/auth/me');
  assert.equal(meBefore.status, 401);

  const missingSecret = await agent
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ password: OWNER_PASSWORD });
  assert.equal(missingSecret.status, 400);

  const wrongSecret = await agent
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: 'wrong-secret-value', password: OWNER_PASSWORD });
  assert.equal(wrongSecret.status, 403);
  assert.equal(await OwnerModel.countDocuments({}), 0);

  const setupRes = await agent
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, username: 'Owner', password: OWNER_PASSWORD });
  assert.equal(setupRes.status, 201);
  assert.equal(setupRes.body.user.username, 'owner');
  assert.equal(setupRes.body.user.id, 'owner');
  assert.equal('passwordHash' in setupRes.body.user, false);

  const sessionCookie = readCookieHeader(setupRes, 'hakku_session');
  const csrfCookie = readCookieHeader(setupRes, 'hakku_csrf');
  assert.ok(sessionCookie);
  assert.ok(csrfCookie);
  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /SameSite=Strict/i);
  assert.match(sessionCookie, /Path=\//i);
  assert.doesNotMatch(sessionCookie, /Secure/i);
  assert.doesNotMatch(csrfCookie, /HttpOnly/i);
  assert.match(csrfCookie, /SameSite=Strict/i);

  const sessionToken = readCookieValue(setupRes, 'hakku_session');
  assert.ok(sessionToken);
  assert.ok(sessionToken.length >= 43);

  const owner = await OwnerModel.findById('owner').select('+passwordHash').lean();
  assert.ok(owner);
  assert.match(owner.passwordHash, /^\$argon2id\$/);
  assert.notEqual(owner.passwordHash, OWNER_PASSWORD);
  assert.equal(owner.username, 'owner');

  const storedSessions = await SessionModel.find({}).lean();
  assert.equal(storedSessions.length, 1);
  assert.equal(storedSessions[0].tokenHash, createHash('sha256').update(sessionToken).digest('hex'));
  assert.notEqual(storedSessions[0].tokenHash, sessionToken);

  const meAfter = await agent.get('/api/auth/me');
  assert.equal(meAfter.status, 200);
  assert.equal(meAfter.body.user.username, 'owner');

  const statusAfter = await agent.get('/api/auth/status');
  assert.equal(statusAfter.status, 200);
  assert.equal(statusAfter.body.setupRequired, false);
  assert.equal(statusAfter.body.authenticated, true);
  assert.equal(statusAfter.body.user.username, 'owner');

  const secondSetup = await agent
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, username: 'intruder', password: 'another-long-password-2027' });
  assert.equal(secondSetup.status, 409);
  assert.equal(await OwnerModel.countDocuments({}), 1);
});

test('auth: Secure cookie flag is emitted when configured for production', async () => {
  const app = makeApp({ cookieSecure: true });
  const setupRes = await request(app)
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, password: OWNER_PASSWORD });
  assert.equal(setupRes.status, 201);
  assert.match(readCookieHeader(setupRes, 'hakku_session') ?? '', /Secure/i);
  assert.match(readCookieHeader(setupRes, 'hakku_csrf') ?? '', /Secure/i);
});

test('auth: concurrent first-owner setup creates exactly one owner and one session', async () => {
  const app = makeApp({ authRateLimitMax: 1000 });
  const attempts = Array.from({ length: 6 }, (_, i) =>
    request(app)
      .post('/api/auth/setup')
      .set('Origin', ALLOWED_ORIGIN)
      .send({
        setupSecret: SETUP_SECRET,
        username: i === 0 ? 'owner' : `racer${i}`,
        password: `race-password-${i}-long-enough`,
      })
  );

  const responses = await Promise.all(attempts);
  const statuses = responses.map((res) => res.status).sort((a, b) => a - b);
  assert.equal(statuses.filter((status) => status === 201).length, 1);
  assert.equal(statuses.filter((status) => status === 409).length, 5);
  assert.equal(await OwnerModel.countDocuments({}), 1);
  assert.equal(await SessionModel.countDocuments({}), 1);

  const closedAgain = await request(app)
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, password: OWNER_PASSWORD });
  assert.equal(closedAgain.status, 409);
  assert.equal(await OwnerModel.countDocuments({}), 1);
});

test('auth: login generic errors, logout CSRF requirement, session revocation, and omitted username', async () => {
  const app = makeApp();
  const ownerAgent = request.agent(app);
  await createOwnerViaApi(ownerAgent);

  const loginAgent = request.agent(app);
  const wrongPassword = await loginAgent
    .post('/api/auth/login')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ username: 'owner', password: 'definitely-wrong-password' });
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(wrongPassword.body, { error: 'Invalid credentials.' });

  const wrongUsername = await loginAgent
    .post('/api/auth/login')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ username: 'someone-else', password: OWNER_PASSWORD });
  assert.equal(wrongUsername.status, 401);
  assert.deepEqual(wrongUsername.body, wrongPassword.body);

  const loginRes = await loginAgent
    .post('/api/auth/login')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ username: 'owner', password: OWNER_PASSWORD });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.body.user.username, 'owner');
  assert.equal('passwordHash' in loginRes.body.user, false);
  assert.equal(await SessionModel.countDocuments({}), 2);

  const csrfToken = readCookieValue(loginRes, 'hakku_csrf');
  const sessionToken = readCookieValue(loginRes, 'hakku_session');
  assert.ok(csrfToken);
  assert.ok(sessionToken);

  const me = await loginAgent.get('/api/auth/me');
  assert.equal(me.status, 200);

  const logoutNoCsrf = await loginAgent
    .post('/api/auth/logout')
    .set('Origin', ALLOWED_ORIGIN);
  assert.equal(logoutNoCsrf.status, 403);
  assert.equal((await loginAgent.get('/api/auth/me')).status, 200);

  const logoutWrongCsrf = await loginAgent
    .post('/api/auth/logout')
    .set('Origin', ALLOWED_ORIGIN)
    .set('X-CSRF-Token', 'not-the-right-token-value-000000000000000000000');
  assert.equal(logoutWrongCsrf.status, 403);

  const logoutRes = await loginAgent
    .post('/api/auth/logout')
    .set('Origin', ALLOWED_ORIGIN)
    .set('X-CSRF-Token', csrfToken);
  assert.equal(logoutRes.status, 204);
  assert.equal(await SessionModel.countDocuments({}), 1);

  // The revoked raw token cannot be replayed even if copied before logout.
  const replay = await request(app)
    .get('/api/auth/me')
    .set('Cookie', `hakku_session=${sessionToken}`);
  assert.equal(replay.status, 401);

  // The original setup session remains valid.
  assert.equal((await ownerAgent.get('/api/auth/me')).status, 200);

  // Username may be omitted for the single-owner login flow.
  const omittedUsernameAgent = request.agent(app);
  const omittedLogin = await omittedUsernameAgent
    .post('/api/auth/login')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ password: OWNER_PASSWORD });
  assert.equal(omittedLogin.status, 200);
  assert.equal((await omittedUsernameAgent.get('/api/auth/me')).status, 200);
});

test('auth: expired session is rejected even before MongoDB TTL cleanup runs', async () => {
  const app = makeApp();
  const agent = request.agent(app);
  const loginRes = await agent
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, password: OWNER_PASSWORD });
  assert.equal(loginRes.status, 201);

  const sessionToken = readCookieValue(loginRes, 'hakku_session');
  assert.ok(sessionToken);
  const tokenHash = createHash('sha256').update(sessionToken).digest('hex');

  const update = await SessionModel.updateOne(
    { tokenHash },
    { $set: { expiresAt: new Date(Date.now() - 60_000) } }
  );
  assert.equal(update.modifiedCount, 1);

  const expiredMe = await request(app)
    .get('/api/auth/me')
    .set('Cookie', `hakku_session=${sessionToken}`);
  assert.equal(expiredMe.status, 401);

  const expiredStatus = await request(app)
    .get('/api/auth/status')
    .set('Cookie', `hakku_session=${sessionToken}`);
  assert.equal(expiredStatus.status, 200);
  assert.equal(expiredStatus.body.authenticated, false);
});

test('security: Origin check blocks missing/foreign origins and CSRF protects logout', async () => {
  const app = makeApp();

  const noOriginSetup = await request(app)
    .post('/api/auth/setup')
    .send({ setupSecret: SETUP_SECRET, password: OWNER_PASSWORD });
  assert.equal(noOriginSetup.status, 403);
  assert.equal(noOriginSetup.body.error, 'Origin check failed.');
  assert.equal(await OwnerModel.countDocuments({}), 0);

  const foreignOriginSetup = await request(app)
    .post('/api/auth/setup')
    .set('Origin', 'https://evil.example.com')
    .send({ setupSecret: SETUP_SECRET, password: OWNER_PASSWORD });
  assert.equal(foreignOriginSetup.status, 403);
  assert.equal(await OwnerModel.countDocuments({}), 0);

  const agent = request.agent(app);
  const setupRes = await agent
    .post('/api/auth/setup')
    .set('Origin', ALLOWED_ORIGIN)
    .send({ setupSecret: SETUP_SECRET, password: OWNER_PASSWORD });
  assert.equal(setupRes.status, 201);
  const csrfToken = readCookieValue(setupRes, 'hakku_csrf');
  assert.ok(csrfToken);

  const foreignLogout = await agent
    .post('/api/auth/logout')
    .set('Origin', 'https://evil.example.com')
    .set('X-CSRF-Token', csrfToken);
  assert.equal(foreignLogout.status, 403);
  assert.equal((await agent.get('/api/auth/me')).status, 200);

  const malformedJson = await request(app)
    .post('/api/auth/login')
    .set('Origin', ALLOWED_ORIGIN)
    .set('Content-Type', 'application/json')
    .send('{"broken"');
  assert.equal(malformedJson.status, 400);
  assert.equal(malformedJson.body.error, 'Invalid JSON request body.');
  assert.equal('stack' in malformedJson.body, false);

  const health = await request(app).get('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');
  assert.equal(health.headers['x-powered-by'], undefined);
  assert.ok(health.headers['x-content-type-options']);
});

test('security: auth login rate limiting returns 429 after configured attempts', async () => {
  const app = makeApp({ authRateLimitMax: 3 });
  const agent = request.agent(app);
  await createOwnerViaApi(agent);

  const attempt = () =>
    request(app)
      .post('/api/auth/login')
      .set('Origin', ALLOWED_ORIGIN)
      .send({ username: 'owner', password: 'wrong-password-attempt' });

  assert.equal((await attempt()).status, 401);
  assert.equal((await attempt()).status, 401);
  assert.equal((await attempt()).status, 401);
  const limited = await attempt();
  assert.equal(limited.status, 429);
  assert.match(limited.body.error, /Too many authentication attempts/i);
});
