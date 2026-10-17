// Browsers may evict IndexedDB under storage pressure unless the origin is
// marked persistent. Atlas asks once and reports the answer in Settings.
export type StorageStatus = {
  persisted: boolean | null // null when the browser has no Storage API
  usage?: number
  quota?: number
}

const storageManager = () =>
  typeof navigator !== 'undefined' && 'storage' in navigator ? navigator.storage : undefined

export async function requestPersistentStorage(): Promise<boolean | null> {
  const manager = storageManager()
  if (!manager?.persist) return null
  try {
    if (manager.persisted && (await manager.persisted())) return true
    return await manager.persist()
  } catch {
    return null
  }
}

export async function getStorageStatus(): Promise<StorageStatus> {
  const manager = storageManager()
  if (!manager) return { persisted: null }
  const status: StorageStatus = { persisted: null }
  try {
    if (manager.persisted) status.persisted = await manager.persisted()
  } catch {
    status.persisted = null
  }
  try {
    if (manager.estimate) {
      const estimate = await manager.estimate()
      status.usage = estimate.usage
      status.quota = estimate.quota
    }
  } catch {
    /* estimate is optional */
  }
  return status
}

export function formatBytes(bytes: number | undefined) {
  if (bytes === undefined || !Number.isFinite(bytes)) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}
