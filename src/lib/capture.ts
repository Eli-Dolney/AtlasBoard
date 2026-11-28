import { db, type Area } from './db'
import { defaultAreaId, presentDefaultAreaId } from './lifeBootstrap'
import { createTask, localDate, shiftDate } from './planner'
import { createVideo } from './videos'

// Quick capture: one path for turning a typed line (and optional link) into
// a task, idea, note, event, video or saved chat. Parsing is pure; saveCapture writes.

export type CaptureType = 'task' | 'idea' | 'note' | 'event' | 'video' | 'chat'
export const CAPTURE_TYPES: { type: CaptureType; label: string }[] = [
  { type: 'task', label: 'Task' },
  { type: 'idea', label: 'Idea' },
  { type: 'note', label: 'Note' },
  { type: 'event', label: 'Event' },
  { type: 'video', label: 'Video' },
  { type: 'chat', label: 'Chat' },
]
// Tasks, events and videos (a publish date) carry a date; only tasks and notes belong to a project.
export const captureUsesDate = (type: CaptureType) => type === 'task' || type === 'event' || type === 'video'
// The default category a purpose-built type lands in when none is chosen.
export const CAPTURE_AREA_SLUGS: Partial<Record<CaptureType, string>> = { video: 'area-youtube', chat: 'area-ai-projects' }
export const captureUsesProject = (type: CaptureType) => type === 'task' || type === 'note'

export type CaptureDraft = {
  type: CaptureType
  title: string
  areaId?: string
  date?: string // YYYY-MM-DD, local
  projectId?: string
  url?: string
  // Saved chats only: what the chat was about, and what to do with it.
  summary?: string
  takeaway?: string
}
// `type` is the kind of item that was written: a video is a task, a saved chat is an idea.
export type CaptureResult = { type: 'task' | 'idea' | 'note' | 'event'; id: string; title: string; where: string }

const URL_PATTERN = /https?:\/\/[^\s<>"']+/i

// The first web link in the text and what is left once it is removed.
// Anything that is not plain http(s) is ignored.
export function extractUrl(text: string): { url?: string; rest: string } {
  const match = text.match(URL_PATTERN)
  if (!match) return { rest: text.trim() }
  const raw = match[0].replace(/[),.;!?]+$/, '')
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { rest: text.trim() }
    return { url: parsed.href, rest: text.replace(raw, ' ').replace(/\s+/g, ' ').trim() }
  } catch {
    return { rest: text.trim() }
  }
}

export type LinkKind = 'youtube' | 'chatgpt' | 'claude' | 'link'
export type LinkInfo = { kind: LinkKind; label: string; icon: string; host: string }

// Names a link from its address alone; nothing is fetched.
export function describeLink(url: string): LinkInfo {
  let host = ''
  try {
    host = new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return { kind: 'link', label: 'Link', icon: '🔗', host: '' }
  }
  const is = (...domains: string[]) => domains.some(d => host === d || host.endsWith(`.${d}`))
  if (is('youtube.com', 'youtu.be')) return { kind: 'youtube', label: 'YouTube video', icon: '▶️', host }
  if (is('chatgpt.com', 'chat.openai.com')) return { kind: 'chatgpt', label: 'ChatGPT chat', icon: '💬', host }
  if (is('claude.ai')) return { kind: 'claude', label: 'Claude chat', icon: '✳️', host }
  return { kind: 'link', label: host, icon: '🔗', host }
}

export type ChatSource = 'chatgpt' | 'claude'

// Which assistant a link belongs to, or null when it is not a chat link.
export function chatSource(url?: string | null): ChatSource | null {
  if (!url) return null
  const kind = describeLink(url).kind
  return kind === 'chatgpt' || kind === 'claude' ? kind : null
}

