#!/bin/bash
set -euo pipefail
if [ "$#" -ne 1 ]; then echo "Usage: $0 /full/path/to/atlas-backup.dump"; exit 1; fi
atlas_restore=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
[ -f "$atlas_restore" ] || { echo "Backup not found"; exit 1; }
cd "$(dirname "$0")/../.."
echo "This replaces shared server data. Personal browser data is unaffected."
read -r -p 'Type RESTORE to continue: ' atlas_confirm
[ "$atlas_confirm" = RESTORE ] || exit 1
# Validate the archive before stopping anything. Save a rescue copy of current data.
docker compose exec -T db pg_restore --list < "$atlas_restore" >/dev/null
bash scripts/shared/backup.command
docker compose stop app
if ! docker compose exec -T db pg_restore -U atlas -d atlas --clean --if-exists --no-owner --single-transaction < "$atlas_restore"; then
  echo "Restore failed and was rolled back. Restart with scripts/shared/start.command."
  exit 1
fi
# Restored sessions should not resurrect access from an old backup.
docker compose exec -T db psql -U atlas -d atlas -c 'DELETE FROM sessions;'
docker compose start app
echo "Restore complete. Sign in again."
