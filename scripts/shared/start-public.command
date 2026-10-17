#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -f .env ] || { echo "Run start.command once and set up your account before public sharing."; exit 1; }
if ! grep -q '^PUBLIC_ORIGIN=https://' .env; then
  bash scripts/shared/configure-public.command
fi
if [ ! -s .cloudflared/token ]; then
  echo "Create an Atlas tunnel in your Cloudflare dashboard first."
  echo "Add hostname atlas.elidolney.dev with HTTP service http://app:8080."
  echo "From its connector installation command, copy only the token after --token."
  echo "Paste the token below. Input is hidden and kept on this Mac."
  read -r -s -p 'Cloudflare connector token: ' atlas_token
  printf '\n'
  if [[ ${#atlas_token} -lt 40 || ! "$atlas_token" =~ ^[a-zA-Z0-9_+/=-]+$ ]]; then
    echo "That does not look like a connector token. Copy only the token, not the whole command."; exit 1
  fi
  umask 077
  mkdir -p .cloudflared
  chmod 700 .cloudflared
  printf '%s' "$atlas_token" > .cloudflared/token
  # The non-root tunnel container must read the mounted secret; the host directory stays private.
  chmod 644 .cloudflared/token
  unset atlas_token
fi
bash scripts/shared/start.command
echo "Check that your Atlas tunnel is Healthy in Cloudflare, then open the public address."
echo "Create invitations from that address; your friend only needs the invitation link."
