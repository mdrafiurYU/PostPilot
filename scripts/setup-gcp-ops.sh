#!/usr/bin/env bash
#
# Sets up PostPilot's production operations layer: a notification channel,
# uptime checks, alert policies and a billing budget.
#
# Required environment variables:
#   GCP_PROJECT_ID   e.g. postpilot-prod-1c3dc2
#   BILLING_ACCOUNT  e.g. 013D4D-F05628-35E368
#   ALERT_EMAIL      where alert and budget notifications are sent
#
# Optional:
#   BUDGET_AMOUNT    monthly budget in the billing account currency (default 100)
#
# Usage:
#   GCP_PROJECT_ID=... BILLING_ACCOUNT=... ALERT_EMAIL=... ./scripts/setup-gcp-ops.sh

set -euo pipefail

GCP_PROJECT_ID="${GCP_PROJECT_ID:?GCP_PROJECT_ID is required}"
BILLING_ACCOUNT="${BILLING_ACCOUNT:?BILLING_ACCOUNT is required}"
ALERT_EMAIL="${ALERT_EMAIL:?ALERT_EMAIL is required}"
BUDGET_AMOUNT="${BUDGET_AMOUNT:-100}"

BUDGET_NAME="PostPilot monthly budget"

#######################################
# APIs
#######################################

gcloud services enable monitoring.googleapis.com billingbudgets.googleapis.com \
  --project "${GCP_PROJECT_ID}" >/dev/null

#######################################
# Notification channel
# (gcloud has no notification-channel command, so use the REST API)
#######################################

ACCESS_TOKEN=$(gcloud auth print-access-token)

CHANNEL=$(curl -s \
  -H "Authorization: Bearer ${ACCESS_TOKEN}" \
  "https://monitoring.googleapis.com/v3/projects/${GCP_PROJECT_ID}/notificationChannels" |
  node -e '
    let input = ""
    process.stdin.on("data", (chunk) => (input += chunk))
    process.stdin.on("end", () => {
      const email = process.argv[1]
      const channels = JSON.parse(input).notificationChannels ?? []
      const match = channels.find((c) => c.type === "email" && c.labels?.email_address === email)
      process.stdout.write(match?.name ?? "")
    })
  ' "${ALERT_EMAIL}")

if [[ -z "${CHANNEL}" ]]; then
  CHANNEL=$(curl -s -X POST \
    -H "Authorization: Bearer ${ACCESS_TOKEN}" \
    -H "Content-Type: application/json" \
    "https://monitoring.googleapis.com/v3/projects/${GCP_PROJECT_ID}/notificationChannels" \
    -d "{\"type\":\"email\",\"displayName\":\"PostPilot alerts\",\"labels\":{\"email_address\":\"${ALERT_EMAIL}\"},\"enabled\":true}" |
    node -e '
      let input = ""
      process.stdin.on("data", (chunk) => (input += chunk))
      process.stdin.on("end", () => process.stdout.write(JSON.parse(input).name ?? ""))
    ')
  echo "created notification channel ${CHANNEL}"
else
  echo "notification channel exists: ${CHANNEL}"
fi

#######################################
# Uptime checks
#######################################

ensure_uptime() {
  local display_name="$1"
  local host="$2"
  local path="$3"

  if gcloud monitoring uptime list-configs --project "${GCP_PROJECT_ID}" \
    --format='value(displayName)' | grep -qx "${display_name}"; then
    echo "uptime check exists: ${display_name}"
    return
  fi

  gcloud monitoring uptime create "${display_name}" \
    --resource-type=uptime-url \
    --resource-labels="host=${host},project_id=${GCP_PROJECT_ID}" \
    --protocol=https --path="${path}" --port=443 --status-codes=200 \
    --period=5 --timeout=10 --project "${GCP_PROJECT_ID}"
}

ensure_uptime "PostPilot web" "web-607226732692.us-central1.run.app" "/login"
ensure_uptime "PostPilot API" "api-gateway-607226732692.us-central1.run.app" "/health"

web_check_id=$(gcloud monitoring uptime list-configs --project "${GCP_PROJECT_ID}" \
  --format='csv[no-heading](name,displayName)' |
  awk -F, '$2=="PostPilot web"{print $1}' | xargs basename)
api_check_id=$(gcloud monitoring uptime list-configs --project "${GCP_PROJECT_ID}" \
  --format='csv[no-heading](name,displayName)' |
  awk -F, '$2=="PostPilot API"{print $1}' | xargs basename)

#######################################
# Alert policies
#######################################

ensure_policy() {
  local display_name="$1"
  shift

  if gcloud monitoring policies list --project "${GCP_PROJECT_ID}" \
    --format='value(displayName)' | grep -qx "${display_name}"; then
    echo "alert policy exists: ${display_name}"
    return
  fi

  gcloud monitoring policies create \
    --display-name="${display_name}" \
    --combiner=OR \
    --notification-channels="${CHANNEL}" \
    --project "${GCP_PROJECT_ID}" "$@"
}

UPTIME_AGGREGATION='{"alignmentPeriod":"300s","perSeriesAligner":"ALIGN_NEXT_OLDER","crossSeriesReducer":"REDUCE_COUNT_FALSE","groupByFields":["resource.label.host"]}'

ensure_policy "PostPilot uptime: web" \
  --condition-display-name="Web uptime check failing" \
  --condition-filter="metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type=\"uptime_url\" AND metric.label.check_id=\"${web_check_id}\"" \
  --if='> 0' --duration=300s --aggregation="${UPTIME_AGGREGATION}"

ensure_policy "PostPilot uptime: API" \
  --condition-display-name="API uptime check failing" \
  --condition-filter="metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type=\"uptime_url\" AND metric.label.check_id=\"${api_check_id}\"" \
  --if='> 0' --duration=300s --aggregation="${UPTIME_AGGREGATION}"

ensure_policy "PostPilot API 5xx rate" \
  --condition-display-name="API gateway returning 5xx" \
  --condition-filter='metric.type="run.googleapis.com/request_count" AND resource.type="cloud_run_revision" AND resource.label.service_name="api-gateway" AND metric.label.response_code_class="5xx"' \
  --if='> 0.05' --duration=300s \
  --aggregation='{"alignmentPeriod":"300s","perSeriesAligner":"ALIGN_RATE"}'

ensure_policy "PostPilot Cloud SQL CPU" \
  --condition-display-name="Cloud SQL CPU above 80%" \
  --condition-filter='metric.type="cloudsql.googleapis.com/database/cpu/utilization" AND resource.type="cloudsql_database"' \
  --if='> 0.8' --duration=300s \
  --aggregation='{"alignmentPeriod":"300s","perSeriesAligner":"ALIGN_MEAN"}'

#######################################
# Billing budget
#######################################

existing_budget=$(gcloud billing budgets list --billing-account="${BILLING_ACCOUNT}" \
  --format='csv[no-heading](name,displayName)' |
  awk -F, -v name="${BUDGET_NAME}" '$2==name{print $1}')

if [[ -n "${existing_budget}" ]]; then
  echo "budget exists: ${existing_budget}"
else
  gcloud billing budgets create \
    --billing-account="${BILLING_ACCOUNT}" \
    --display-name="${BUDGET_NAME}" \
    --budget-amount="${BUDGET_AMOUNT}" \
    --filter-projects="projects/${GCP_PROJECT_ID}" \
    --threshold-rule=percent=0.5 \
    --threshold-rule=percent=0.8 \
    --threshold-rule=percent=1.0 \
    --calendar-period=month \
    --notifications-rule-monitoring-notification-channels="${CHANNEL}"
fi

echo "operations setup complete"
