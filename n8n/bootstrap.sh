#!/bin/sh
set -e

claude_credentials=$(mktemp)
cat > "$claude_credentials" <<JSON
[
  {
    "id": "anthropicClaude01",
    "name": "Anthropic (Claude)",
    "type": "anthropicApi",
    "data": { "apiKey": "$ANTHROPIC_API_KEY", "url": "https://api.anthropic.com" }
  }
]
JSON

n8n import:credentials --input=/bootstrap/credentials/local-mail.json
n8n import:credentials --input="$claude_credentials"
rm -f "$claude_credentials"
unset ANTHROPIC_API_KEY

n8n import:workflow --separate --input=/bootstrap/workflows

for workflow in supportIntake001 supportReply0003 supportSlaWatch4 supportSurvey005 supportRecover06 supportDigest007; do
  n8n update:workflow --id="$workflow" --active=true
done

exec n8n start
