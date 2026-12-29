# Operations

Production project: `postpilot-prod-1c3dc2` (region `us-central1`).

## Secrets (Secret Manager)

Sensitive values are mounted into Cloud Run at runtime instead of being stored
as plain environment variables.

| Secret | Env vars | Used by |
|---|---|---|
| `postpilot-database-url` | `DATABASE_URL` | all services |
| `postpilot-jwt-secret` | `JWT_SECRET`, `NEXTAUTH_SECRET` | api-gateway, web |
| `postpilot-openrouter-api-key` | `OPENROUTER_API_KEY` | analytics-engine, repurposing-engine |
| `postpilot-tiktok-client-secret` | `TIKTOK_CLIENT_SECRET` | auth-service, publishing-service |
| `postpilot-instagram-client-secret` | `INSTAGRAM_CLIENT_SECRET` | auth-service, publishing-service |
| `postpilot-facebook-client-secret` | `FACEBOOK_CLIENT_SECRET` | auth-service, publishing-service |
| `postpilot-linkedin-client-secret` | `LINKEDIN_CLIENT_SECRET` | auth-service, publishing-service |
| `postpilot-youtube-client-secret` | `YOUTUBE_CLIENT_SECRET` | auth-service, publishing-service |

`scripts/deploy-gcp.sh` creates or updates the secret versions from the values
passed to it before deploying, and references them with `--set-secrets`. The
runtime service account has `roles/secretmanager.secretAccessor`; the deploy
service account has `roles/secretmanager.admin`.

The OAuth client secrets are optional: if an input value is empty the secret is
skipped and that platform's `POST /auth/:platform/connect` responds with `503`
instead of redirecting with an empty client id. Client IDs are non-sensitive
and are set as plain Cloud Run environment variables.

## Channel OAuth (connect / callback)

`auth-service` handles OAuth; the API gateway is the only internet-facing API
service. `scripts/deploy-gcp.sh` configures it as follows:

- `POST /auth/:platform/connect` is authenticated by the gateway (JWT). The
  browser calls it with `Authorization: Bearer <jwt>`; the gateway overwrites
  `x-creator-id` from the token before forwarding, so a caller cannot bind a
  social account to another creator.
- `GET /auth/:platform/callback` is public (providers redirect browsers there)
  and is reachable through the gateway.
- `OAUTH_CALLBACK_BASE_URL` is the public gateway URL
  (`https://api-gateway-<project-number>.<region>.run.app` by default) used to
  construct the provider `redirect_uri`.
- `OAUTH_STATE_PROVIDER=redis` stores the OAuth CSRF state in Memorystore, so
  the callback succeeds even when it lands on a different Cloud Run replica.
- `VAULT_PROVIDER` is intentionally unset, so tokens are written to the shared
  PostgreSQL `channel_tokens` table. `publishing-service` and
  `analytics-engine` read tokens from that table; they cannot read GCP Secret
  Manager entries.
- `META_GRAPH_API_VERSION` defaults to `v23.0` for auth-service and
  publishing-service.

See [`docs/channel-oauth.md`](./channel-oauth.md) for the GitHub secrets,
redirect URIs per provider, and required developer-app setup.

Rotate a secret by updating the source value (for example the GitHub Actions
secret) and re-running the deploy, or directly:

```bash
printf '%s' "$NEW_VALUE" | gcloud secrets versions add postpilot-jwt-secret \
  --data-file=- --project postpilot-prod-1c3dc2
gcloud run services update api-gateway --region us-central1 \
  --project postpilot-prod-1c3dc2 --update-secrets JWT_SECRET=postpilot-jwt-secret:latest
```

## Monitoring and alerting

Set up with `scripts/setup-gcp-ops.sh` (idempotent):

```bash
GCP_PROJECT_ID=postpilot-prod-1c3dc2 \
BILLING_ACCOUNT=013D4D-F05628-35E368 \
ALERT_EMAIL=you@example.com \
./scripts/setup-gcp-ops.sh
```

This creates:

- An email notification channel (`PostPilot alerts`)
- Uptime checks for the web app (`/login`) and API gateway (`/health`)
- Alert policies:
  - `PostPilot uptime: web`
  - `PostPilot uptime: API`
  - `PostPilot API 5xx rate`
  - `PostPilot Cloud SQL CPU`
- A monthly billing budget (`PostPilot monthly budget`, default 100 USD) with
  alerts at 50%, 80% and 100%

Inspect the current state:

```bash
gcloud monitoring uptime list-configs --project postpilot-prod-1c3dc2
gcloud monitoring policies list --project postpilot-prod-1c3dc2
gcloud billing budgets list --billing-account 013D4D-F05628-35E368
gcloud secrets list --project postpilot-prod-1c3dc2
```

## Copilot guardrails

- Every write action (`schedule_post`, `cancel_post`, `retry_post`) requires an
  explicit approval from the user.
- Approved and declined actions are recorded in the `copilot_actions` table
  (thread, creator, tool, arguments, decision, result).
- The API gateway limits copilot traffic to 10 requests per creator per minute.
- Per-run limits are configurable with `COPILOT_MAX_STEPS` (default 6) and
  `COPILOT_MAX_TOKENS` (default 1024 per model call).
- Deterministic scenario evals live in `services/analytics-engine/evals/copilot.json`
  and run with `pnpm --filter @postpilot/analytics-engine test`.
- Live tool-routing evals are opt-in and call the real model:
  `OPENROUTER_API_KEY=... pnpm --filter @postpilot/analytics-engine eval:live`.

## Network posture

- `web` and `api-gateway` are the only internet-facing services.
- All other Cloud Run services use internal ingress and require IAM auth
  (`roles/run.invoker` for `postpilot-cloud-run@...`).
- `web` and `api-gateway` use all-traffic VPC egress; the subnet has Private
  Google Access enabled so they can reach internal services via their
  `run.app` URLs.
- Service-to-service calls carry Google-signed ID tokens in
  `X-Serverless-Authorization`, leaving the user JWT in `Authorization`.