// http(s) only, so a stored link can always be rendered as a real anchor.
export function safeUrl(url?: string | null) {
  if (!url) return undefined
  return extractUrl(url.trim()).url
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const DATE_WORDS = new RegExp(
  `(?:^|\\s)(today|tonight|tomorrow|tmrw|in (\\d{1,3}) days?|(next )?(${WEEKDAYS.join('|')}))$`,
  'i'
)

// A date written at the end of the line: "tomorrow", "friday", "next monday", "in 3 days".
export function parseTrailingDate(text: string, now = new Date()): { date?: string; rest: string } {
  const match = text.trimEnd().match(DATE_WORDS)
  if (!match) return { rest: text.trim() }
  const today = localDate(now)
  const word = match[1].toLowerCase()
  let date = today
  if (word === 'tomorrow' || word === 'tmrw') date = shiftDate(today, 1)
  else if (match[2]) date = shiftDate(today, Number(match[2]))
  else if (match[4]) {
    const target = WEEKDAYS.indexOf(match[4].toLowerCase())
    let ahead = (target - now.getDay() + 7) % 7 || 7
    // "next friday" said on a Monday means the Friday after this coming one.
    const mondayIndex = (day: number) => (day + 6) % 7
    if (match[3] && mondayIndex(target) > mondayIndex(now.getDay())) ahead += 7
    date = shiftDate(today, ahead)
  }
  return { date, rest: text.trimEnd().slice(0, match.index).trim() }
}

const areaKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

// "#you" picks the first category whose name starts that way; unknown tags stay in the title.
export function parseAreaTag(text: string, areas: Area[]): { areaId?: string; rest: string } {
  const active = areas.filter(a => !a.archived)
  for (const match of text.matchAll(/(?:^|\s)#([\w-]+)/g)) {
    const key = areaKey(match[1])
    if (!key) continue
    const area = active.find(a => areaKey(a.name) === key) ?? active.find(a => areaKey(a.name).startsWith(key))
    if (!area) continue
    const start = match.index ?? 0
    return { areaId: area.id, rest: `${text.slice(0, start)} ${text.slice(start + match[0].length)}`.replace(/\s+/g, ' ').trim() }
  }
  return { rest: text.trim() }
}

export type ParsedCapture = { title: string; url?: string; areaId?: string; date?: string }

// Reads the shortcuts out of a typed line. Dates are only looked for when the
// item type has one, so "What I learned today" stays whole as an idea.
export function parseCapture(text: string, areas: Area[], options: { dates?: boolean; now?: Date } = {}): ParsedCapture {
  const link = extractUrl(text)
  const tagged = parseAreaTag(link.rest, areas)
  const dated = options.dates ? parseTrailingDate(tagged.rest, options.now) : { rest: tagged.rest, date: undefined }
  const title = dated.rest || (link.url ? describeLink(link.url).label : '')
  return { title, url: link.url, areaId: tagged.areaId, date: dated.date }
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const dayStart = (date: string) => new Date(`${date}T00:00:00`).getTime()

async function projectListId(workspaceId: string, projectId: string) {
  const project = await db.projects.get(projectId)
  if (!project || project.workspaceId !== workspaceId) throw new Error('That project is in another workspace.')
  const lists = await db.lists.where('workspaceId').equals(workspaceId).sortBy('sort')
  const existing = lists.find(l => l.projectId === projectId)
  if (existing) return existing.id
  const id = crypto.randomUUID()
  await db.lists.add({ id, workspaceId, projectId, areaId: project.areaId, title: `${project.title} tasks`, sort: Date.now() })
  return id
}

// Saves a capture and says where it went, so the caller can offer "Open".
export async function saveCapture(workspaceId: string, draft: CaptureDraft): Promise<CaptureResult> {
  const url = safeUrl(draft.url)
  const title = draft.title.trim() || (url ? describeLink(url).label : '')
  if (!title) throw new Error('Type something to capture.')
  const areaId = draft.areaId || undefined
  const now = Date.now()
  return db.transaction('rw', [db.tasks, db.lists, db.taskStages, db.areas, db.projects, db.ideas, db.notes, db.calendarEvents], async (): Promise<CaptureResult> => {
    if (draft.type === 'video') {
      const id = await createVideo(workspaceId, title, { areaId, url, dueAt: draft.date ? dayStart(draft.date) : undefined })
      return { type: 'task', id, title, where: 'Videos' }
    }
    if (draft.type === 'chat') {
      if (!chatSource(url)) throw new Error('Paste a ChatGPT or Claude chat link.')
      const id = crypto.randomUUID()
      await db.ideas.add({
        id,
        workspaceId,
        title,
        content: draft.summary?.trim() ?? '',
        takeaway: draft.takeaway?.trim() || undefined,
        tags: [],
        areaId: areaId ?? (await presentDefaultAreaId(workspaceId, 'area-ai-projects')),
        url,
        createdAt: now,
        updatedAt: now,
      })
      return { type: 'idea', id, title, where: 'Saved chats' }
    }
    if (draft.type === 'task') {
      const listId = draft.projectId ? await projectListId(workspaceId, draft.projectId) : undefined
      const id = await createTask(workspaceId, title, { areaId, listId, url, dueAt: draft.date ? dayStart(draft.date) : undefined })
      const list = listId ? await db.lists.get(listId) : undefined
      return { type: 'task', id, title, where: list?.title ?? 'Inbox' }
    }
    if (draft.type === 'idea') {
      const id = crypto.randomUUID()
      await db.ideas.add({ id, workspaceId, title, content: '', tags: [], areaId, url, createdAt: now, updatedAt: now })
      return { type: 'idea', id, title, where: 'Ideas' }
    }
    if (draft.type === 'note') {
      const id = `note_${crypto.randomUUID()}`
      const project = draft.projectId ? await db.projects.get(draft.projectId) : undefined
      if (draft.projectId && project?.workspaceId !== workspaceId) throw new Error('That project is in another workspace.')
      const content = url ? `<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>` : ''
      await db.notes.add({ id, workspaceId, title, content, tags: [], color: '#ffffff', areaId, projectId: project?.id, createdAt: now, updatedAt: now })
      return { type: 'note', id, title, where: project ? project.title : 'Notes' }
    }
    const id = `event-${crypto.randomUUID()}`
    const startAt = dayStart(draft.date || localDate())
    await db.calendarEvents.put({
      id,
      workspaceId,
      areaId: areaId ?? defaultAreaId(workspaceId),
      title,
      description: url ?? '',
      startAt,
      endAt: startAt + 24 * 60 * 60 * 1000 - 1000,
      allDay: true,
      location: '',
      recurrence: 'none',
      reminderMinutes: 15,
      createdAt: now,
      updatedAt: now,
    })
    return { type: 'event', id, title, where: 'Calendar' }
  })
}
