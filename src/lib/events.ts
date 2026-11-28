// Global command actions
export function emitOpenQuickPalette() {
  const ev = new CustomEvent('open-quick-palette')
  window.dispatchEvent(ev)
}

export function onOpenQuickPalette(listener: () => void) {
  const handler = () => listener()
  window.addEventListener('open-quick-palette', handler as EventListener)
  return () => window.removeEventListener('open-quick-palette', handler as EventListener)
}

export function emitCreateTable() {
  const ev = new CustomEvent('create-table')
  window.dispatchEvent(ev)
}

export function onCreateTable(listener: () => void) {
  const handler = () => listener()
  window.addEventListener('create-table', handler as EventListener)
  return () => window.removeEventListener('create-table', handler as EventListener)
}

export function emitCreateTaskList() {
  const ev = new CustomEvent('create-task-list')
  window.dispatchEvent(ev)
}

export function onCreateTaskList(listener: () => void) {
  const handler = () => listener()
  window.addEventListener('create-task-list', handler as EventListener)
  return () => window.removeEventListener('create-task-list', handler as EventListener)
}

// Quick add: any page can open the capture dialog, optionally prefilled.
export type QuickAddDetail = {
  type?: 'task' | 'idea' | 'note' | 'event' | 'video' | 'chat'
  areaId?: string
  date?: string
  projectId?: string
  text?: string
}

export function emitOpenQuickAdd(detail: QuickAddDetail = {}) {
  window.dispatchEvent(new CustomEvent<QuickAddDetail>('open-quick-add', { detail }))
}

export function onOpenQuickAdd(listener: (detail: QuickAddDetail) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<QuickAddDetail>).detail ?? {})
  window.addEventListener('open-quick-add', handler)
  return () => window.removeEventListener('open-quick-add', handler)
}
