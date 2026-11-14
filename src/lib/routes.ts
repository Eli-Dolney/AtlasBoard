// Every page, its hash prefix, and its breadcrumb title. Order matters only
// where one prefix could start another; none do today.
// Ids are part of saved links, so they stay even where the label moved on:
// 'dashboard' is the Today page and 'overview' is the stats overview.
export const ROUTES = {
  dashboard: 'Today',
  inbox: 'Inbox & Ideas',
  projects: 'Projects',
  journal: 'Journal',
  review: 'Weekly review',
  categories: 'Categories',
  area: 'Category',
  overview: 'Overview',
  mind: 'Boards',
  tables: 'Tables',
  tasks: 'Tasks',
  graph: 'Connections',
  templates: 'Templates',
  notes: 'Notes',
  calendar: 'Calendar',
  focus: 'Focus Timer',
  habits: 'Habits',
  goals: 'Goals',
  gantt: 'Timeline',
  gallery: 'Gallery',
  docs: 'Documents',
} as const
export type Route = keyof typeof ROUTES
const ROUTE_IDS = Object.keys(ROUTES) as Route[]

// "#/tasks/anything" -> 'tasks'; unknown or empty -> 'dashboard'.
export function routeFromHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '')
  return ROUTE_IDS.find(id => id !== 'dashboard' && path.startsWith(id)) ?? 'dashboard'
}

// Hashes are "#/<route>[/<segment>...]": "#/docs/<docId>", "#/tasks/<taskId>",
// "#/tasks/list/<listId>", "#/mind/<boardId>/node/<nodeId>",
// "#/mind/<boardId>/template/<templateId>", "#/area/<areaId>" (a category's hub).
// Segments are URI-encoded.
export type ParsedHash = { route: Route; params: string[] }

export function parseHash(hash: string): ParsedHash {
  const path = hash.replace(/^#\/?/, '')
  const segments = path.split('/').filter(Boolean).map(segment => {
    try {
      return decodeURIComponent(segment)
    } catch {
      return segment
    }
  })
  const route = routeFromHash(hash)
  const params = segments[0] === route ? segments.slice(1) : []
  return { route, params }
}

export const hashFor = (route: Route, ...params: (string | undefined | null)[]) =>
  `#/${[route, ...params.filter((p): p is string => !!p).map(encodeURIComponent)].join('/')}`

// Updates the hash without adding a history entry or firing hashchange;
// used when a page records its own selection in the address.
export function replaceHash(hash: string) {
  if (typeof window === 'undefined' || window.location.hash === hash) return
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${hash}`)
}
