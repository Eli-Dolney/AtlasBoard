import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableHeader from '@tiptap/extension-table-header'
import TableCell from '@tiptap/extension-table-cell'
import { Callout } from './Callout'
import { Toggle, ToggleContent, ToggleSummary } from './Toggle'
import { SlashCommand, insertTableBlock, slashItems } from './SlashCommand'
import { Wikilink, matchOpenWikilink, wikilinkTargets } from './Wikilink'
import { db } from '../../lib/db'

const makeEditor = (content = '<p></p>') =>
  new Editor({ extensions: [StarterKit, Table, TableRow, TableHeader, TableCell, Callout, Toggle, ToggleSummary, ToggleContent, SlashCommand, Wikilink], content })

// editor.commands.keyboardShortcut replays document steps but not selection
// changes, so key handling is exercised with a real keydown on the view.
const press = (editor: Editor, key: string, keyCode: number) =>
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }))

describe('editor blocks', () => {
  let editor: Editor
  beforeEach(() => {
    editor = makeEditor()
  })
  afterEach(() => editor.destroy())

  it('round-trips callouts and toggles through HTML', () => {
    const html =
      '<div data-type="callout" data-emoji="📌" class="callout"><span class="callout-emoji" contenteditable="false">📌</span><div class="callout-content"><p>Pinned</p></div></div>' +
      '<div data-type="toggle" data-open="false" class="toggle"><div data-type="toggle-summary" class="toggle-summary">Title</div><div data-type="toggle-content" class="toggle-content"><p>Body</p></div></div>'
    editor.commands.setContent(html)
    // Attribute order differs between parse and serialize; compare the parsed structure.
    const out = editor.getHTML()
    expect(out).toContain('data-emoji="📌"')
    expect(out).toContain('<div class="callout-content"><p>Pinned</p></div>')
    expect(out).toContain('data-open="false"')
    expect(out).toContain('<div data-type="toggle-summary" class="toggle-summary">Title</div><div data-type="toggle-content" class="toggle-content"><p>Body</p></div>')
    expect(editor.getText()).not.toContain('📌')
    const again = makeEditor(out)
    expect(again.getHTML()).toBe(out)
    again.destroy()
  })

  it('wraps the current paragraph in a callout and lifts it back out', () => {
    editor.commands.setContent('<p>Hello</p>')
    editor.commands.setCallout({ emoji: '🔥' })
    expect(editor.getHTML()).toContain('data-emoji="🔥"')
    editor.commands.unsetCallout()
    expect(editor.getHTML()).toBe('<p>Hello</p>')
  })

  it('inserts a toggle with the cursor on its title, and Enter moves into the body', () => {
    editor.commands.insertToggle()
    expect(editor.state.selection.$from.parent.type.name).toBe('toggleSummary')
    editor.commands.insertContent('Plan')
    press(editor, 'Enter', 13)
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(editor.state.selection.$from.node(-1).type.name).toBe('toggleContent')
    expect(editor.getHTML()).toContain('<div data-type="toggle-summary" class="toggle-summary">Plan</div>')
  })

  it('leaves the toggle when Enter is pressed on a trailing empty line', () => {
    editor.commands.setContent(
      '<div data-type="toggle" data-open="true"><div data-type="toggle-summary">Plan</div><div data-type="toggle-content"><p>Body</p><p></p></div></div>'
    )
    // Cursor in the trailing empty paragraph inside the toggle body.
    editor.commands.setTextSelection(editor.state.doc.content.size - 3)
    expect(editor.state.selection.$from.node(-1).type.name).toBe('toggleContent')
    press(editor, 'Enter', 13)
    expect(editor.state.selection.$from.depth).toBe(1)
    expect(editor.getHTML()).toBe(
      '<div data-open="true" data-type="toggle" class="toggle"><div data-type="toggle-summary" class="toggle-summary">Plan</div><div data-type="toggle-content" class="toggle-content"><p>Body</p></div></div><p></p>'
    )
  })

  it('clears everything, toggles included, on select-all and delete', () => {
    editor.commands.setContent(
      '<div data-type="toggle" data-open="true"><div data-type="toggle-summary">Plan</div><div data-type="toggle-content"><p>Body</p></div></div><p>After</p>'
    )
    editor.commands.selectAll()
    press(editor, 'Backspace', 8)
    expect(editor.getHTML()).toBe('<p></p>')
  })

  it('unwraps a toggle when backspacing at the start of its title', () => {
    editor.commands.setContent(
      '<div data-type="toggle" data-open="true"><div data-type="toggle-summary">Keep me</div><div data-type="toggle-content"><p>And me</p></div></div>'
    )
    editor.commands.setTextSelection(2)
    press(editor, 'Backspace', 8)
    expect(editor.getHTML()).toBe('<p>Keep me</p><p>And me</p>')
  })
})

describe('slash table insertion', () => {
  it('replaces the empty slash line with a table and focuses the first cell', () => {
    const editor = makeEditor('<p>Intro</p><p>/tab</p>')
    // Cursor at the end of "/tab"; the slash range covers that text.
    const end = editor.state.doc.content.size - 1
    editor.commands.setTextSelection(end)
    insertTableBlock(editor, { from: end - 4, to: end })
    expect(editor.isActive('table')).toBe(true)
    expect(editor.state.selection.$from.node(-1).type.name).toBe('tableHeader')
    expect(editor.getHTML().startsWith('<p>Intro</p><table')).toBe(true)
    editor.destroy()
  })
})

describe('slash menu items', () => {
  it('filters by title and keywords, and hides headings in simple mode', () => {
    const all = slashItems('ws')
    expect(all.map(i => i.id)).toContain('table')
    expect(slashItems('ws', true).map(i => i.id)).not.toContain('h1')
    const match = (q: string) => all.filter(i => i.title.toLowerCase().includes(q) || i.keywords.some(k => k.includes(q))).map(i => i.id)
    expect(match('check')).toEqual(['todo'])
    expect(match('fold')).toEqual(['toggle'])
  })
})

describe('wikilink matching', () => {
  it('matches an open [[ and stops at the closing brackets', () => {
    expect(matchOpenWikilink('see [[Trip pl')).toEqual({ index: 4, query: 'Trip pl', text: '[[Trip pl' })
    expect(matchOpenWikilink('see [[Trip plan]] and')).toBeNull()
    expect(matchOpenWikilink('see [[Trip plan]] ')).toBeNull()
    expect(matchOpenWikilink('[[')).toEqual({ index: 0, query: '', text: '[[' })
    expect(matchOpenWikilink('plain text')).toBeNull()
  })
})

describe('wikilink targets', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map(t => t.clear()))
    await db.docs.add({ id: 'd1', workspaceId: 'ws', parentId: null, title: 'Trip plan', content: '', createdAt: 1, updatedAt: 1 })
    await db.notes.add({ id: 'n1', workspaceId: 'ws', title: 'Trip packing', content: '', createdAt: 1, updatedAt: 1 })
  })

  it('lists matching docs and notes and offers to create a missing page', async () => {
    const targets = await wikilinkTargets('ws', 'trip')
    expect(targets.map(t => [t.kind, t.title])).toEqual([
      ['note', 'Trip packing'],
      ['doc', 'Trip plan'],
      ['create', 'trip'],
    ])
    expect((await wikilinkTargets('ws', 'Trip plan')).some(t => t.kind === 'create')).toBe(false)
  })
})
