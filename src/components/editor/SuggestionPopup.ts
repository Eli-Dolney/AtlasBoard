import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion'

export type SuggestionItem = { id: string; title: string; subtitle?: string; icon?: string }

// Plain-DOM popup shared by the slash menu and wikilink picker.
export function createSuggestionRenderer<T extends SuggestionItem>(options: { emptyText: string; className?: string }) {
  return () => {
    let element: HTMLDivElement | null = null
    let items: T[] = []
    let selected = 0
    let command: (item: T) => void = () => {}

    const render = () => {
      if (!element) return
      element.innerHTML = ''
      if (!items.length) {
        const empty = document.createElement('div')
        empty.className = 'suggestion-empty'
        empty.textContent = options.emptyText
        element.append(empty)
        return
      }
      items.forEach((item, index) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = `suggestion-item${index === selected ? ' is-selected' : ''}`
        if (item.icon) {
          const icon = document.createElement('span')
          icon.className = 'suggestion-icon'
          icon.textContent = item.icon
          button.append(icon)
        }
        const text = document.createElement('span')
        text.className = 'suggestion-text'
        const title = document.createElement('span')
        title.textContent = item.title
        text.append(title)
        if (item.subtitle) {
          const subtitle = document.createElement('small')
          subtitle.textContent = item.subtitle
          text.append(subtitle)
        }
        button.append(text)
        button.addEventListener('mousedown', event => event.preventDefault())
        button.addEventListener('click', () => command(item))
        element!.append(button)
      })
      element.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' })
    }

    const position = (clientRect: SuggestionProps['clientRect']) => {
      const rect = clientRect?.()
      if (!element || !rect) return
      element.style.left = `${Math.min(rect.left, window.innerWidth - element.offsetWidth - 8)}px`
      const below = rect.bottom + 4
      element.style.top =
        below + element.offsetHeight + 8 > window.innerHeight ? `${Math.max(8, rect.top - element.offsetHeight - 4)}px` : `${below}px`
    }

    return {
      onStart: (props: SuggestionProps<T>) => {
        element = document.createElement('div')
        element.className = `suggestion-popup ${options.className ?? ''}`.trim()
        element.setAttribute('role', 'listbox')
        document.body.append(element)
        items = props.items
        selected = 0
        command = props.command
        render()
        position(props.clientRect)
      },
      onUpdate: (props: SuggestionProps<T>) => {
        items = props.items
        command = props.command
        selected = Math.min(selected, Math.max(0, items.length - 1))
        render()
        position(props.clientRect)
      },
      onKeyDown: ({ event }: SuggestionKeyDownProps) => {
        if (!element) return false
        if (event.key === 'ArrowDown') {
          selected = items.length ? (selected + 1) % items.length : 0
          render()
          return true
        }
        if (event.key === 'ArrowUp') {
          selected = items.length ? (selected - 1 + items.length) % items.length : 0
          render()
          return true
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          if (!items[selected]) return false
          command(items[selected])
          return true
        }
        if (event.key === 'Escape') {
          element.remove()
          element = null
          return true
        }
        return false
      },
      onExit: () => {
        element?.remove()
        element = null
      },
    }
  }
}
