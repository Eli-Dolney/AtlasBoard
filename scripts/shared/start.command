#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
if ! command -v docker >/dev/null 2>&1; then
  echo "Install Docker Desktop, open it, and run this launcher again."
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "Open Docker Desktop and wait until it is running, then try again."
  exit 1
fi
if [ ! -f .env ]; then
  umask 077
  printf 'POSTGRES_PASSWORD=%s\nSETUP_TOKEN=%s\nATLAS_PORT=8080\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env
fi
atlas_compose=(-f compose.yaml)
if [ -f .cloudflared/token ]; then atlas_compose+=(-f compose.tunnel.yaml); fi
docker compose "${atlas_compose[@]}" up --build -d --wait --wait-timeout 180
atlas_port=$(sed -n 's/^ATLAS_PORT=//p' .env)
atlas_port=${atlas_port:-8080}
atlas_url=$(sed -n 's/^PUBLIC_ORIGIN=//p' .env)
atlas_url=${atlas_url:-http://localhost:$atlas_port}
printf '\nAtlas server is running. Open: %s\n' "$atlas_url"
if curl -fsS "http://localhost:$atlas_port/api/setup" | grep -q '"needed":true'; then
  echo "Create the first account using this setup key:"
  sed -n 's/^SETUP_TOKEN=//p' .env
fi
echo "Keep Docker running and prevent Mac sleep while others are connected."
if command -v open >/dev/null 2>&1; then open "$atlas_url"; fi
