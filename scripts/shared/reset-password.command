#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
read -r -p 'Username: ' atlas_username
read -r -s -p 'New password (12+ characters): ' atlas_password
printf '\n'
printf '%s' "$atlas_password" | docker compose exec -T app node --import tsx server/reset-password.ts "$atlas_username"
unset atlas_password
