import Image from '@tiptap/extension-image'
import type { Editor } from '@tiptap/core'
import { attachmentIdFromSrc, attachmentSrc, getAttachmentUrl, saveAttachment } from '../../lib/attachments'

// Images live in IndexedDB; the node keeps an atlas-attachment:<id> src and the
// view swaps in an object URL. Remote https images still work as plain <img>.
export const LocalImage = Image.extend({
  draggable: true,

  addNodeView() {
    return ({ node }) => {
      const figure = document.createElement('figure')
      figure.className = 'editor-image'
      const img = document.createElement('img')
      img.alt = node.attrs.alt ?? ''
      if (node.attrs.title) img.title = node.attrs.title
      const id = attachmentIdFromSrc(node.attrs.src)
      if (id) {
        figure.classList.add('is-loading')
        void getAttachmentUrl(id).then(url => {
          figure.classList.remove('is-loading')
          if (url) img.src = url
          else {
            figure.classList.add('is-missing')
            img.alt = 'This image is no longer stored on this device'
          }
        })
      } else {
        img.src = node.attrs.src
      }
      figure.append(img)
      return {
        dom: figure,
        selectNode: () => figure.classList.add('ProseMirror-selectednode'),
        deselectNode: () => figure.classList.remove('ProseMirror-selectednode'),
        update: updated => {
          if (updated.type.name !== node.type.name || updated.attrs.src !== node.attrs.src) return false
          img.alt = updated.attrs.alt ?? ''
          return true
        },
      }
    }
  },
})

export async function insertImageFiles(editor: Editor, workspaceId: string, files: Iterable<File>, pos?: number) {
  const images = Array.from(files).filter(file => file.type.startsWith('image/'))
  if (!images.length) return false
  for (const file of images) {
    try {
      const saved = await saveAttachment(workspaceId, file, file.name)
      const content = { type: 'image', attrs: { src: attachmentSrc(saved.id), alt: file.name.replace(/\.[^.]+$/, '') } }
      if (typeof pos === 'number') editor.chain().focus().insertContentAt(pos, content).run()
      else editor.chain().focus().insertContent(content).run()
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'The image could not be added.')
    }
  }
  return true
}

export function pickAndInsertImage(editor: Editor, workspaceId: string) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.multiple = true
  input.addEventListener('change', () => {
    if (input.files?.length) void insertImageFiles(editor, workspaceId, input.files)
  })
  input.click()
}
