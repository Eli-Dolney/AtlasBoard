// Every page, its hash prefix, and its breadcrumb title. Order matters only
// where one prefix could start another; none do today.
export const ROUTES = {
  dashboard: 'Today',
  inbox: 'Inbox & Ideas',
  projects: 'Projects',
  journal: 'Journal',
  review: 'Weekly review',
  categories: 'Categories',
  overview: 'Overview',
  mind: 'Mind Map',
  tables: 'Tables',
  tasks: 'Tasks',
  graph: 'Graph View',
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
