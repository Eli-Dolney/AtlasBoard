import { Extension } from '@tiptap/core'
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state'

// A grip that appears beside the hovered top-level block. Dragging it hands
// ProseMirror a move of that block; clicking selects the block. The button
// lives on document.body (fixed position) so React never sees it in the tree.
export const DragHandle = Extension.create({
  name: 'atlasDragHandle',

  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('atlasDragHandle'),
        view(view) {
          const container = view.dom.parentElement
          if (!container || typeof document === 'undefined') return {}
          let targetPos: number | null = null
          const handle = document.createElement('button')
          handle.type = 'button'
          handle.className = 'editor-drag-handle'
          handle.draggable = true
          handle.contentEditable = 'false'
          handle.title = 'Drag to move, click to select'
          handle.setAttribute('aria-hidden', 'true')
          handle.tabIndex = -1
          handle.textContent = '⋮⋮'
          handle.style.display = 'none'
          document.body.appendChild(handle)

          const hide = () => {
            handle.style.display = 'none'
            targetPos = null
          }

          const locate = (event: MouseEvent) => {
            if (!editor.isEditable) return hide()
            const editorRect = view.dom.getBoundingClientRect()
            if (event.clientX < editorRect.left - 48 || event.clientX > editorRect.right || event.clientY < editorRect.top || event.clientY > editorRect.bottom) return hide()
            const coords = view.posAtCoords({ left: editorRect.left + 4, top: event.clientY })
            if (!coords) return hide()
            const probe = coords.inside >= 0 ? coords.inside : coords.pos
            let pos: number
            try {
              const $probe = view.state.doc.resolve(probe)
              pos = $probe.depth === 0 ? probe : $probe.before(1)
            } catch {
              return hide()
            }
            if (pos < 0 || pos >= view.state.doc.content.size) return hide()
            const dom = view.nodeDOM(pos)
            if (!(dom instanceof HTMLElement)) return hide()
            targetPos = pos
            const blockRect = dom.getBoundingClientRect()
            handle.style.display = 'flex'
            handle.style.top = `${blockRect.top + 2}px`
            handle.style.left = `${blockRect.left - 26}px`
          }

          handle.addEventListener('mousedown', event => event.preventDefault())
          handle.addEventListener('click', () => {
            if (targetPos === null) return
            view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, targetPos)))
            view.focus()
          })
          handle.addEventListener('dragstart', event => {
            if (targetPos === null || !event.dataTransfer) return
            const selection = NodeSelection.create(view.state.doc, targetPos)
            view.dispatch(view.state.tr.setSelection(selection))
            view.dragging = { slice: selection.content(), move: true }
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/html', '')
            const dom = view.nodeDOM(targetPos)
            if (dom instanceof HTMLElement) event.dataTransfer.setDragImage(dom, 0, 0)
          })
          handle.addEventListener('dragend', hide)
          const onLeave = (event: MouseEvent) => {
            if (event.relatedTarget !== handle) hide()
          }
          container.addEventListener('mousemove', locate)
          container.addEventListener('mouseleave', onLeave)
          window.addEventListener('scroll', hide, true)
          return {
            destroy() {
              container.removeEventListener('mousemove', locate)
              container.removeEventListener('mouseleave', onLeave)
              window.removeEventListener('scroll', hide, true)
              handle.remove()
            },
          }
        },
      }),
    ]
  },
})
