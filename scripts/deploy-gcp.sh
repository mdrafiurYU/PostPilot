#!/usr/bin/env bash
#
# Deploy PostPilot services to Google Cloud Run
#
# Required environment variables:
#   GCP_PROJECT_ID
#   GCP_REGION
#   ARTIFACT_REPO
#   IMAGE_TAG
#
# Required secrets:
#   DATABASE_URL
#   REDIS_URL
#   JWT_SECRET
#
# Optional:
#   SERVICE
#   VPC_CONNECTOR
#   VPC_NETWORK
#   VPC_SUBNET
#   CLOUDSQL_INSTANCES
#   CLOUD_RUN_SA
#   CORS_ORIGIN
#   API_GATEWAY_URL        # public gateway URL for OAuth redirect_uri
#   TIKTOK_CLIENT_ID / TIKTOK_CLIENT_SECRET
#   INSTAGRAM_CLIENT_ID / INSTAGRAM_CLIENT_SECRET
#   FACEBOOK_CLIENT_ID / FACEBOOK_CLIENT_SECRET
#   LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET
#   YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET
#   YOUTUBE_API_KEY
#   META_GRAPH_API_VERSION # default v23.0
# Missing OAuth credentials disable that platform's connect flow gracefully.
#
# Use either a Serverless VPC Access connector (--vpc-connector) or
# Direct VPC egress (--network + --subnet), not both.
#
# Usage:
#   ./deploy-gcp.sh
#
# Deploy single service:
#   SERVICE=api-gateway ./deploy-gcp.sh

set -euo pipefail

cd "$(dirname "$0")/.."

#######################################
# Configuration
#######################################

GCP_PROJECT_ID="${GCP_PROJECT_ID:?GCP_PROJECT_ID is required}"
GCP_REGION="${GCP_REGION:-northamerica-northeast1}"
ARTIFACT_REPO="${ARTIFACT_REPO:-postpilot}"
IMAGE_TAG="${IMAGE_TAG:-latest}"

CLOUD_RUN_SA="${CLOUD_RUN_SA:-postpilot-cloud-run@${GCP_PROJECT_ID}.iam.gserviceaccount.com}"

# The copilot calls back through the public gateway for approved write actions.
PROJECT_NUMBER="${PROJECT_NUMBER:-$(gcloud projects describe "${GCP_PROJECT_ID}" --format='value(projectNumber)' 2>/dev/null || true)}"
API_GATEWAY_URL="${API_GATEWAY_URL:-}"

# Secrets live in Secret Manager; the deploy only references their names.
DATABASE_URL_SECRET="${DATABASE_URL_SECRET:-postpilot-database-url}"
JWT_SECRET_SECRET="${JWT_SECRET_SECRET:-postpilot-jwt-secret}"
OPENROUTER_API_KEY_SECRET="${OPENROUTER_API_KEY_SECRET:-postpilot-openrouter-api-key}"

# Channel OAuth app credentials. Client IDs are non-secret; client secrets live
# in Secret Manager. Missing values simply disable that platform's connect flow.
TIKTOK_CLIENT_SECRET_SECRET="${TIKTOK_CLIENT_SECRET_SECRET:-postpilot-tiktok-client-secret}"
INSTAGRAM_CLIENT_SECRET_SECRET="${INSTAGRAM_CLIENT_SECRET_SECRET:-postpilot-instagram-client-secret}"
YOUTUBE_CLIENT_SECRET_SECRET="${YOUTUBE_CLIENT_SECRET_SECRET:-postpilot-youtube-client-secret}"
LINKEDIN_CLIENT_SECRET_SECRET="${LINKEDIN_CLIENT_SECRET_SECRET:-postpilot-linkedin-client-secret}"
FACEBOOK_CLIENT_SECRET_SECRET="${FACEBOOK_CLIENT_SECRET_SECRET:-postpilot-facebook-client-secret}"

