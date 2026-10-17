import { db } from './db'
import { peakImportFile } from 'dexie-export-import'
import Dexie from 'dexie'
import { ensurePlanner } from './planner'

const CACHE_NAME = 'atlas-safety-backups'
const LATEST_BACKUP_URL = '/__atlas-safety/latest-backup.json'
const BACKUP_META_KEY = 'atlas-safety-backup-meta'

export type SafetyBackupMeta = {
  createdAt: number
  reason: 'manual' | 'before-import' | 'before-reset'
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export function getSafetyBackupMeta(): SafetyBackupMeta | null {
  try {
    const value = localStorage.getItem(BACKUP_META_KEY)
    return value ? (JSON.parse(value) as SafetyBackupMeta) : null
  } catch {
    return null
  }
}

export async function createSafetyBackup(reason: SafetyBackupMeta['reason'], download = false) {
  const blob = await db.export()
  const meta: SafetyBackupMeta = { createdAt: Date.now(), reason }

  if ('caches' in window) {
    const cache = await caches.open(CACHE_NAME)
    await cache.put(
      LATEST_BACKUP_URL,
      new Response(blob, { headers: { 'content-type': 'application/json' } })
    )
  }

  localStorage.setItem(BACKUP_META_KEY, JSON.stringify(meta))

  if (download) {
    const date = new Date(meta.createdAt).toISOString().slice(0, 10)
    downloadBlob(blob, `atlas-family-backup-${date}.json`)
  }

  return meta
}

export async function restoreLatestSafetyBackup() {
  if (!('caches' in window)) throw new Error('Safety backups are not available in this browser.')
  const cache = await caches.open(CACHE_NAME)
  const response = await cache.match(LATEST_BACKUP_URL)
  if (!response) throw new Error('No safety backup was found.')
  // Hold the requested rescue point in memory, then preserve the current state
  // as the new undo point before restoring it.
  const rescuePoint = await response.blob()
  await createSafetyBackup('before-import')
  await importWorkspaceBackup(rescuePoint)
}

export async function importWorkspaceBackup(blob: Blob) {
  const metadata = await peakImportFile(blob)
  if (metadata.data.databaseVersion > db.verno) throw new Error('This backup was made by a newer Atlas version. Update Atlas before restoring it.')
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear()
    await Dexie.waitFor(db.import(blob, { overwriteValues: true, acceptVersionDiff: true }))
    await db.focusTimers.toCollection().modify(t => { t.deadline = undefined })
  })
  for (const workspace of await db.workspaces.toArray()) await ensurePlanner(workspace.id)
  // A restored copy belongs to someone who already knows Atlas.
  try {
    localStorage.setItem('atlas-welcome-shown', 'true')
  } catch {
    /* storage may be unavailable */
  }
}
