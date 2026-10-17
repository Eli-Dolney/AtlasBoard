import { Node, mergeAttributes } from '@tiptap/core'

export const CALLOUT_EMOJIS = ['💡', '📌', '⚠️', '✅', '❓', '🔥', '📝', '💜']

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { emoji?: string }) => ReturnType
      toggleCallout: () => ReturnType
      unsetCallout: () => ReturnType
    }
  }
}

// A highlighted block with a clickable emoji, like Notion's callout.
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      emoji: {
        default: '💡',
        parseHTML: element => element.getAttribute('data-emoji') || '💡',
        renderHTML: attributes => ({ 'data-emoji': attributes.emoji }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]', contentElement: 'div.callout-content' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'callout', class: 'callout' }),
      ['span', { class: 'callout-emoji', contenteditable: 'false' }, HTMLAttributes['data-emoji']],
      ['div', { class: 'callout-content' }, 0],
    ]
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node
      const dom = document.createElement('div')
      dom.className = 'callout'
      dom.dataset.type = 'callout'
      dom.dataset.emoji = node.attrs.emoji
      const emoji = document.createElement('button')
      emoji.type = 'button'
      emoji.className = 'callout-emoji'
      emoji.contentEditable = 'false'
      emoji.title = 'Change icon'
      emoji.textContent = node.attrs.emoji
      emoji.addEventListener('mousedown', event => event.preventDefault())
      emoji.addEventListener('click', () => {
        const pos = getPos()
        if (typeof pos !== 'number') return
        const next = CALLOUT_EMOJIS[(CALLOUT_EMOJIS.indexOf(current.attrs.emoji) + 1) % CALLOUT_EMOJIS.length]
        editor.view.dispatch(editor.view.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, emoji: next }))
      })
      const content = document.createElement('div')
      content.className = 'callout-content'
      dom.append(emoji, content)
      return {
        dom,
        contentDOM: content,
        update: updated => {
          if (updated.type.name !== 'callout') return false
          current = updated
          emoji.textContent = updated.attrs.emoji
          dom.dataset.emoji = updated.attrs.emoji
          return true
        },
        ignoreMutation: mutation => mutation.target === emoji || emoji.contains(mutation.target),
      }
    }
  },

  addCommands() {
    return {
      setCallout:
        attrs =>
        ({ commands }) =>
          commands.wrapIn(this.name, attrs),
      toggleCallout:
        () =>
        ({ commands }) =>
          commands.toggleWrap(this.name),
      unsetCallout:
        () =>
        ({ commands }) =>
          commands.lift(this.name),
    }
  },
})
