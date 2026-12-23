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

`scripts/deploy-gcp.sh` creates or updates the secret versions from the values
passed to it before deploying, and references them with `--set-secrets`. The
runtime service account has `roles/secretmanager.secretAccessor`; the deploy
service account has `roles/secretmanager.admin`.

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
