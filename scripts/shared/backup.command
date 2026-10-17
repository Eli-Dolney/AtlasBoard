#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
mkdir -p backups
atlas_backup="backups/atlas-$(date +%Y%m%d-%H%M%S).dump"
trap 'rm -f "$atlas_backup.partial"' EXIT
docker compose exec -T db pg_dump -U atlas -d atlas -Fc > "$atlas_backup.partial"
mv "$atlas_backup.partial" "$atlas_backup"
printf 'Backup saved: %s/%s\nCopy it to another device. It includes account hashes and private project data.\n' "$PWD" "$atlas_backup"