upsert_secret() {
  local name="$1"
  local value="$2"
  [[ -z "$value" ]] && return 0

  if gcloud secrets describe "$name" --project "$GCP_PROJECT_ID" >/dev/null 2>&1; then
    local current
    current=$(gcloud secrets versions access latest --secret "$name" --project "$GCP_PROJECT_ID" 2>/dev/null || true)
    if [[ "$current" != "$value" ]]; then
      printf '%s' "$value" | gcloud secrets versions add "$name" --data-file=- --project "$GCP_PROJECT_ID" >/dev/null
    fi
  else
    printf '%s' "$value" | gcloud secrets create "$name" \
      --data-file=- --replication-policy=automatic --labels=app=postpilot \
      --project "$GCP_PROJECT_ID" >/dev/null
  fi
}

#######################################
# Validate secrets
#######################################

DATABASE_URL="${DATABASE_URL:?DATABASE_URL is required}"
REDIS_URL="${REDIS_URL:?REDIS_URL is required}"
JWT_SECRET="${JWT_SECRET:?JWT_SECRET is required}"

GCS_BUCKET="${GCS_BUCKET:?GCS_BUCKET is required}"
OPENROUTER_API_KEY="${OPENROUTER_API_KEY:-}"

TIKTOK_CLIENT_ID="${TIKTOK_CLIENT_ID:-}"
TIKTOK_CLIENT_SECRET="${TIKTOK_CLIENT_SECRET:-}"
INSTAGRAM_CLIENT_ID="${INSTAGRAM_CLIENT_ID:-}"
INSTAGRAM_CLIENT_SECRET="${INSTAGRAM_CLIENT_SECRET:-}"
YOUTUBE_CLIENT_ID="${YOUTUBE_CLIENT_ID:-}"
YOUTUBE_CLIENT_SECRET="${YOUTUBE_CLIENT_SECRET:-}"
YOUTUBE_API_KEY="${YOUTUBE_API_KEY:-}"
LINKEDIN_CLIENT_ID="${LINKEDIN_CLIENT_ID:-}"
LINKEDIN_CLIENT_SECRET="${LINKEDIN_CLIENT_SECRET:-}"
FACEBOOK_CLIENT_ID="${FACEBOOK_CLIENT_ID:-}"
FACEBOOK_CLIENT_SECRET="${FACEBOOK_CLIENT_SECRET:-}"
META_GRAPH_API_VERSION="${META_GRAPH_API_VERSION:-}"

#######################################
# Sync secrets to Secret Manager
#######################################

if [[ "${SYNC_SECRETS:-true}" == "true" ]]; then
  upsert_secret "${DATABASE_URL_SECRET}" "${DATABASE_URL}"
  upsert_secret "${JWT_SECRET_SECRET}" "${JWT_SECRET}"
  upsert_secret "${OPENROUTER_API_KEY_SECRET}" "${OPENROUTER_API_KEY}"
  upsert_secret "${TIKTOK_CLIENT_SECRET_SECRET}" "${TIKTOK_CLIENT_SECRET}"
  upsert_secret "${INSTAGRAM_CLIENT_SECRET_SECRET}" "${INSTAGRAM_CLIENT_SECRET}"
  upsert_secret "${YOUTUBE_CLIENT_SECRET_SECRET}" "${YOUTUBE_CLIENT_SECRET}"
  upsert_secret "${LINKEDIN_CLIENT_SECRET_SECRET}" "${LINKEDIN_CLIENT_SECRET}"
  upsert_secret "${FACEBOOK_CLIENT_SECRET_SECRET}" "${FACEBOOK_CLIENT_SECRET}"
fi

#######################################
# Parse arguments
#######################################

VPC_ARGS=()
VPC_EGRESS=private-ranges-only
CLOUDSQL_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --vpc-connector)
      VPC_ARGS+=(--vpc-connector "$2")
      shift 2
      ;;
    --network)
      VPC_ARGS+=(--network "$2")
      shift 2
      ;;
    --subnet)
      VPC_ARGS+=(--subnet "$2")
      shift 2
      ;;
    --vpc-egress)
      VPC_EGRESS="$2"
      shift 2
      ;;
    --add-cloudsql-instances)
      CLOUDSQL_ARGS+=(--add-cloudsql-instances "$2")
      shift 2
      ;;
    --help|-h)
      cat <<EOF
