#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
atlas_compose=(-f compose.yaml)
if [ -f .cloudflared/token ]; then atlas_compose+=(-f compose.tunnel.yaml); fi
docker compose "${atlas_compose[@]}" stop
echo "Atlas stopped. Your data is retained."
