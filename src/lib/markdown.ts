import TurndownService from 'turndown'

let service: TurndownService | null = null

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

export function htmlToMarkdown(html: string) {
  if (!html || !html.trim()) return ''
  return turndown().turndown(html).trim()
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

export function markdownDocument(meta: MarkdownMeta, bodyHtml: string) {
  const front = Object.entries(meta)
    .filter(([, value]) => value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0))
    .map(([key, value]) => `${key}: ${yamlValue(value as string | number | string[])}`)
  const body = htmlToMarkdown(bodyHtml)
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
