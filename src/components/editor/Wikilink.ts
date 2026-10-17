import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import Suggestion from '@tiptap/suggestion'
import { db } from '../../lib/db'
import { openAtlasItem } from '../../lib/navigation'
import { createSuggestionRenderer, type SuggestionItem } from './SuggestionPopup'

type LinkTarget = SuggestionItem & { kind: 'doc' | 'note' | 'create' }
const WIKILINK = /\[\[([^\]]+)\]\]/g

// An open "[[" with no closing bracket yet, measured from the end of the text
// before the cursor. Returns the offset of the "[[" and the typed query.
export function matchOpenWikilink(textBeforeCursor: string) {
  const match = /\[\[([^[\]]*)$/.exec(textBeforeCursor)
  return match ? { index: match.index, query: match[1], text: match[0] } : null
}

export async function wikilinkTargets(workspaceId: string, query: string): Promise<LinkTarget[]> {
  const q = query.trim().toLowerCase()
  const docs = await db.docs.where('workspaceId').equals(workspaceId).toArray()
  const notes = await db.notes.where('workspaceId').equals(workspaceId).toArray()
  const targets: LinkTarget[] = [
    ...docs.map(d => ({ id: d.id, kind: 'doc' as const, title: d.title || 'Untitled', subtitle: 'Document', icon: d.icon || '📄' })),
    ...notes.map(n => ({ id: n.id, kind: 'note' as const, title: n.title || 'Untitled', subtitle: 'Note', icon: '📝' })),
  ]
    .filter(t => !q || t.title.toLowerCase().includes(q))
    .sort((a, b) => Number(b.title.toLowerCase().startsWith(q)) - Number(a.title.toLowerCase().startsWith(q)) || a.title.localeCompare(b.title))
    .slice(0, 8)
  if (q && !targets.some(t => t.title.toLowerCase() === q)) {
    targets.push({ id: '__create', kind: 'create', title: query.trim(), subtitle: 'New document (created when opened)', icon: '＋' })
  }
  return targets
}

// Opens the document or note with this title, creating a document if none exists.
export async function openWikilink(workspaceId: string, title: string) {
  const wanted = title.trim().toLowerCase()
  const doc = (await db.docs.where('workspaceId').equals(workspaceId).toArray()).find(d => d.title.trim().toLowerCase() === wanted)
  if (doc) return openAtlasItem('doc', doc.id)
  const note = (await db.notes.where('workspaceId').equals(workspaceId).toArray()).find(n => n.title.trim().toLowerCase() === wanted)
  if (note) return openAtlasItem('note', note.id)
  const id = crypto.randomUUID()
  await db.docs.add({ id, workspaceId, parentId: null, title: title.trim(), content: '<p></p>', icon: '📄', createdAt: Date.now(), updatedAt: Date.now() })
  openAtlasItem('doc', id)
}

// [[ autocomplete plus clickable highlighting of [[Title]] text. Links stay
// plain text so existing wikilink parsing and exports keep working.
export const Wikilink = Extension.create<{ workspaceId: string }>({
  name: 'wikilink',

  addOptions() {
    return { workspaceId: 'default-ws' }
  },

  addProseMirrorPlugins() {
    const { workspaceId } = this.options
    const decorations = new Plugin({
      key: new PluginKey('wikilinkDecorations'),
      props: {
        decorations: state => {
          const found: Decoration[] = []
          state.doc.descendants((node, pos) => {
            if (!node.isText || !node.text) return
            for (const match of node.text.matchAll(WIKILINK)) {
              const from = pos + (match.index ?? 0)
              found.push(
                Decoration.inline(from, from + match[0].length, {
                  class: 'wikilink',
                  'data-title': match[1].trim(),
                  title: 'Cmd/Ctrl-click to open',
                })
              )
            }
          })
          return DecorationSet.create(state.doc, found)
        },
        handleClick: (view, _pos, event) => {
          if (view.editable && !(event.metaKey || event.ctrlKey)) return false
          const target = (event.target as HTMLElement | null)?.closest?.('.wikilink') as HTMLElement | null
          const title = target?.dataset.title
          if (!title) return false
          void openWikilink(workspaceId, title)
          return true
        },
      },
    })
    const suggestion = Suggestion<LinkTarget>({
      pluginKey: new PluginKey('wikilinkSuggestion'),
      editor: this.editor,
      char: '[[',
      allowSpaces: true,
      allow: ({ state, range }) => state.doc.resolve(range.from).parent.type.name !== 'codeBlock',
      // The default matcher keeps going to the end of the line once spaces are
      // allowed, so the picker would stay open after "]]". Stop at a bracket.
      findSuggestionMatch: ({ $position }) => {
        if (!$position.parent.isTextblock) return null
        const before = $position.parent.textBetween(0, $position.parentOffset, '\0', '\0')
        const match = matchOpenWikilink(before)
        if (!match) return null
        const from = $position.start() + match.index
        return { range: { from, to: $position.pos }, query: match.query, text: match.text }
      },
      items: ({ query }) => wikilinkTargets(workspaceId, query),
      command: ({ editor, range, props }) => {
        // A text node keeps the trailing space; an HTML string would trim it.
        editor.chain().focus().deleteRange(range).insertContent([{ type: 'text', text: `[[${props.title}]] ` }]).run()
      },
      render: createSuggestionRenderer<LinkTarget>({ emptyText: 'No documents or notes yet', className: 'wikilink-menu' }),
    })
    return [decorations, suggestion]
  },
})
