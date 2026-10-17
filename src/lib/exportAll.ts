import { db, type Doc } from './db'
import { ZipWriter } from './zip'
import { htmlToMarkdown, markdownDocument, safeFilename, type MarkdownOptions } from './markdown'
import { extensionForType } from './attachments'
import { tableToCsv } from './csv'

type FlowNode = { id: string; data?: { label?: string; text?: string } }
type FlowEdge = { source: string; target: string }

// Mind maps become an indented outline: roots first, children by edge order.
export function boardToOutline(data: string) {
  let parsed: { nodes?: FlowNode[]; edges?: FlowEdge[] }
  try {
    parsed = JSON.parse(data || '{}')
  } catch {
    return ''
  }
  const nodes = parsed.nodes ?? []
  const edges = parsed.edges ?? []
  const children = new Map<string, string[]>()
  const hasParent = new Set<string>()
  for (const edge of edges) {
    if (!children.has(edge.source)) children.set(edge.source, [])
    children.get(edge.source)!.push(edge.target)
    hasParent.add(edge.target)
  }
  const byId = new Map(nodes.map(n => [n.id, n]))
  const lines: string[] = []
  const seen = new Set<string>()
  const walk = (id: string, depth: number) => {
    if (seen.has(id) || !byId.has(id)) return
    seen.add(id)
    const node = byId.get(id)!
    const label = (node.data?.label ?? 'Untitled').replace(/\s+/g, ' ').trim()
    lines.push(`${'  '.repeat(depth)}- ${label}`)
    if (node.data?.text) {
      const text = htmlToMarkdown(node.data.text)
      if (text) lines.push(...text.split('\n').map(line => `${'  '.repeat(depth + 1)}${line}`))
    }
    for (const child of children.get(id) ?? []) walk(child, depth + 1)
  }
  for (const node of nodes) if (!hasParent.has(node.id)) walk(node.id, 0)
  for (const node of nodes) walk(node.id, 0) // anything left in cycles
  return lines.join('\n')
}

function docPath(doc: Doc, byId: Map<string, Doc>) {
  const parts: string[] = []
  let current: Doc | undefined = doc
  const guard = new Set<string>()
  while (current?.parentId && !guard.has(current.parentId)) {
    guard.add(current.parentId)
    const parent: Doc | undefined = byId.get(current.parentId)
    if (!parent) break
    parts.unshift(safeFilename(parent.title))
    current = parent
  }
  return parts
}

