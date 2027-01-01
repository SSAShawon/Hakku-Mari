# DAY OF HAKKU MARI — API Server (Phase B + C)

Backend-only package containing the MongoDB connection, single-owner authentication,
opaque sessions, CSRF/Origin protection, rate limiting, and the owner-scoped cloud
workspace API. The frontend authenticates against this server and loads/saves the
owner's workspace through the workspace endpoints. Demo-data removal and local-data
migration are later phases and are not implemented here.

## Requirements

- Node.js 20+ (tested on Node 24)
- MongoDB 7+ (local instance or MongoDB Atlas)

## Local Setup

```powershell
cd server
npm install
Copy-Item .env.example .env
```

Generate a strong setup secret and place it in `server/.env`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Required variables (see `.env.example` for all options):

| Variable | Notes |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string. Required. |
| `OWNER_SETUP_SECRET` | Required for first-owner setup only. Use 32+ random characters. Never expose as a `VITE_*` variable. |
| `CORS_ORIGINS` | Comma-separated exact frontend origins (default `http://localhost:3000`). |
| `COOKIE_SECURE` | Defaults to `true` in production and `false` in development. |
| `TRUST_PROXY` | `false` (default) or a positive integer hop count. `true` is rejected. |

Start the API server (loads `server/.env` when run from `server/` or the repo root):

```powershell
npm run dev      # tsx watch
npm run build    # bundle to server/dist/src/server.js
npm start        # node dist/src/server.js
```

The production build bundles the shared pure domain modules from the repository root
(`src/services/*`, `src/types/*`) so server reward calculations and the browser use
the exact same code.

## First-Owner Setup

Setup is only possible while no owner exists and requires `OWNER_SETUP_SECRET`.
After the first owner is created, setup permanently returns `409`. Concurrent setup
requests are serialized by a unique singleton `_id` (`owner`), so only one owner can
ever be created.

```powershell
$body = @{
  setupSecret = "<OWNER_SETUP_SECRET>"
  username    = "owner"                # optional; defaults to "owner"
  password    = "<12+ character password>"
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/auth/setup `
  -ContentType 'application/json' -Headers @{ Origin = 'http://localhost:3000' } -Body $body
```

Every unsafe request (`POST`, `PUT`, `PATCH`, `DELETE`) must include an allowed
`Origin` header (or a same-origin `Referer`). The browser frontend must read the
non-HttpOnly `hakku_csrf` cookie and echo it in the `X-CSRF-Token` header on
authenticated state-changing requests.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Database connectivity status (`200` / `503`). |
| `GET` | `/api/auth/status` | Public | Returns `setupRequired`, `authenticated`, `user`. |
| `POST` | `/api/auth/setup` | Setup secret | Creates the single owner and signs them in. |
| `POST` | `/api/auth/login` | Public + rate limit | Verifies credentials and creates a session. Generic `Invalid credentials.` on failure. |
| `POST` | `/api/auth/logout` | Session + CSRF | Revokes the current session and clears cookies. |
| `GET` | `/api/auth/me` | Session | Returns the authenticated owner. |
| `GET` | `/api/workspace` | Session | Returns `{ revision, state, todayKey, updatedAt }`. Creates a clean empty workspace for the owner on first access. |
| `POST` | `/api/workspace/commands` | Session + CSRF | Applies one shared-reducer command (`requestId`, `expectedRevision`, `command`) with CAS and idempotent receipts. |
| `POST` | `/api/workspace/reconcile` | Session + CSRF | Runs server-authoritative reward reconciliation (activity XP, achievements, Garden Coins, Garden progression) against server date. |
| `POST` | `/api/workspace/reset` | Session + CSRF | Resets the owner's workspace to a clean empty workspace. |
| `POST` | `/api/workspace/import` | Session + CSRF | Validates, rejects future-dated reward claims, reconciles, and replaces the workspace from backup JSON. |
| `PUT` | `/api/workspace` | Session + CSRF | Replaces the sanitized, reconciled snapshot at `expectedRevision`. |

### Workspace API Notes

- One workspace document per owner, keyed by a unique `ownerId` index. Every
  route derives the owner from the authenticated session; client payloads cannot
  select or alter another owner's workspace.
- `revision` is incremented on each state-changing write and checked with atomic
  compare-and-swap. A stale `expectedRevision` returns `409` with
  `{ code: 'WORKSPACE_CONFLICT', error, revision, state, todayKey, updatedAt }`.
- `requestId` receipts are stored (bounded to the latest 100) so retries of the
  same request replay the recorded result without double-applying rewards or
  purchases.
- Command execution, reward reconciliation, import validation, and sanitization
  import the shared pure domain modules from the repository root, so the server
  is authoritative and never duplicates reward math.
- Daily calculations use the server's local date (`todayKey`). Future-dated
  reward claims or reward commands are rejected with `422` (`FUTURE_DATE_REWARD`).
- New workspaces start from `createCleanUniverseState`: default settings, 5 default
  Activity Targets, and the approved starter Garden (75 Coins, 0 XP, 3 protected
  landmarks, baseline-marked starter crops) — no demo history or fake XP.
- Request bodies are limited to 2 MB to allow backup imports.

## Security Model

- Passwords stored as Argon2id hashes (19 MiB memory, 2 iterations, 1 lane).
- Session tokens are 256-bit random opaque values; only their SHA-256 hash is stored.
  Sessions expire via a TTL index and are also checked against `expiresAt` on lookup.
- Session cookie: `HttpOnly`, `SameSite=Strict`, `Secure` in production.
- CSRF: double-submit cookie/header match plus strict Origin/Referer checks.
- Helmet security headers, exact-origin CORS with credentials, `x-powered-by` disabled.
- IP-based rate limits on auth endpoints and account-based limits on login; global
  API rate limit. Forwarded IPs are only trusted when `TRUST_PROXY` is a hop count.
- Request bodies validated with Zod; errors never expose stacks.
- `OWNER_SETUP_SECRET` and `MONGODB_URI` are server-side environment variables only.

## Tests

```powershell
npm run typecheck
npm test
```

Tests use `mongodb-memory-server` by default (no local MongoDB or Docker required).
To use an external database, set `TEST_MONGODB_URI` to an isolated database whose
name contains `test` (for example `hakku_mari_test`). The suite refuses to run
against `MONGODB_URI` or a non-test database, and clears owners/sessions/workspaces
before each test.
