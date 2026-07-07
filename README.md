# Integration City

Your MuleSoft Anypoint Platform environments, rendered as living, breathing pixel-art cities.

- **Environments → cities.** Each Anypoint environment is its own futuristic 2D city.
- **Applications → buildings.** Every CloudHub 2.0 deployment is a building; its size comes from
  `vCores × replicas` (a 0.1-vCore listener is a house, an 8-vCore cluster is a skyscraper).
- **Status → lights.** `RUNNING` buildings glow; `STOPPED` go dark (greyed with shutters in day
  mode); `STARTING` power up floor by floor; `FAILED` pulse red; partially started buildings light
  only the floors that are up; undeployed apps show construction scaffolding.
- **Click a building** for app details (status, replicas, vCores, runtime, region, last deploy)
  and a log search box for that app.
- Drag to pan (with momentum), scroll to zoom, minimap to jump around. Pedestrians and cars keep
  the streets alive. A sun/moon/auto toggle switches the whole experience between day and night.

## Quick start (demo, no credentials)

```sh
npm install
npm run dev:mock
```

Open http://localhost:5173 — three mock environments with ~75 apps are served through the same
API routes the live mode uses. Statuses churn every ~20s so you can watch lights change.

## Running against a real Anypoint organization

1. **Create a Connected App** in Anypoint Access Management → Connected Apps:
   - Type: **App acts on behalf of its user** (authorization code grant)
   - Redirect URI: `http://localhost:5173/api/auth/callback`
   - Scopes: `profile`, `offline_access` (refresh tokens), plus **View Environment** and
     **Read Applications** (Runtime Manager) for the business groups you want to visualize.
2. **Configure the server**: copy `.env.example` to `.env` in the repo root and fill it in
   (the server loads it automatically), or set the same variables in your shell:

   | Variable | Default | Purpose |
   |---|---|---|
   | `ANYPOINT_CLIENT_ID` | — | Connected app client id |
   | `ANYPOINT_CLIENT_SECRET` | — | Connected app client secret |
   | `ANYPOINT_REDIRECT_URI` | `http://localhost:5173/api/auth/callback` | Must match the connected app |
   | `ANYPOINT_BASE_URL` | `https://anypoint.mulesoft.com` | Use `https://eu1.anypoint.mulesoft.com` for EU orgs |
   | `ANYPOINT_SCOPES` | `profile offline_access` | Scopes requested on the authorize redirect |
   | `COOKIE_SECRET` | dev value | Sign the session cookie — set a real secret |
   | `PORT` | `4310` | API server port |
   | `MOCK_ANYPOINT` | unset | `1` = serve fixtures, no auth |

3. `npm run dev`, open http://localhost:5173, click **Connect to Anypoint Platform**.

## Architecture

```
web/     React 19 + Vite + PixiJS v8 (WebGL, nearest-neighbor pixel art)
server/  Fastify: OAuth code flow + allowlisted Anypoint proxy + TTL cache
shared/  Normalized data model (Environment, App, LogLine) used by both
```

- Tokens never reach the browser: the OAuth code flow completes server-side, the browser gets a
  signed `httpOnly` session cookie, and access/refresh tokens live in an in-memory store
  (single-instance by design; sessions reset on server restart — swap in Redis if you scale out).
- The server caches Anypoint responses (environments 5 min, deployments 30 s) and the client
  polls every 45 s (paused while the tab is hidden), bounding API traffic regardless of open tabs.
- APIs used: Access Management (`/accounts/api/me`, `/accounts/api/organizations/{orgId}/environments`)
  and AMC Application Manager v2 (deployments list/detail, `specs/{spec}/logs?search=`).
- All pixel art is generated procedurally from a palette at startup — day/night is a palette swap
  driven by the same design tokens as the UI chrome.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Server (live mode) + Vite dev server |
| `npm run dev:mock` | Same, with fixture data and no auth |
| `npm test` | Vitest: normalizers, status mapping, layout determinism |
| `npm run build` | Typecheck everything and build the web bundle |

## Known limitations

- CloudHub 2.0 / Runtime Fabric only (by design). CloudHub 1.0 workers would need a second
  data adapter against the CloudHub API.
- Log search parameters beyond `search` (time ranges, pagination) are conservative defaults —
  verify against your org and extend `server/src/anypoint/live.ts` if needed.
- CH2 status enums were mapped defensively from documentation; unrecognized statuses render as
  grey "unknown" buildings and normalize via replica states where possible.
