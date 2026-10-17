export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST'
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const result = await response.json().catch(() => {
    throw new ApiError(response.ok ? 503 : response.status, 'Shared server is unavailable')
  })
  if (!response.ok) throw new ApiError(response.status, result.error || 'Request failed')
  return result as T
}
export type User = { id: string; username: string }
export type Project = { id: string; name: string; role: 'owner' | 'member' }
export type SharedRecord = {
  id: string
  kind: 'board' | 'task' | 'event' | 'list'
  revision: number
  data: Record<string, string | boolean>
}
export type Member = User & { role: 'owner' | 'member' }
export async function clearSharedCaches() {
  if (!indexedDB.databases) return
  const databases = await indexedDB.databases()
  await Promise.all(
    databases
      .filter(d => d.name?.startsWith('atlas-shared-'))
      .map(
        d =>
          new Promise<void>((resolve, reject) => {
            const request = indexedDB.deleteDatabase(d.name!)
            request.onsuccess = () => resolve()
            request.onerror = () => reject(request.error)
            request.onblocked = () =>
              reject(new Error('Close other Atlas tabs to clear shared copies.'))
          })
      )
  )
}
