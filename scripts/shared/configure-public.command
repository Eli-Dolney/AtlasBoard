#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -f .env ] || { echo "Run start.command once before configuring public access."; exit 1; }
echo "First add an Atlas hostname to your Cloudflare tunnel on this Mac."
echo "Suggested hostname: atlas.elidolney.dev"
echo "Service URL if the tunnel runs on macOS: http://localhost:8080"
echo "Service URL if the tunnel is in Docker with access to the host: http://host.docker.internal:8080"
echo "For the optional same-network compose.tunnel.yaml service: http://app:8080"
echo "A tunnel running on a different computer cannot use localhost to reach this Mac."
read -r -p 'Public HTTPS address [https://atlas.elidolney.dev]: ' atlas_url
atlas_url=${atlas_url:-https://atlas.elidolney.dev}
atlas_url=${atlas_url%/}
if [[ ! "$atlas_url" =~ ^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]]; then
  echo "Enter only an HTTPS website address, without a path or trailing port."; exit 1
fi
umask 077
atlas_tmp=$(mktemp .env.atlas.XXXXXX)
trap 'rm -f "$atlas_tmp"' EXIT
sed '/^PUBLIC_ORIGIN=/d; /^COOKIE_SECURE=/d' .env > "$atlas_tmp"
printf '\nPUBLIC_ORIGIN=%s\n' "$atlas_url" >> "$atlas_tmp"
mv "$atlas_tmp" .env
printf 'Saved the public address. Run start.command next, then open %s and sign in again.\n' "$atlas_url"
echo "Your accounts and shared projects stay in the database. Invitation links should be created from the public website."
