import TurndownService from 'turndown'
import { attachmentIdFromSrc } from './attachments'

let service: TurndownService | null = null

export type MarkdownOptions = {
  // Where an attachment id should point from this file, e.g. "../attachments/<id>.png".
  imagePath?: (attachmentId: string) => string | null
}
let activeOptions: MarkdownOptions = {}

const cellText = (cell: Element) => (cell.textContent ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()

function turndown() {
  if (service) return service
  service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
  })
  // TipTap task lists: <ul data-type="taskList"><li data-checked="true">…
  service.addRule('taskItem', {
    filter: node => node.nodeName === 'LI' && (node as HTMLElement).hasAttribute('data-checked'),
    replacement: (content, node) => {
      const checked = (node as HTMLElement).getAttribute('data-checked') === 'true'
      const text = content.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n/g, '\n    ')
      return `- [${checked ? 'x' : ' '}] ${text}\n`
    },
  })
  service.addRule('strike', {
    filter: ['s', 'del'],
    replacement: content => `~~${content}~~`,
  })
  service.addRule('highlight', {
    filter: 'mark',
    replacement: content => `==${content}==`,
  })
  service.addRule('underline', {
    filter: 'u',
    replacement: content => `<u>${content}</u>`,
  })
  service.addRule('callout', {
    filter: node => node.nodeName === 'DIV' && (node as HTMLElement).getAttribute('data-type') === 'callout',
    replacement: (content, node) => {
      const emoji = (node as HTMLElement).getAttribute('data-emoji') || '💡'
      const lines = content.trim().split('\n')
      return `\n> ${emoji} ${lines.join('\n> ')}\n\n`
    },
  })
  service.addRule('calloutEmojiSpan', {
    filter: node => node.nodeName === 'SPAN' && (node as HTMLElement).classList.contains('callout-emoji'),
    replacement: () => '',
  })
  service.addRule('toggle', {
    filter: node => node.nodeName === 'DIV' && (node as HTMLElement).getAttribute('data-type') === 'toggle',
    replacement: (content, node) => {
      const open = (node as HTMLElement).getAttribute('data-open') !== 'false'
      return `\n<details${open ? ' open' : ''}>\n${content.trim()}\n</details>\n\n`
    },
  })
  service.addRule('toggleSummary', {
    filter: node => node.nodeName === 'DIV' && (node as HTMLElement).getAttribute('data-type') === 'toggle-summary',
    replacement: content => `<summary>${content.trim()}</summary>\n\n`,
  })
  // Simple tables become GitHub pipe tables; cells keep their plain text.
  service.addRule('table', {
    filter: 'table',
    replacement: (_content, node) => {
      const rows = Array.from((node as HTMLElement).querySelectorAll('tr')).map(row => Array.from(row.children).map(cellText))
      if (!rows.length) return ''
      const width = Math.max(...rows.map(r => r.length))
      const pad = (row: string[]) => [...row, ...Array(width - row.length).fill('')]
      const hasHeader = Boolean((node as HTMLElement).querySelector('tr:first-child th'))
      const header = hasHeader ? pad(rows[0]) : Array(width).fill('')
      const body = (hasHeader ? rows.slice(1) : rows).map(pad)
      const line = (cells: string[]) => `| ${cells.join(' | ')} |`
      return `\n${line(header)}\n${line(Array(width).fill('---'))}\n${body.map(line).join('\n')}\n\n`
    },
  })
  service.addRule('image', {
    filter: 'img',
    replacement: (_content, node) => {
      const element = node as HTMLElement
      const alt = (element.getAttribute('alt') || '').replace(/\]/g, '')
      const src = element.getAttribute('src') || ''
      const id = attachmentIdFromSrc(src)
      const target = id ? activeOptions.imagePath?.(id) ?? null : src
      return target ? `![${alt}](${target})` : alt ? `*[image: ${alt}]*` : ''
    },
  })
  // Fenced code blocks carry their language on the inner <code class="language-x">.
  service.addRule('fencedCode', {
    filter: node => node.nodeName === 'PRE' && node.firstChild?.nodeName === 'CODE',
    replacement: (_content, node) => {
      const code = node.firstChild as HTMLElement
      const language = (code.getAttribute('class') || '').match(/language-(\S+)/)?.[1] ?? ''
      return `\n\`\`\`${language}\n${code.textContent?.replace(/\n$/, '') ?? ''}\n\`\`\`\n`
    },
  })
  return service
}

export function htmlToMarkdown(html: string, options: MarkdownOptions = {}) {
  if (!html || !html.trim()) return ''
  activeOptions = options
  try {
    return turndown().turndown(html).trim()
  } finally {
    activeOptions = {}
  }
}

export type MarkdownMeta = {
  title: string
  created?: number
  updated?: number
  tags?: string[]
  area?: string
  [key: string]: string | number | string[] | undefined
}

const yamlValue = (value: string | number | string[]) => {
  if (Array.isArray(value)) return `[${value.map(v => JSON.stringify(v)).join(', ')}]`
  if (typeof value === 'number') return new Date(value).toISOString()
  return JSON.stringify(value)
}

export function markdownDocument(meta: MarkdownMeta, bodyHtml: string, options: MarkdownOptions = {}) {
  const front = Object.entries(meta)
    .filter(([, value]) => value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0))
    .map(([key, value]) => `${key}: ${yamlValue(value as string | number | string[])}`)
  const body = htmlToMarkdown(bodyHtml, options)
  return `---\n${front.join('\n')}\n---\n\n# ${meta.title || 'Untitled'}\n\n${body}\n`
}

export function safeFilename(name: string, fallback = 'Untitled') {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  return cleaned || fallback
}

export function downloadText(filename: string, text: string, type = 'text/plain;charset=utf-8') {
  downloadBlob(filename, new Blob([text], { type }))
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}
