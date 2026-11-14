import { hashFor, parseHash, type Route } from './routes'

export type AtlasItemType = 'task' | 'event' | 'note' | 'doc' | 'goal' | 'project' | 'idea' | 'journal'

export const ITEM_ROUTES: Record<AtlasItemType, Route> = {
  task: 'tasks',
  event: 'calendar',
  note: 'notes',
  doc: 'docs',
  goal: 'goals',
  project: 'projects',
  idea: 'inbox',
  journal: 'journal',
}

// First segments that mean something other than "an item id".
const RESERVED = new Set(['list', 'node', 'template'])

// Jumps to an item on its page: the id travels in the hash, so the link can
// be bookmarked and the page reacts to hashchange like any other navigation.
export function openAtlasItem(type: AtlasItemType, id: string) {
  window.location.hash = hashFor(ITEM_ROUTES[type], id)
}

export const itemHash = (type: AtlasItemType, id?: string | null) => hashFor(ITEM_ROUTES[type], id ?? undefined)

// The item id in the current hash for this type's page, if any.
export function itemIdFromHash(type: AtlasItemType, hash = typeof window !== 'undefined' ? window.location.hash : '') {
  const { route, params } = parseHash(hash)
  if (route !== ITEM_ROUTES[type] || !params[0] || RESERVED.has(params[0])) return null
  return params[0]
}

// A category's hub page: everything in that life area in one place.
export const areaHash = (areaId: string) => hashFor('area', areaId)
