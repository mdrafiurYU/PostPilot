# Deployment runbook

Project: `postpilot-prod-1c3dc2` · Region: `us-central1`

## Prerequisites

```bash
gcloud auth login
gcloud config set project postpilot-prod-1c3dc2
gh auth status   # for pull requests / Actions inspection
```

## Required environment for a local deploy

`scripts/deploy-gcp.sh` needs the values below (CI gets them from repository
secrets). Never commit them.

```bash
export GCP_PROJECT_ID=postpilot-prod-1c3dc2
export GCP_REGION=us-central1
export ARTIFACT_REPO=postpilot-images
export DATABASE_URL=...        # postgres://...:us-central1:postpilot-db
export REDIS_URL=...           # redis://<memorystore-ip>:6379
export JWT_SECRET=...
export GCS_BUCKET=postpilot-prod-1c3dc2-assets
export OPENROUTER_API_KEY=...
export CLOUD_RUN_SA=postpilot-cloud-run@postpilot-prod-1c3dc2.iam.gserviceaccount.com

# Optional: channel OAuth apps (omit a platform to disable its connect flow)
export TIKTOK_CLIENT_ID=...    TIKTOK_CLIENT_SECRET=...
export INSTAGRAM_CLIENT_ID=... INSTAGRAM_CLIENT_SECRET=...
export FACEBOOK_CLIENT_ID=...  FACEBOOK_CLIENT_SECRET=...
export LINKEDIN_CLIENT_ID=...  LINKEDIN_CLIENT_SECRET=...
export YOUTUBE_CLIENT_ID=...   YOUTUBE_CLIENT_SECRET=... YOUTUBE_API_KEY=...
```

Channel OAuth requires provider apps and registered redirect URIs; follow
[`docs/channel-oauth.md`](./channel-oauth.md). The callback base URL is the
public gateway (`https://api-gateway-607226732692.us-central1.run.app` in
production), and each provider's redirect URI is
`<gateway>/auth/<platform>/callback`.

## Deploy

Preferred: push to `main` and let `.github/workflows/gcp-deploy.yml` run
(Cloud Build → Cloud Run). A full deploy takes roughly 17–21 minutes.

Manual deploy of everything:

```bash
./scripts/deploy-gcp.sh \
  --network postpilot-vpc --subnet postpilot-us-central1 \
  --vpc-egress private-ranges-only \
  --add-cloudsql-instances postpilot-prod-1c3dc2:us-central1:postpilot-db
```

Single service (faster):

```bash
SERVICE=web ./scripts/deploy-gcp.sh --network postpilot-vpc --subnet postpilot-us-central1
```

## Watch and verify

```bash
gh run list --repo mdrafiurYU/PostPilot --limit 5
gcloud run services list --region us-central1 --project postpilot-prod-1c3dc2
curl -s https://api-gateway-607226732692.us-central1.run.app/health
curl -s https://auth-service-607226732692.us-central1.run.app/ready   # internal only
```

Public URLs:

- Web: https://web-607226732692.us-central1.run.app
- API: https://api-gateway-607226732692.us-central1.run.app

## Rollback

Cloud Run keeps old revisions. Shift traffic back to the last good one:

```bash
gcloud run revisions list --service web --region us-central1 --project postpilot-prod-1c3dc2
gcloud run services update-traffic web --region us-central1 \
  --project postpilot-prod-1c3dc2 --to-revisions=<REVISION>=100
```

Database rollback (only if the release included a migration):

```bash
pnpm migrate:down   # one migration; repeat with care
```

## Common failures

| Symptom | Cause / fix |
|---|---|
| `storage.objects.get` denied on `_cloudbuild` | Deploy SA lacks project Storage Admin |
| `invalid bucket` in Cloud Build | Build SA lacks bucket access to the logs/source bucket |
| `429` from Cloud Build | Concurrent builds; deploys are serialized by workflow concurrency |
| Cloud Run 404 on a backend URL | Expected: backends use internal ingress |
| Cloud Run 403 from a backend | Caller is missing an ID token or `roles/run.invoker` |
| Copilot write fails | `API_GATEWAY_URL` missing or the user JWT expired |

See `docs/operations.md` for secrets, monitoring and budgets.
