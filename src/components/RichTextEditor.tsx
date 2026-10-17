import { useEditor, EditorContent, BubbleMenu, FloatingMenu } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { common, createLowlight } from 'lowlight'
import Highlight from '@tiptap/extension-highlight'
import { TextStyle } from '@tiptap/extension-text-style'
import { Color } from '@tiptap/extension-color'
import Underline from '@tiptap/extension-underline'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableHeader from '@tiptap/extension-table-header'
import TableCell from '@tiptap/extension-table-cell'
import { useEffect } from 'react'
import { useWorkspaceId } from '../lib/workspaceContext'
import { Callout } from './editor/Callout'
import { Toggle, ToggleContent, ToggleSummary } from './editor/Toggle'
import { LocalImage, insertImageFiles, pickAndInsertImage } from './editor/LocalImage'
import { DragHandle } from './editor/DragHandle'
import { SlashCommand } from './editor/SlashCommand'
import { Wikilink } from './editor/Wikilink'
import './editor/editor.css'

type RichTextEditorProps = {
  content: string
  onChange: (html: string) => void
  onCreateTask?: (text: string) => void
  editable?: boolean
  simple?: boolean
  className?: string
  autoFocus?: boolean
  workspaceId?: string
}

const lowlight = createLowlight(common)

