import { Node, mergeAttributes } from '@tiptap/core'
import { AllSelection, TextSelection } from '@tiptap/pm/state'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    toggle: {
      insertToggle: () => ReturnType
    }
  }
}

export const ToggleSummary = Node.create({
  name: 'toggleSummary',
  content: 'inline*',
  defining: true,
  selectable: false,
  isolating: true,
  parseHTML() {
    return [{ tag: 'div[data-type="toggle-summary"]' }, { tag: 'summary' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'toggle-summary', class: 'toggle-summary' }), 0]
  },
})

export const ToggleContent = Node.create({
  name: 'toggleContent',
  content: 'block+',
  defining: true,
  selectable: false,
  parseHTML() {
    return [{ tag: 'div[data-type="toggle-content"]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'toggle-content', class: 'toggle-content' }), 0]
  },
})

// Collapsible block: a summary line and hidden-until-opened content.
export const Toggle = Node.create({
  name: 'toggle',
  group: 'block',
  content: 'toggleSummary toggleContent',
  defining: true,
  isolating: true,
  draggable: true,

  addAttributes() {
    return {
      open: {
        default: true,
        parseHTML: element => element.getAttribute('data-open') !== 'false',
        renderHTML: attributes => ({ 'data-open': String(Boolean(attributes.open)) }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="toggle"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'toggle', class: 'toggle' }), 0]
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node
      const dom = document.createElement('div')
      dom.className = 'toggle'
      dom.dataset.type = 'toggle'
      dom.dataset.open = String(node.attrs.open)
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'toggle-button'
      button.contentEditable = 'false'
      button.setAttribute('aria-label', 'Expand or collapse')
      button.textContent = '▸'
      button.addEventListener('mousedown', event => event.preventDefault())
      button.addEventListener('click', () => {
        const pos = getPos()
        if (typeof pos !== 'number') return
        editor.view.dispatch(editor.view.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, open: !current.attrs.open }))
      })
      const body = document.createElement('div')
      body.className = 'toggle-body'
      dom.append(button, body)
      return {
        dom,
        contentDOM: body,
        update: updated => {
          if (updated.type.name !== 'toggle') return false
          current = updated
          dom.dataset.open = String(updated.attrs.open)
          return true
        },
        ignoreMutation: mutation => mutation.target === button || button.contains(mutation.target),
      }
    }
  },

  addCommands() {
    return {
      insertToggle:
        () =>
        ({ chain, state }) => {
          const { paragraph, toggle, toggleSummary, toggleContent } = state.schema.nodes
          if (!paragraph || !toggle || !toggleSummary || !toggleContent) return false
          return chain()
            .insertContent({
              type: 'toggle',
              attrs: { open: true },
              content: [
                { type: 'toggleSummary' },
                { type: 'toggleContent', content: [{ type: 'paragraph' }] },
              ],
            })
            .command(({ tr }) => {
              // insertContent leaves the cursor in the content; move it to the summary.
              const $from = tr.selection.$from
              for (let depth = $from.depth; depth > 0; depth -= 1) {
                if ($from.node(depth).type.name === 'toggle') {
                  tr.setSelection(TextSelection.create(tr.doc, $from.before(depth) + 2))
                  break
                }
              }
              return true
            })
            .run()
        },
    }
  },

  addKeyboardShortcuts() {
    // Defining wrappers survive "select all, delete" and leave an empty toggle
    // behind, so a whole-document deletion is handled explicitly.
    const clearWholeDocument = () => {
      const { state } = this.editor
      const { selection, doc } = state
      const coversAll = selection instanceof AllSelection || (selection.from <= 1 && selection.to >= doc.content.size - 1 && !selection.empty)
      if (!coversAll) return false
      return this.editor.commands.command(({ tr }) => {
        tr.replaceWith(0, doc.content.size, state.schema.nodes.paragraph.create())
        tr.setSelection(TextSelection.create(tr.doc, 1))
        return true
      })
    }
    return {
      Delete: clearWholeDocument,
      Enter: () => {
        const { state } = this.editor
        const { $from, empty } = state.selection
        if (!empty) return false

        // Enter on the summary opens the toggle and moves into its content.
        if ($from.parent.type.name === 'toggleSummary') {
          const toggleDepth = $from.depth - 1
          const toggle = $from.node(toggleDepth)
          if (toggle.type.name !== 'toggle') return false
          const togglePos = $from.before(toggleDepth)
          const contentInside = togglePos + 1 + toggle.child(0).nodeSize + 1
          return this.editor
            .chain()
            .command(({ tr }) => {
              if (!toggle.attrs.open) tr.setNodeMarkup(togglePos, undefined, { ...toggle.attrs, open: true })
              tr.setSelection(TextSelection.create(tr.doc, contentInside + 1))
              return true
            })
            .scrollIntoView()
            .run()
        }

        // Enter on a trailing empty paragraph leaves the toggle.
        if ($from.parent.type.name === 'paragraph' && $from.parent.content.size === 0 && $from.depth >= 3) {
          const contentDepth = $from.depth - 1
          const content = $from.node(contentDepth)
          if (content.type.name !== 'toggleContent' || content.childCount < 2) return false
          if ($from.index(contentDepth) !== content.childCount - 1) return false
          const toggleDepth = contentDepth - 1
          const paragraphPos = $from.before()
          const toggleEnd = $from.after(toggleDepth)
          return this.editor.commands.command(({ tr }) => {
            tr.delete(paragraphPos, paragraphPos + $from.parent.nodeSize)
            const after = tr.mapping.map(toggleEnd)
            tr.insert(after, state.schema.nodes.paragraph.create())
            tr.setSelection(TextSelection.create(tr.doc, after + 1))
            return true
          })
        }
        return false
      },
      Backspace: () => {
        if (clearWholeDocument()) return true
        const { state } = this.editor
        const { $from, empty } = state.selection
        // Backspace at the start of the summary unwraps the toggle.
        if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== 'toggleSummary') return false
        const toggleDepth = $from.depth - 1
        const toggle = $from.node(toggleDepth)
        if (toggle.type.name !== 'toggle') return false
        const togglePos = $from.before(toggleDepth)
        return this.editor.commands.command(({ tr }) => {
          const summary = state.schema.nodes.paragraph.create(null, toggle.child(0).content)
          const blocks = [summary, ...toggle.child(1).children]
          tr.replaceWith(togglePos, togglePos + toggle.nodeSize, blocks)
          tr.setSelection(TextSelection.create(tr.doc, togglePos + 1))
          return true
        })
      },
    }
  },
})
