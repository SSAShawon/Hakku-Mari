<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/6d5a9f27-a2f0-4537-b59a-347326206759

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Backend API Server

The Phase B/C backend (MongoDB, single-owner authentication, sessions, CSRF/Origin
protection, rate limiting, and the owner-scoped cloud workspace API) lives in
[`server/`](server/README.md). It requires Node.js 20+ and MongoDB 7+. Copy
`server/.env.example` to `server/.env`, set `MONGODB_URI`, `OWNER_SETUP_SECRET`, and
`CORS_ORIGINS`, then run:

```powershell
cd server
npm install
npm run typecheck
npm test
npm run dev
```

In a second terminal, start the frontend (Vite serves on `http://localhost:3000`
by default; set `VITE_API_BASE_URL` in `.env.local` if the API runs elsewhere):

```powershell
npm install
npm run dev
```

On first visit the app asks for the one-time owner setup secret and a password;
after setup, sign in with that password. The frontend loads the owner's workspace
from the API and saves every change through the workspace command endpoints. It
never auto-uploads, imports, clears, or overwrites existing `localStorage` data and
never silently falls back to demo data when the API is unavailable. Demo-data
removal and local-data migration are later phases and are not implemented here.

Keep `OWNER_SETUP_SECRET` and `MONGODB_URI` backend-only — never expose them through
`VITE_*` variables. See [`server/README.md`](server/README.md) for endpoint,
workspace API, and first-owner setup details.