export function RichTextEditor({
  content,
  onChange,
  onCreateTask,
  editable = true,
  simple = false,
  className = '',
  autoFocus = false,
  workspaceId: explicitWorkspaceId,
}: RichTextEditorProps) {
  const contextWorkspaceId = useWorkspaceId()
  const workspaceId = explicitWorkspaceId ?? contextWorkspaceId
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: simple ? false : undefined,
        bulletList: simple ? false : undefined,
        orderedList: simple ? false : undefined,
        codeBlock: false, // we use lowlight
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-blue-600 underline cursor-pointer',
        },
      }),
      CodeBlockLowlight.configure({
        lowlight,
        HTMLAttributes: {
          class: 'bg-gray-900 text-gray-100 p-3 rounded-md font-mono text-sm my-2',
        },
      }),
      Highlight,
      TextStyle,
      Color,
      Underline,
      TaskList.configure({ HTMLAttributes: { class: 'task-list list-none p-0' } }),
      TaskItem.configure({ nested: true, HTMLAttributes: { class: 'task-item flex items-start gap-2' } }),
      Placeholder.configure({
        placeholder: ({ node }) => {
          // Wrappers (toggle, callout, cells) get no hint of their own; their text blocks do.
          if (!node.isTextblock) return ''
          if (node.type.name === 'toggleSummary') return 'Toggle title'
          if (node.type.name === 'heading') return 'Heading'
          return simple ? 'Write, or type / for blocks' : 'Write, type / for blocks, or [[ to link a page'
        },
        includeChildren: true,
      }),
      ...(simple ? [] : [Table.configure({ resizable: true, lastColumnResizable: false }), TableRow, TableHeader, TableCell]),
      LocalImage.configure({ inline: false, allowBase64: false }),
      Callout,
      Toggle,
      ToggleSummary,
      ToggleContent,
      SlashCommand.configure({ workspaceId, simple }),
      Wikilink.configure({ workspaceId }),
      ...(simple ? [] : [DragHandle]),
    ],
    content,
    editable,
    autofocus: autoFocus,
    editorProps: {
      attributes: {
        class: `prose prose-sm max-w-none focus:outline-none min-h-[2rem] ${className}`,
      },
      // Images pasted or dropped in are stored locally and inserted where they land.
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files
        if (!files?.length || !editor) return false
        if (!Array.from(files).some(file => file.type.startsWith('image/'))) return false
        event.preventDefault()
        void insertImageFiles(editor, workspaceId, files)
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = event.dataTransfer?.files
        if (moved || !files?.length || !editor) return false
        if (!Array.from(files).some(file => file.type.startsWith('image/'))) return false
        event.preventDefault()
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
        void insertImageFiles(editor, workspaceId, files, coords?.pos)
        return true
      },
    },
    onUpdate({ editor }) {
      onChange(editor.getHTML())
    },
  })

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      if (!editor.isFocused) {
        editor.commands.setContent(content)
      }
    }
  }, [content, editor])

  useEffect(() => {
    editor?.setEditable(editable)
  }, [editable, editor])

  if (!editor) {
    return null
  }

  const toolbarButton = (label: string, active: boolean, run: () => void, title?: string) => (
    <button
      type="button"
      className={`rounded px-2 py-1 hover:bg-slate-100 ${active ? 'bg-slate-200' : ''}`}
      onClick={run}
      title={title}
    >
      {label}
    </button>
  )

  return (
    <div className="rich-text-editor relative">
      {editable && (
        <div className={`mb-2 flex flex-wrap gap-1 border-b border-slate-200 pb-2 ${simple ? 'hidden' : ''}`}>
          {toolbarButton('B', editor.isActive('bold'), () => editor.chain().focus().toggleBold().run(), 'Bold')}
          {toolbarButton('I', editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run(), 'Italic')}
          {toolbarButton('U', editor.isActive('underline'), () => editor.chain().focus().toggleUnderline().run(), 'Underline')}
          {toolbarButton('H', editor.isActive('highlight'), () => editor.chain().focus().toggleHighlight().run(), 'Highlight')}
          <div className="editor-toolbar-sep" />
          {toolbarButton('☑', editor.isActive('taskList'), () => editor.chain().focus().toggleTaskList().run(), 'To-do list')}
          {toolbarButton('</>', editor.isActive('codeBlock'), () => editor.chain().focus().toggleCodeBlock().run(), 'Code block')}
          {toolbarButton('💡', editor.isActive('callout'), () => editor.chain().focus().toggleCallout().run(), 'Callout')}
          {toolbarButton('▸', editor.isActive('toggle'), () => editor.chain().focus().insertToggle().run(), 'Toggle')}
          {toolbarButton('⊞', editor.isActive('table'), () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), 'Table')}
          {toolbarButton('🖼', false, () => pickAndInsertImage(editor, workspaceId), 'Image from this device')}
          <span className="ml-auto self-center text-xs" style={{ color: 'var(--text-tertiary)' }}>
            / for blocks · [[ to link
          </span>
        </div>
      )}

      {/* Always mounted: the floating menus below are moved to <body> by tippy,
          so React must never need to insert a new sibling in front of them. */}
      {editable && (
        <div className="editor-table-tools" role="toolbar" aria-label="Table tools" hidden={!editor.isActive('table')}>
          <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>+ Row</button>
          <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>+ Column</button>
          <button type="button" onClick={() => editor.chain().focus().deleteRow().run()}>− Row</button>
          <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()}>− Column</button>
          <button type="button" onClick={() => editor.chain().focus().toggleHeaderRow().run()}>Header row</button>
          <button type="button" onClick={() => editor.chain().focus().mergeOrSplit().run()}>Merge / split</button>
          <button type="button" onClick={() => editor.chain().focus().deleteTable().run()}>Delete table</button>
        </div>
      )}

      {editable && (
        <FloatingMenu editor={editor} tippyOptions={{ duration: 100 }} className="flex gap-1 rounded bg-white p-1 shadow-lg border border-slate-200">
          {!simple && toolbarButton('H1', editor.isActive('heading', { level: 1 }), () => editor.chain().focus().toggleHeading({ level: 1 }).run())}
          {!simple && toolbarButton('H2', editor.isActive('heading', { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run())}
          {!simple && toolbarButton('• List', editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run())}
          {toolbarButton('☑ List', editor.isActive('taskList'), () => editor.chain().focus().toggleTaskList().run())}
          {toolbarButton('💡', editor.isActive('callout'), () => editor.chain().focus().setCallout().run(), 'Callout')}
          {toolbarButton('▸', false, () => editor.chain().focus().insertToggle().run(), 'Toggle')}
        </FloatingMenu>
      )}

      {/* Bubble menu for quick formatting on selection */}
      {editable && (
        <BubbleMenu editor={editor} tippyOptions={{ duration: 100 }} className="flex gap-1 rounded bg-white p-1 shadow-lg border border-slate-200">
          {toolbarButton('B', editor.isActive('bold'), () => editor.chain().focus().toggleBold().run())}
          {toolbarButton('I', editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run())}
          {toolbarButton('S', editor.isActive('strike'), () => editor.chain().focus().toggleStrike().run())}
          {toolbarButton('H', editor.isActive('highlight'), () => editor.chain().focus().toggleHighlight().run())}
          {onCreateTask && (
            <>
              <div className="mx-1 w-px bg-slate-200" />
              <button
                type="button"
                className="rounded px-2 py-0.5 text-xs font-medium text-blue-600 hover:bg-blue-50"
                onClick={() => {
                  const selection = editor.state.selection
                  const text = selection.content().content.textBetween(0, selection.content().size, ' ')
                  if (text) onCreateTask(text)
                }}
              >
                + Task
              </button>
            </>
          )}
        </BubbleMenu>
      )}

      <EditorContent editor={editor} />
    </div>
  )
}
