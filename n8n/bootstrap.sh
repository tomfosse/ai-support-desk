#!/bin/sh
set -e

if [ -n "$ANTHROPIC_API_KEY" ]; then
  claude_url="https://api.anthropic.com"
  claude_key="$ANTHROPIC_API_KEY"
  echo "Using the Anthropic API"
else
  claude_url="$CLAUDE_SIMULATOR_URL"
  claude_key="demo-mode"
  echo "ANTHROPIC_API_KEY is empty: using the Claude simulator at $claude_url"
fi

claude_credentials=$(mktemp)
cat > "$claude_credentials" <<JSON
[
  {
    "id": "anthropicClaude01",
    "name": "Anthropic (Claude)",
    "type": "anthropicApi",
    "data": { "apiKey": "$claude_key", "url": "$claude_url" }
  }
]
JSON

n8n import:credentials --input=/bootstrap/credentials/local-mail.json
n8n import:credentials --input="$claude_credentials"
rm -f "$claude_credentials"
unset ANTHROPIC_API_KEY claude_key

n8n import:workflow --separate --input=/bootstrap/workflows

for workflow in supportIntake001 supportReply0003 supportSlaWatch4 supportSurvey005 supportRecover06 supportDigest007; do
  n8n update:workflow --id="$workflow" --active=true
done

exec n8n start
