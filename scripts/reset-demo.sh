#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

setting() {
  grep -E "^$1=" .env | tail -n 1 | cut -d= -f2-
}

compose="docker compose -f docker-compose.yml -f docker-compose.demo.yml"
desk="http://127.0.0.1:$(setting DESK_PORT)"
n8n="http://127.0.0.1:$(setting N8N_PORT)"
owner_email=$(setting N8N_OWNER_EMAIL)
owner_password=$(setting N8N_OWNER_PASSWORD)

wait_for() {
  attempts=0
  until curl -sf "$1" > /dev/null; do
    attempts=$((attempts + 1))
    if [ "$attempts" -gt 60 ]; then
      echo "Timed out waiting for $1" >&2
      exit 1
    fi
    sleep 3
  done
}

ticket_with_draft() {
  curl -s "$desk/api/tickets?view=review" | python3 -c '
import json, sys
tickets = json.load(sys.stdin)["tickets"]
match = next((ticket for ticket in tickets if ticket["subject"] == sys.argv[1] and ticket["latestDraft"]), None)
print(match["latestDraft"]["id"] if match else "", end="")
' "$1"
}

$compose down -v
$compose up -d --build

wait_for "$desk/health"
wait_for "$n8n/rest/settings"
sleep 10

owner_ready=0
for attempt in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf -X POST "$n8n/rest/owner/setup" -H "Content-Type: application/json" \
    -d "{\"email\":\"$owner_email\",\"firstName\":\"Demo\",\"lastName\":\"Owner\",\"password\":\"$owner_password\"}" > /dev/null; then
    owner_ready=1
    break
  fi
  sleep 5
done
if [ "$owner_ready" -ne 1 ]; then
  echo "Could not create the n8n owner account" >&2
  exit 1
fi

for scenario in where-is-my-order broken-lamp late-sofa-vip return-rug return-too-late change-address outdoor-table invoice someone-elses-order bookcase-safety seo-spam; do
  curl -sf -X POST "$desk/api/demo/scenarios/$scenario" > /dev/null
  sleep 6
done

sleep 40
curl -sf -X POST "$desk/api/demo/scenarios/thanks" > /dev/null

lamp_draft=$(ticket_with_draft "Lampe arrivée cassée")
if [ -n "$lamp_draft" ]; then
  curl -sf -X POST "$desk/api/drafts/$lamp_draft/approve" -H "Content-Type: application/json" \
    -d '{"reviewer":"Maya Chen","applyAction":true}' > /dev/null
fi

echo "Demo reset at $(date)"