Usage:
  $0 [options]

Options:
  --vpc-connector NAME
  --network NETWORK --subnet SUBNET [--vpc-egress MODE]
  --add-cloudsql-instances INSTANCE
EOF
      exit 0
      ;;
    *)
      echo "Unknown argument: $1"
      shift
      ;;
  esac
done

#######################################
# Display configuration
#######################################

echo "
=================================================
 PostPilot Cloud Run Deployment
=================================================
Project:                  ${GCP_PROJECT_ID}
Region:                   ${GCP_REGION}
Artifact Registry:        ${ARTIFACT_REPO}
Runtime Service Account:  ${CLOUD_RUN_SA}
Image Tag:                ${IMAGE_TAG}
=================================================
"

#######################################
# Helper functions
#######################################

get_service_url() {
  local SERVICE_NAME=$1

  gcloud run services describe "${SERVICE_NAME}" \
    --project "${GCP_PROJECT_ID}" \
    --region "${GCP_REGION}" \
    --format="value(status.url)" \
    2>/dev/null || true
}

deploy_service() {
  local SERVICE_NAME=$1

  echo ""
  echo "=========================================="
  echo "Deploying ${SERVICE_NAME}"
  echo "=========================================="

  local IMAGE="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${ARTIFACT_REPO}/${SERVICE_NAME}:${IMAGE_TAG}"

  local ENV_ARGS=(
    "REDIS_URL=${REDIS_URL}"
  )

  if [[ -n "${PGSSLMODE:-}" ]]; then
    ENV_ARGS+=("PGSSLMODE=${PGSSLMODE}")
  fi

  # Sensitive values are mounted from Secret Manager instead of env vars.
  local SECRET_ARGS=("DATABASE_URL=${DATABASE_URL_SECRET}:latest")
  case "${SERVICE_NAME}" in
    api-gateway|web) SECRET_ARGS+=("JWT_SECRET=${JWT_SECRET_SECRET}:latest") ;;
  esac
  case "${SERVICE_NAME}" in
    web) SECRET_ARGS+=("NEXTAUTH_SECRET=${JWT_SECRET_SECRET}:latest") ;;
  esac
  case "${SERVICE_NAME}" in
    analytics-engine|repurposing-engine)
      SECRET_ARGS+=("OPENROUTER_API_KEY=${OPENROUTER_API_KEY_SECRET}:latest")
      ;;
    auth-service|publishing-service)
      if [[ -n "${TIKTOK_CLIENT_SECRET}" ]]; then
        SECRET_ARGS+=("TIKTOK_CLIENT_SECRET=${TIKTOK_CLIENT_SECRET_SECRET}:latest")
      fi
      if [[ -n "${INSTAGRAM_CLIENT_SECRET}" ]]; then
        SECRET_ARGS+=("INSTAGRAM_CLIENT_SECRET=${INSTAGRAM_CLIENT_SECRET_SECRET}:latest")
      fi
      if [[ -n "${YOUTUBE_CLIENT_SECRET}" ]]; then
        SECRET_ARGS+=("YOUTUBE_CLIENT_SECRET=${YOUTUBE_CLIENT_SECRET_SECRET}:latest")
      fi
      if [[ -n "${LINKEDIN_CLIENT_SECRET}" ]]; then
        SECRET_ARGS+=("LINKEDIN_CLIENT_SECRET=${LINKEDIN_CLIENT_SECRET_SECRET}:latest")
      fi
      if [[ -n "${FACEBOOK_CLIENT_SECRET}" ]]; then
        SECRET_ARGS+=("FACEBOOK_CLIENT_SECRET=${FACEBOOK_CLIENT_SECRET_SECRET}:latest")
      fi
      ;;
  esac
  local SECRETS_STRING
  SECRETS_STRING=$(IFS=, ; echo "${SECRET_ARGS[*]}")

  ####################################
  # Service specific configuration
  ####################################

  case "${SERVICE_NAME}" in
    api-gateway)
      local ASSET_URL AUTH_URL PUBLISHING_URL TARGETING_URL ANALYTICS_URL NOTIFICATION_URL REPURPOSING_URL WEB_URL CORS_ORIGINS
      ASSET_URL=$(get_service_url asset-service)
      AUTH_URL=$(get_service_url auth-service)
      PUBLISHING_URL=$(get_service_url publishing-service)
      TARGETING_URL=$(get_service_url targeting-engine)
      ANALYTICS_URL=$(get_service_url analytics-engine)
      NOTIFICATION_URL=$(get_service_url notification-service)
      REPURPOSING_URL=$(get_service_url repurposing-engine)
      WEB_URL=$(get_service_url web)

      # Prefer an explicitly configured origin (e.g. the stable
      # https://<service>-<project-number>.<region>.run.app URL or a custom
      # domain); otherwise use the URL Cloud Run reports for the web service.
      CORS_ORIGINS="${CORS_ORIGIN:-${WEB_URL}}"

      ENV_ARGS+=(
        "CORS_ORIGIN=${CORS_ORIGINS}"
        "ASSET_SERVICE_URL=${ASSET_URL}"
        "AUTH_SERVICE_URL=${AUTH_URL}"
        "PUBLISHING_SERVICE_URL=${PUBLISHING_URL}"
        "TARGETING_SERVICE_URL=${TARGETING_URL}"
        "ANALYTICS_SERVICE_URL=${ANALYTICS_URL}"
        "NOTIFICATION_SERVICE_URL=${NOTIFICATION_URL}"
        "REPURPOSING_ENGINE_URL=${REPURPOSING_URL}"
      )
      ;;

    asset-service|compression-engine|transcoder|repurposing-engine)
      ENV_ARGS+=(
        "GCS_BUCKET=${GCS_BUCKET}"
      )

      if [[ "${SERVICE_NAME}" == "repurposing-engine" ]]; then
        ENV_ARGS+=(
          "GCS_PUBLIC_URL=https://storage.googleapis.com/${GCS_BUCKET}"
        )
      fi
      ;;

    analytics-engine)
      if [[ -n "${API_GATEWAY_URL}" ]]; then
        ENV_ARGS+=("API_GATEWAY_URL=${API_GATEWAY_URL}")
      elif [[ -n "${PROJECT_NUMBER}" ]]; then
        ENV_ARGS+=("API_GATEWAY_URL=https://api-gateway-${PROJECT_NUMBER}.${GCP_REGION}.run.app")
      fi
      ;;

    auth-service)
      local AUTH_URL WEB_URL API_URL
      AUTH_URL=$(get_service_url auth-service)
      WEB_URL=$(get_service_url web)
      API_URL="${API_GATEWAY_URL}"
      if [[ -z "${API_URL}" ]]; then
        if [[ -n "${PROJECT_NUMBER}" ]]; then
          API_URL="https://api-gateway-${PROJECT_NUMBER}.${GCP_REGION}.run.app"
        else
          API_URL=$(get_service_url api-gateway)
        fi
      fi
      # Tokens are written to the shared PostgreSQL channel_tokens table (the
      # default vault, same as publishing-service and analytics-engine). The
      # OAuth callback is served by the public API gateway, not this internal
      # service, and OAuth state lives in Redis so callbacks survive replicas.
      ENV_ARGS+=(
        "GCP_PROJECT_ID=${GCP_PROJECT_ID}"
        "BASE_URL=${AUTH_URL}"
        "OAUTH_CALLBACK_BASE_URL=${API_URL}"
        "OAUTH_STATE_PROVIDER=redis"
        "WEB_APP_URL=${WEB_URL}"
        "TIKTOK_CLIENT_ID=${TIKTOK_CLIENT_ID}"
        "INSTAGRAM_CLIENT_ID=${INSTAGRAM_CLIENT_ID}"
        "YOUTUBE_CLIENT_ID=${YOUTUBE_CLIENT_ID}"
        "LINKEDIN_CLIENT_ID=${LINKEDIN_CLIENT_ID}"
        "FACEBOOK_CLIENT_ID=${FACEBOOK_CLIENT_ID}"
      )
      ENV_ARGS+=("META_GRAPH_API_VERSION=${META_GRAPH_API_VERSION:-v23.0}")
      ;;

    publishing-service)
      ENV_ARGS+=(
        "TIKTOK_CLIENT_ID=${TIKTOK_CLIENT_ID}"
        "INSTAGRAM_CLIENT_ID=${INSTAGRAM_CLIENT_ID}"
        "YOUTUBE_CLIENT_ID=${YOUTUBE_CLIENT_ID}"
        "YOUTUBE_API_KEY=${YOUTUBE_API_KEY}"
        "LINKEDIN_CLIENT_ID=${LINKEDIN_CLIENT_ID}"
        "FACEBOOK_CLIENT_ID=${FACEBOOK_CLIENT_ID}"
      )
      ENV_ARGS+=("META_GRAPH_API_VERSION=${META_GRAPH_API_VERSION:-v23.0}")
      ;;

    web)
      local API_URL AUTH_URL WEB_URL
      API_URL=$(get_service_url api-gateway)
      AUTH_URL=$(get_service_url auth-service)
      WEB_URL=$(get_service_url web)

      ENV_ARGS=(
        "NEXT_PUBLIC_API_URL=${API_URL}"
        "AUTH_SERVICE_URL=${AUTH_URL}"
        "NEXTAUTH_URL=${WEB_URL}"
      )
      ;;
  esac

  local ENV_STRING
  ENV_STRING=$(IFS=, ; echo "${ENV_ARGS[*]}")

  # Only the user-facing web app and the API gateway are reachable from the
  # internet. Everything else is internal: callers must come from the VPC or
  # another Cloud Run service in the project.
  local INGRESS=internal
  local EGRESS="${VPC_EGRESS}"
  local AUTH_ARGS=(--no-allow-unauthenticated)
  case "${SERVICE_NAME}" in
    web|api-gateway)
      INGRESS=all
      AUTH_ARGS=(--allow-unauthenticated)
      # These two call other Cloud Run services. All-traffic egress routes the
      # run.app request through the VPC so the target sees it as internal
      # (the subnet must have Private Google Access enabled).
      EGRESS=all-traffic
      ;;
  esac

  local VPC_DEPLOY_ARGS=()
  if [[ ${#VPC_ARGS[@]} -gt 0 ]]; then
    VPC_DEPLOY_ARGS=("${VPC_ARGS[@]}" --vpc-egress "${EGRESS}")
  fi

  gcloud run deploy "${SERVICE_NAME}" \
    --project "${GCP_PROJECT_ID}" \
    --region "${GCP_REGION}" \
    --platform managed \
    --image "${IMAGE}" \
    --service-account "${CLOUD_RUN_SA}" \
    --ingress="${INGRESS}" \
    "${AUTH_ARGS[@]}" \
    ${VPC_DEPLOY_ARGS[@]+"${VPC_DEPLOY_ARGS[@]}"} \
    ${CLOUDSQL_ARGS[@]+"${CLOUDSQL_ARGS[@]}"} \
    --set-env-vars "${ENV_STRING}" \
    --set-secrets "${SECRETS_STRING}"

  echo ""
  echo "SUCCESS: ${SERVICE_NAME} deployed"
}

#######################################
# Deployment order
#######################################

SERVICES=(
  auth-service
  asset-service
  publishing-service
  targeting-engine
  analytics-engine
  notification-service
  compression-engine
  transcoder
  repurposing-engine
  api-gateway
  web
)

#######################################
# Single service deployment
#######################################

if [[ -n "${SERVICE:-}" ]]; then
  deploy_service "${SERVICE}"
  exit 0
fi

#######################################
# Deploy all services
#######################################

for SERVICE_NAME in "${SERVICES[@]}"; do
  deploy_service "${SERVICE_NAME}"
done

echo ""
echo "================================================="
echo " PostPilot deployment completed successfully"
echo "================================================="

echo ""
echo "Frontend:"
get_service_url web

echo ""
echo "API Gateway:"
get_service_url api-gateway