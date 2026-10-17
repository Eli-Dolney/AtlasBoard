import { Extension, type Editor, type Range } from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import { createSuggestionRenderer, type SuggestionItem } from './SuggestionPopup'
import { pickAndInsertImage } from './LocalImage'

export type SlashItem = SuggestionItem & { keywords: string[]; run: (editor: Editor, range: Range) => void }

export function slashItems(workspaceId: string, simple = false): SlashItem[] {
  const start = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range)
  const items: SlashItem[] = [
    { id: 'text', icon: '¶', title: 'Text', subtitle: 'Plain paragraph', keywords: ['paragraph', 'plain'], run: (e, r) => start(e, r).setParagraph().run() },
    { id: 'h1', icon: 'H1', title: 'Heading 1', subtitle: 'Big section title', keywords: ['title', 'h1'], run: (e, r) => start(e, r).setNode('heading', { level: 1 }).run() },
    { id: 'h2', icon: 'H2', title: 'Heading 2', subtitle: 'Section', keywords: ['h2'], run: (e, r) => start(e, r).setNode('heading', { level: 2 }).run() },
    { id: 'h3', icon: 'H3', title: 'Heading 3', subtitle: 'Subsection', keywords: ['h3'], run: (e, r) => start(e, r).setNode('heading', { level: 3 }).run() },
    { id: 'bullets', icon: '•', title: 'Bulleted list', keywords: ['ul', 'list', 'bullet'], run: (e, r) => start(e, r).toggleBulletList().run() },
    { id: 'numbers', icon: '1.', title: 'Numbered list', keywords: ['ol', 'ordered', 'numbers'], run: (e, r) => start(e, r).toggleOrderedList().run() },
    { id: 'todo', icon: '☑', title: 'To-do list', subtitle: 'Checkboxes', keywords: ['task', 'todo', 'check'], run: (e, r) => start(e, r).toggleTaskList().run() },
    { id: 'toggle', icon: '▸', title: 'Toggle', subtitle: 'Collapsible section', keywords: ['collapse', 'details', 'fold'], run: (e, r) => start(e, r).insertToggle().run() },
    { id: 'callout', icon: '💡', title: 'Callout', subtitle: 'Highlighted note', keywords: ['note', 'info', 'tip', 'warning'], run: (e, r) => start(e, r).setCallout().run() },
    { id: 'quote', icon: '❝', title: 'Quote', keywords: ['blockquote'], run: (e, r) => start(e, r).toggleBlockquote().run() },
    { id: 'code', icon: '</>', title: 'Code block', keywords: ['pre', 'snippet'], run: (e, r) => start(e, r).toggleCodeBlock().run() },
    { id: 'divider', icon: '―', title: 'Divider', keywords: ['hr', 'rule', 'line'], run: (e, r) => start(e, r).setHorizontalRule().run() },
    { id: 'table', icon: '⊞', title: 'Table', subtitle: '3 × 3 with header row', keywords: ['grid', 'rows', 'columns'], run: (e, r) => insertTableBlock(e, r) },
    {
      id: 'image',
      icon: '🖼',
      title: 'Image',
      subtitle: 'Stored on this device',
      keywords: ['picture', 'photo', 'upload'],
      run: (e, r) => {
        start(e, r).run()
        pickAndInsertImage(e, workspaceId)
      },
    },
  ]
  return simple ? items.filter(item => !['h1', 'h2', 'h3', 'bullets', 'numbers', 'table'].includes(item.id)) : items
}

// Replace the now-empty line with the table and put the cursor in the first cell.
export function insertTableBlock(editor: Editor, range: Range) {
  return editor
    .chain()
    .focus()
    .deleteRange(range)
    .command(({ tr }) => {
      const $from = tr.selection.$from
      if ($from.depth === 1 && $from.parent.isTextblock && $from.parent.content.size === 0) tr.delete($from.before(), $from.after())
      return true
    })
    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
    .run()
}

export const SlashCommand = Extension.create<{ workspaceId: string; simple: boolean }>({
  name: 'slashCommand',

  addOptions() {
    return { workspaceId: 'default-ws', simple: false }
  },

  addProseMirrorPlugins() {
    const items = slashItems(this.options.workspaceId, this.options.simple)
    return [
      Suggestion<SlashItem>({
        pluginKey: new PluginKey('slashCommand'),
        editor: this.editor,
        char: '/',
        allowSpaces: false,
        allow: ({ state, range }) => state.doc.resolve(range.from).parent.type.name !== 'codeBlock',
        items: ({ query }) => {
          const q = query.toLowerCase().trim()
          return items.filter(item => !q || item.title.toLowerCase().includes(q) || item.keywords.some(k => k.includes(q)))
        },
        command: ({ editor, range, props }) => props.run(editor, range),
        render: createSuggestionRenderer<SlashItem>({ emptyText: 'No matching blocks', className: 'slash-menu' }),
      }),
    ]
  },
})