export async function buildMarkdownArchive(workspaceId: string) {
  const zip = new ZipWriter()
  const areas = new Map((await db.areas.where('workspaceId').equals(workspaceId).toArray()).map(a => [a.id, a.name]))
  const area = (id?: string) => (id ? areas.get(id) : undefined)
  const summary: Record<string, number> = {}
  const count = (key: string) => (summary[key] = (summary[key] ?? 0) + 1)

  // Images go in attachments/; each Markdown file links to them relative to its folder.
  const attachments = await db.attachments.where('workspaceId').equals(workspaceId).toArray()
  const attachmentFile = new Map(attachments.map(a => [a.id, `attachments/${a.id}.${extensionForType(a.type)}`]))
  for (const attachment of attachments) {
    zip.add(attachmentFile.get(attachment.id)!, new Uint8Array(await attachment.blob.arrayBuffer()), new Date(attachment.createdAt))
    count('images')
  }
  const imagesFrom = (depth: number): MarkdownOptions => ({
    imagePath: id => {
      const file = attachmentFile.get(id)
      return file ? `${'../'.repeat(depth)}${file}` : null
    },
  })

  const docs = await db.docs.where('workspaceId').equals(workspaceId).toArray()
  const docsById = new Map(docs.map(d => [d.id, d]))
  for (const doc of docs) {
    const parts = ['docs', ...docPath(doc, docsById)]
    const folder = parts.join('/')
    zip.add(
      `${folder}/${safeFilename(doc.title)}.md`,
      markdownDocument({ title: doc.title, created: doc.createdAt, updated: doc.updatedAt, area: area(doc.areaId), favorite: doc.isFavorite ? 'true' : undefined }, doc.content, imagesFrom(parts.length)),
      new Date(doc.updatedAt)
    )
    count('docs')
  }

  for (const note of await db.notes.where('workspaceId').equals(workspaceId).toArray()) {
    zip.add(
      `notes/${safeFilename(note.title)}.md`,
      markdownDocument({ title: note.title, created: note.createdAt, updated: note.updatedAt, tags: note.tags, area: area(note.areaId) }, note.content, imagesFrom(1)),
      new Date(note.updatedAt)
    )
    count('notes')
  }

  const journals = new Map((await db.journals.where('workspaceId').equals(workspaceId).toArray()).map(j => [j.id, j.title]))
  for (const entry of await db.journalEntries.where('workspaceId').equals(workspaceId).toArray()) {
    const journal = safeFilename(journals.get(entry.journalId) ?? 'Journal')
    zip.add(
      `journal/${journal}/${entry.date} ${safeFilename(entry.title)}.md`,
      markdownDocument({ title: entry.title, date: entry.date, created: entry.createdAt, updated: entry.updatedAt, tags: entry.tags, area: area(entry.areaId) }, entry.content, imagesFrom(2)),
      new Date(entry.updatedAt)
    )
    count('journal entries')
  }

  for (const idea of await db.ideas.where('workspaceId').equals(workspaceId).toArray()) {
    zip.add(
      `ideas/${safeFilename(idea.title)}.md`,
      markdownDocument({ title: idea.title, created: idea.createdAt, updated: idea.updatedAt, tags: idea.tags, area: area(idea.areaId) }, idea.content, imagesFrom(1)),
      new Date(idea.updatedAt)
    )
    count('ideas')
  }

  for (const project of await db.projects.where('workspaceId').equals(workspaceId).toArray()) {
    zip.add(
      `projects/${safeFilename(project.title)}.md`,
      markdownDocument({ title: project.title, status: project.status, created: project.createdAt, updated: project.updatedAt, tags: project.tags, area: area(project.areaId) }, project.description),
      new Date(project.updatedAt)
    )
    count('projects')
  }

  const lists = await db.lists.where('workspaceId').equals(workspaceId).sortBy('sort')
  for (const list of lists) {
    const tasks = await db.tasks.where('listId').equals(list.id).sortBy('sort')
    if (!tasks.length) continue
    const byParent = new Map<string | null, typeof tasks>()
    for (const task of tasks) {
      const key = task.parentId ?? null
      if (!byParent.has(key)) byParent.set(key, [])
      byParent.get(key)!.push(task)
    }
    const lines: string[] = []
    const render = (parentId: string | null, depth: number) => {
      for (const task of byParent.get(parentId) ?? []) {
        const due = task.dueAt ? ` (due ${new Date(task.dueAt).toISOString().slice(0, 10)})` : ''
        const tags = task.tags?.length ? ` #${task.tags.join(' #')}` : ''
        lines.push(`${'  '.repeat(depth)}- [${task.status === 'done' ? 'x' : ' '}] ${task.title}${due}${tags}`)
        if (task.description) lines.push(`${'  '.repeat(depth + 1)}${task.description.replace(/\n/g, ' ')}`)
        render(task.id, depth + 1)
      }
    }
    render(null, 0)
    zip.add(`tasks/${safeFilename(list.title)}.md`, `# ${list.title}\n\n${lines.join('\n')}\n`)
    count('task lists')
  }

  for (const board of await db.boards.where('workspaceId').equals(workspaceId).toArray()) {
    const outline = boardToOutline(board.data)
    zip.add(`boards/${safeFilename(board.title)}.md`, `# ${board.title}\n\n${outline}\n`, new Date(board.updatedAt))
    count('mind maps')
  }

  for (const table of await db.tableMetas.where('workspaceId').equals(workspaceId).toArray()) {
    const columns = await db.tableColumns.where('tableId').equals(table.id).toArray()
    const rows = await db.tableRows.where('tableId').equals(table.id).toArray()
    zip.add(`tables/${safeFilename(table.name)}.csv`, tableToCsv(columns, rows))
    count('tables')
  }

  const readme = [
    '# Atlas export',
    '',
    `Exported ${new Date().toLocaleString()} from Atlas Boards.`,
    '',
    'Documents, notes, journal entries, ideas, and projects are Markdown files with YAML front matter.',
    'Task lists and mind maps are Markdown outlines. Tables are CSV. Images are in attachments/.',
    '',
    'This export is for reading and moving your writing to other tools.',
    'To restore a complete workspace into Atlas, use the JSON copy from Settings → Data & Backup instead.',
    '',
    ...Object.entries(summary).map(([key, value]) => `- ${value} ${key}`),
    '',
  ].join('\n')
  zip.add('README.md', readme)
  return { blob: zip.toBlob(), summary, files: zip.size }
}
