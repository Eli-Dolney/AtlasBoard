// A tiny raw-IndexedDB key/value store for things Dexie should not own,
// such as a FileSystemDirectoryHandle (structured-cloneable, not JSON).
const DB_NAME = 'atlas-sync-kv'
const STORE = 'kv'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const database = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(database.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    database.close()
  }
}

export const kvGet = <T>(key: string) => run<T | undefined>('readonly', store => store.get(key) as IDBRequest<T | undefined>)
export const kvSet = (key: string, value: unknown) => run('readwrite', store => store.put(value, key))
export const kvDelete = (key: string) => run('readwrite', store => store.delete(key))
