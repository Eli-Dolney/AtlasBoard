import { db, type Attachment } from './db'

export const ATTACHMENT_SCHEME = 'atlas-attachment:'
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024
const MAX_IMAGE_EDGE = 1800
const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000

export const attachmentSrc = (id: string) => `${ATTACHMENT_SCHEME}${id}`
export const attachmentIdFromSrc = (src: string | null | undefined) =>
  src && src.startsWith(ATTACHMENT_SCHEME) ? src.slice(ATTACHMENT_SCHEME.length) : null

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/heic': 'heic',
}
export const extensionForType = (type: string) => EXTENSIONS[type] ?? 'bin'

// Blob bytes with a FileReader fallback for environments without blob.arrayBuffer().
export function blobToBytes(blob: Blob): Promise<Uint8Array> {
  if (!(blob instanceof Blob)) return Promise.reject(new Error('Stored attachment is not a Blob.'))
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then(buffer => new Uint8Array(buffer))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

// Phone photos are several megabytes; a 1800px JPEG keeps backups small.
async function shrinkImage(blob: Blob): Promise<Blob> {
  if (!['image/jpeg', 'image/webp'].includes(blob.type)) return blob
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return blob
  try {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height))
    if (scale >= 1) {
      bitmap.close()
      return blob
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const shrunk = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    return shrunk && shrunk.size < blob.size ? shrunk : blob
  } catch {
    return blob
  }
}

export async function saveAttachment(workspaceId: string, file: Blob, name = 'image'): Promise<Attachment> {
  if (!file.type.startsWith('image/')) throw new Error('Only images can be attached right now.')
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error('That image is larger than 15 MB. Please resize it first.')
  const blob = await shrinkImage(file)
  const attachment: Attachment = {
    id: crypto.randomUUID(),
    workspaceId,
    name,
    type: blob.type || file.type,
    size: blob.size,
    blob,
    createdAt: Date.now(),
  }
  await db.attachments.add(attachment)
  return attachment
}

const urlCache = new Map<string, string>()

export async function getAttachmentUrl(id: string): Promise<string | null> {
  const cached = urlCache.get(id)
  if (cached) return cached
  const attachment = await db.attachments.get(id)
  if (!attachment) return null
  const url = URL.createObjectURL(attachment.blob)
  urlCache.set(id, url)
  return url
}

export function releaseAttachmentUrls() {
  for (const url of urlCache.values()) URL.revokeObjectURL(url)
  urlCache.clear()
}

export async function deleteAttachment(id: string) {
  const url = urlCache.get(id)
  if (url) {
    URL.revokeObjectURL(url)
    urlCache.delete(id)
  }
  await db.attachments.delete(id)
}

export function referencedAttachmentIds(texts: Iterable<string>) {
  const ids = new Set<string>()
  const pattern = new RegExp(`${ATTACHMENT_SCHEME}([0-9a-fA-F-]{36})`, 'g')
  for (const text of texts) for (const match of text.matchAll(pattern)) ids.add(match[1])
  return ids
}

// Removes images no page refers to any more, after a day's grace for undo.
export async function pruneOrphanAttachments(workspaceId: string, now = Date.now()) {
  const texts: string[] = []
  for (const doc of await db.docs.where('workspaceId').equals(workspaceId).toArray()) texts.push(doc.content)
  for (const note of await db.notes.where('workspaceId').equals(workspaceId).toArray()) texts.push(note.content)
  for (const entry of await db.journalEntries.where('workspaceId').equals(workspaceId).toArray()) texts.push(entry.content)
  for (const template of await db.journalTemplates.where('workspaceId').equals(workspaceId).toArray()) texts.push(template.content)
  for (const idea of await db.ideas.where('workspaceId').equals(workspaceId).toArray()) texts.push(idea.content)
  for (const project of await db.projects.where('workspaceId').equals(workspaceId).toArray()) texts.push(project.description)
  for (const board of await db.boards.where('workspaceId').equals(workspaceId).toArray()) texts.push(board.data)
  const referenced = referencedAttachmentIds(texts)
  const removed: string[] = []
  for (const attachment of await db.attachments.where('workspaceId').equals(workspaceId).toArray()) {
    if (referenced.has(attachment.id) || now - attachment.createdAt < ORPHAN_GRACE_MS) continue
    await deleteAttachment(attachment.id)
    removed.push(attachment.id)
  }
  return removed
}
