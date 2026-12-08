# Web E2E tests (Playwright)

## Smoke (no backend)

```bash
pnpm --filter @postpilot/web run e2e:install   # once
pnpm --filter @postpilot/web run e2e
```

The config starts `next dev` on port 3001 automatically.

## Full stack

`full-flow.spec.ts` is gated behind `E2E_FULL_STACK=1` and drives the real
backend: signup via the API, UI login, asset upload, calendar and compose.

```bash
# from the repo root
docker compose up -d
pnpm --filter @postpilot/web exec playwright install chromium
E2E_FULL_STACK=1 pnpm --filter @postpilot/web run e2e
```

Notes:
- The stack must be reachable: web on http://localhost:3001, gateway on
  http://localhost:3000 (override with `PLAYWRIGHT_BASE_URL` / `E2E_API_URL`).
- Publishing a post requires a connected channel, which needs a real platform
  OAuth app; the full-flow spec covers everything up to compose.
