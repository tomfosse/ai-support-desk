#!/bin/sh
set -e

n8n import:credentials --input=/bootstrap/credentials/local-mail.json

n8n import:workflow --separate --input=/bootstrap/workflows

for workflow in supportIntake001; do
  n8n update:workflow --id="$workflow" --active=true
done

exec n8n start
