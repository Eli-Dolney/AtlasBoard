import './styles.css'
import './planner.css'
import './components/quickAdd.css'
import React, { lazy, Suspense, useEffect, useState } from 'react'
import AreaFilter from './components/AreaFilter'
import { db } from './lib/db'
import { useLiveQuery } from 'dexie-react-hooks'
import { AreaSelectionProvider } from './lib/areaSelection'
import type { Command } from './components/CommandMenu'
import { emitCreateTable, emitCreateTaskList, onOpenQuickAdd, type QuickAddDetail } from './lib/events'
import type { CaptureResult } from './lib/capture'
import { getCaptureDate } from './lib/captureContext'
import type { SearchResult } from './lib/search'
import { areaHash, openAtlasItem } from './lib/navigation'
import { createMindMapForTemplate } from './lib/mindmapCreation'
import { useSyncStatus } from './lib/sync/syncManager'
import { ROUTES, hashFor, parseHash, type Route } from './lib/routes'
import { ensureWorkspaceReady, getActiveWorkspaceId, setActiveWorkspaceId } from './lib/workspace'
import { defaultAreaId } from './lib/lifeBootstrap'
import { WorkspaceProvider } from './components/WorkspaceProvider'
import WorkspaceSwitcher from './components/WorkspaceSwitcher'

const ProjectsPage = lazy(() => import('./features/planner/ProjectsPage'))
const InboxPage = lazy(() => import('./features/planner/InboxPage'))
const JournalPage = lazy(() => import('./features/planner/JournalPage'))
const WeeklyReviewPage = lazy(() => import('./features/review/WeeklyReviewPage'))
const Categories = lazy(() => import('./features/planner/PlannerShared').then(m => ({default: m.Categories})))
const FocusRuntime = lazy(() => import('./features/focus/FocusClock').then(m => ({default:m.FocusRuntime})))
const MindMapsPage = lazy(() => import('./features/boards/MindMapsPage'))
const TasksPage = lazy(() => import('./features/tasks/TasksPage'))
const TablesView = lazy(() => import('./features/tables/TablesView'))
const GraphPage = lazy(() => import('./features/graph/GraphPage'))
const OverviewPage = lazy(() => import('./features/dashboard/OverviewPage'))
const TodayPage = lazy(() => import('./features/dashboard/TodayPage'))
const TemplatesPage = lazy(() => import('./features/templates/TemplatesPage'))
const NotesPage = lazy(() => import('./features/notes/NotesPage'))
const CalendarPage = lazy(() => import('./features/calendar/CalendarPage'))
const FocusPage = lazy(() => import('./features/focus/FocusPage'))
const HabitsPage = lazy(() => import('./features/habits/HabitsPage'))
const GoalsPage = lazy(() => import('./features/goals/GoalsPage'))
const GanttView = lazy(() => import('./features/tasks/GanttView'))
const GalleryView = lazy(() => import('./features/tables/GalleryView'))
const DocsPage = lazy(() => import('./features/docs/DocsPage'))
const SearchDialog = lazy(() => import('./components/SearchDialog').then(module => ({default:module.SearchDialog})))
const CommandMenu = lazy(() => import('./components/CommandMenu'))
const SettingsModal = lazy(() => import('./components/SettingsModal').then(module => ({default:module.SettingsModal})))
const PomodoroTimer = lazy(() => import('./components/PomodoroTimer').then(module => ({default:module.PomodoroTimer})))
const RewardToast = lazy(() => import('./components/RewardToast'))
const AreaHubPage = lazy(() => import('./features/areas/AreaHubPage'))
const QuickAddDialog = lazy(() => import('./components/QuickAddDialog'))

// What quick add starts as on each page; everywhere else it is a task.
const QUICK_ADD_TYPES: Partial<Record<Route, NonNullable<QuickAddDetail['type']>>> = { inbox: 'idea', notes: 'note', calendar: 'event' }

const isTyping = () => {
  const el = document.activeElement as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}


type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// Navigation sections for sidebar
const navSections = [
  { id: 'daily', title: 'YOUR WORKSPACE', items: [
    { id: 'dashboard', label: 'Today', icon: '◉' },
    { id: 'inbox', label: 'Inbox & Ideas', icon: '▱' },
    { id: 'projects', label: 'Projects', icon: '◫' },
    { id: 'tasks', label: 'Tasks', icon: '✓' },
    { id: 'calendar', label: 'Calendar', icon: '▦' },
    { id: 'journal', label: 'Journal', icon: '☾' },
    { id: 'review', label: 'Weekly review', icon: '◴' },
    { id: 'focus', label: 'Focus', icon: '◷' },
    { id: 'mind', label: 'Boards', icon: '⌘' },
  ]},
  { id: 'library', title: 'LIBRARY', items: [
    { id: 'notes', label: 'Notes', icon: '▤' }, { id: 'docs', label: 'Documents', icon: '▧' },
    { id: 'habits', label: 'Habits', icon: '↻' }, { id: 'goals', label: 'Goals', icon: '◎' },
    { id: 'tables', label: 'Tables', icon: '▦' }, { id: 'graph', label: 'Connections', icon: '⌁' },
    { id: 'gantt', label: 'Timeline', icon: '↔' }, { id: 'gallery', label: 'Gallery', icon: '▣' },
    { id: 'templates', label: 'Templates', icon: '▥' }, { id: 'overview', label: 'Overview', icon: '◫' },
  ]},
]

function App() {
  // The active workspace is remembered per browser; everything below is scoped to it.
  const [workspaceId, setWorkspaceId] = useState(getActiveWorkspaceId)
  const [settingsTab, setSettingsTab] = useState<'data' | 'workspaces'>('data')
  const areaFilterKey = (id: string) => `atlas-area-filter:${id}`
  const loadAreaFilter = (id: string): string[] => {
    try {
      return JSON.parse(localStorage.getItem(areaFilterKey(id)) || '[]')
    } catch {
      return []
    }
  }

  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 760)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const resize = () => setSidebarOpen(!media.matches)
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pomodoroOpen, setPomodoroOpen] = useState(false)
  const [quickAdd, setQuickAdd] = useState<QuickAddDetail | null>(null)
  const [captured, setCaptured] = useState<CaptureResult | null>(null)
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [rewardsReady,setRewardsReady]=useState(false)
  const [selectedAreas, setSelectedAreas] = useState<string[]>(() => loadAreaFilter(getActiveWorkspaceId()))
  const areas = useLiveQuery(() => db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'), [workspaceId], [])
  const sync = useSyncStatus()
  useEffect(() => { void ensureWorkspaceReady(workspaceId) }, [workspaceId])
  useEffect(() => { localStorage.setItem(areaFilterKey(workspaceId), JSON.stringify(selectedAreas)) }, [selectedAreas, workspaceId])
  const switchWorkspace = (id: string) => {
    void ensureWorkspaceReady(id).then(() => {
      setActiveWorkspaceId(id)
      setWorkspaceId(id)
      setSelectedAreas(loadAreaFilter(id))
      setSettingsOpen(false)
      navigate('dashboard')
    })
  }
  useEffect(()=>{const id=window.setTimeout(()=>setRewardsReady(true),1200);return()=>window.clearTimeout(id)},[])
  useEffect(() => {
    const onInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onInstallPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onInstallPrompt)
  }, [])
  // The whole hash is kept, not just the page, so moving between two items on the same page re-renders.
  const [hash, setHash] = useState(() => window.location.hash)
  const { route, params: routeParams } = parseHash(hash)

  const navigate = (to: Route) => {
    window.location.hash = `/${to}`
    if (window.innerWidth <= 760) setSidebarOpen(false)
  }

  useEffect(() => {
    const onHash = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => onOpenQuickAdd(detail => setQuickAdd(detail)), [])
  useEffect(() => {
    if (!captured) return
    const id = window.setTimeout(() => setCaptured(null), 6000)
    return () => window.clearTimeout(id)
  }, [captured])

  // Cmd+K opens global content search; Shift+Cmd+K opens app commands;
  // Cmd+J (or plain Q when not typing) opens quick add.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey
      if (isMod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setQuickAdd(current => current ?? {})
        return
      }
      if (!isMod && !e.altKey && e.key.toLowerCase() === 'q' && !isTyping() && !document.querySelector('.modal-overlay')) {
        e.preventDefault()
        setQuickAdd({})
        return
      }
      if (isMod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (e.shiftKey) setCmdOpen(true)
        else setSearchOpen(true)
      }
      // Cmd+, for settings
      if (isMod && e.key === ',') {
        e.preventDefault()
        setSettingsOpen(true)
      }
      // Cmd+B toggle sidebar
      if (isMod && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setSidebarOpen(v => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const handleSearchResult = (result: SearchResult) => {
    if ((result.type === 'board' || result.type === 'node') && result.boardId) {
      window.location.hash = result.nodeId ? hashFor('mind', result.boardId, 'node', result.nodeId) : hashFor('mind', result.boardId)
      return
    }
    if (result.type === 'list') {
      window.location.hash = result.listId ? hashFor('tasks', 'list', result.listId) : hashFor('tasks')
      return
    }
    if (result.type === 'task' && result.itemId) {
      openAtlasItem('task', result.itemId)
      return
    }
    if(result.itemId&&(result.type==='event'||result.type==='goal'||result.type==='note'||result.type==='doc'||result.type==='project'||result.type==='idea'||result.type==='journal')){openAtlasItem(result.type,result.itemId);return}
    const routes: Partial<Record<SearchResult['type'], Route>> = {habit:'habits'}
    const target=routes[result.type]
    if(target) navigate(target)
  }

  const handleTemplateSelect = async (templateId: string, templateName?:string) => {
    // Templates always start a fresh map, protecting the user's current web.
    const boardId = await createMindMapForTemplate(workspaceId,selectedAreas[0]||defaultAreaId(workspaceId),templateName||'New Mind Map')
    // The new map opens with the template id in the address; the canvas applies it once loaded.
    window.location.hash = hashFor('mind', boardId, 'template', templateId)
  }

  const commands: Command[] = [
    { id: 'quick', label: 'Quick add: task, idea, note or event', hint: '⌘J', run: () => setQuickAdd({}) },
    { id: 'capture-idea', label: 'Capture an idea', run: () => setQuickAdd({ type: 'idea' }) },
    { id: 'nav-inbox', label: 'Go to Inbox & Ideas', run: () => navigate('inbox') },
    { id: 'nav-projects', label: 'Go to Projects', run: () => navigate('projects') },
    { id: 'nav-journal', label: 'Open your Journal', run: () => navigate('journal') },
    { id: 'nav-review', label: 'Start the Weekly review', run: () => navigate('review') },
    { id: 'nav-dashboard', label: 'Go to Today', run: () => navigate('dashboard') },
    { id: 'nav-overview', label: 'Go to Overview', run: () => navigate('overview') },
    { id: 'nav-mind', label: 'Go to Boards', run: () => navigate('mind') },
    { id: 'nav-tables', label: 'Go to Tables', run: () => navigate('tables') },
    { id: 'nav-tasks', label: 'Go to Tasks', run: () => navigate('tasks') },
    { id: 'nav-calendar', label: 'Go to Calendar', run: () => navigate('calendar') },
    { id: 'nav-notes', label: 'Go to Notes', run: () => navigate('notes') },
    { id: 'nav-focus', label: 'Go to Focus Timer', run: () => navigate('focus') },
    { id: 'nav-habits', label: 'Go to Habits', run: () => navigate('habits') },
    { id: 'nav-goals', label: 'Go to Goals', run: () => navigate('goals') },
    { id: 'nav-gantt', label: 'Go to Timeline/Gantt', run: () => navigate('gantt') },
    { id: 'nav-gallery', label: 'Go to Gallery', run: () => navigate('gallery') },
    { id: 'nav-docs', label: 'Go to Docs', run: () => navigate('docs') },
    { id: 'nav-templates', label: 'Go to Templates', run: () => navigate('templates') },
    { id: 'nav-graph', label: 'Go to Connections', run: () => navigate('graph') },
    { id: 'start-pomodoro', label: 'Start Focus Timer', run: () => setPomodoroOpen(true) },
    { id: 'new-table', label: 'New Table', run: () => emitCreateTable() },
    { id: 'new-task-list', label: 'New Task List', run: () => emitCreateTaskList() },
    { id: 'settings', label: 'Open Settings / Data', hint: 'Cmd+,', run: () => setSettingsOpen(true) },
    { id: 'toggle-sidebar', label: 'Toggle Sidebar', hint: 'Cmd+B', run: () => setSidebarOpen(v => !v) },
  ]

  const hubAreaId = route === 'area' ? routeParams[0] : undefined
  const hubArea = areas.find(a => a.id === hubAreaId)
  const pageTitle = hubArea?.name ?? ROUTES[route]
  const openArea = (id: string) => {
    window.location.hash = areaHash(id)
    if (window.innerWidth <= 760) setSidebarOpen(false)
  }

  // Quick add opens knowing where you are: the page decides the starting
  // type, and the category, day and project in view are filled in.
  const quickAddInitial = (detail: QuickAddDetail): QuickAddDetail => ({
    ...detail,
    type: detail.type ?? QUICK_ADD_TYPES[route] ?? 'task',
    areaId: detail.areaId ?? hubAreaId ?? selectedAreas[0],
    date: detail.date ?? (route === 'calendar' ? getCaptureDate() ?? undefined : undefined),
    projectId: detail.projectId ?? (route === 'projects' ? routeParams[0] : undefined),
  })

  const showHeader = route !== 'mind'

  const fill = (child: React.ReactNode) => <div style={{ height: '100%' }}>{child}</div>
  const padded = (child: React.ReactNode, full = false) => <div className="p-6" style={full ? { height: '100%' } : undefined}>{child}</div>
  type RouteContext = { workspaceId: string; selectedAreas: string[]; navigate: (to: Route) => void }
  const routeContext: RouteContext = { workspaceId, selectedAreas, navigate }
  const views: Record<Route, (ctx: RouteContext) => React.ReactNode> = {
    inbox: ctx => <InboxPage workspaceId={ctx.workspaceId} />,
    projects: ctx => <ProjectsPage workspaceId={ctx.workspaceId} />,
    journal: ctx => <JournalPage workspaceId={ctx.workspaceId} />,
    review: ctx => <WeeklyReviewPage workspaceId={ctx.workspaceId} selectedAreas={ctx.selectedAreas} />,
    categories: ctx => <Categories workspaceId={ctx.workspaceId} />,
    area: ctx => <AreaHubPage key={hubAreaId} workspaceId={ctx.workspaceId} areaId={hubAreaId} onNavigate={ctx.navigate} />,
    dashboard: ctx => <TodayPage workspaceId={ctx.workspaceId} selectedAreas={ctx.selectedAreas} onNavigate={r => ctx.navigate(r as Route)} />,
    overview: ctx => <OverviewPage workspaceId={ctx.workspaceId} onNavigate={r => ctx.navigate(r as Route)} />,
    mind: ctx => (
      <div style={{ height: '100%', position: 'relative' }}>
        <MindMapsPage
          workspaceId={ctx.workspaceId}
          selectedAreas={ctx.selectedAreas}
          onOpenTools={t => {
            const target = ({ kanban: 'tasks', tables: 'tables', calendar: 'calendar', notes: 'notes', docs: 'docs', goals: 'goals' } as const)[t]
            if (target) ctx.navigate(target)
          }}
        />
        {!sidebarOpen && (
          <button className="btn btn-secondary btn-icon" style={{ position: 'absolute', left: 16, bottom: 16, zIndex: 50 }} onClick={() => setSidebarOpen(true)} title="Show Sidebar (⌘B)">
            ☰
          </button>
        )}
      </div>
    ),
    tables: ctx => padded(<TablesView workspaceId={ctx.workspaceId} />),
    tasks: ctx => <TasksPage workspaceId={ctx.workspaceId} />,
    graph: ctx => fill(<GraphPage workspaceId={ctx.workspaceId} />),
    calendar: ctx => padded(<CalendarPage workspaceId={ctx.workspaceId} selectedAreas={ctx.selectedAreas} />, true),
    notes: ctx => fill(<NotesPage workspaceId={ctx.workspaceId} />),
    templates: () => padded(<TemplatesPage onSelectTemplate={handleTemplateSelect} />),
    focus: ctx => <FocusPage workspaceId={ctx.workspaceId} />,
    habits: ctx => <HabitsPage workspaceId={ctx.workspaceId} />,
    goals: ctx => <GoalsPage workspaceId={ctx.workspaceId} />,
    gantt: ctx =>
      padded(
        <>
          <h1 className="text-2xl font-bold mb-4">Timeline View</h1>
          <GanttView workspaceId={ctx.workspaceId} />
        </>,
        true
      ),
    gallery: ctx =>
      padded(
        <>
          <h1 className="text-2xl font-bold mb-4">Gallery View</h1>
          <GalleryView workspaceId={ctx.workspaceId} />
        </>
      ),
    docs: ctx => fill(<DocsPage workspaceId={ctx.workspaceId} />),
  }

  return (
    <WorkspaceProvider workspaceId={workspaceId}><AreaSelectionProvider selected={selectedAreas}><div className="app-shell">
      {/* Sidebar */}
      <aside
        className={`sidebar ${sidebarOpen ? 'open' : ''}`}
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
        style={{
          width: sidebarOpen ? 'var(--sidebar-width)' : '0',
          minWidth: sidebarOpen ? 'var(--sidebar-width)' : '0',
          opacity: sidebarOpen ? 1 : 0,
          overflow: sidebarOpen ? 'visible' : 'hidden',
        }}
      >
        <div className="sidebar-header">
          <div className="sidebar-brand" onClick={() => navigate('dashboard')} style={{ cursor: 'pointer' }}>
            <img className="sidebar-brand-icon" src={`${import.meta.env.BASE_URL}atlas-home-icon.svg`} alt="" />
            <span>atlas<span className="brand-caption">a little space for everything</span></span>
          </div>
          <WorkspaceSwitcher
            workspaceId={workspaceId}
            onSwitch={switchWorkspace}
            onManage={() => {
              setSettingsTab('workspaces')
              setSettingsOpen(true)
            }}
          />
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-quick">
            <button className="btn btn-primary sidebar-quick-add" data-testid="sidebar-quick-add" onClick={() => setQuickAdd({})}>
              <span>＋ Quick add</span>
              <kbd>⌘J</kbd>
            </button>
            <button className="sidebar-item" onClick={() => setSearchOpen(true)}>
              <span className="sidebar-item-icon">🔍</span>
              <span>Search</span>
              <span className="ml-auto text-xs opacity-50">⌘K</span>
            </button>
          </div>
          {navSections.filter(section => section.id !== 'library').map(section => (
            <div key={section.id} className="sidebar-section">
              <div className="sidebar-section-title">{section.id === 'library' ? <button aria-expanded={libraryOpen} onClick={() => setLibraryOpen(!libraryOpen)}>LIBRARY {libraryOpen ? '−' : '+'}</button> : section.title}</div>
              {(section.id !== 'library' || libraryOpen) && section.items.map(item => (
                <button
                  key={item.id}
                  className={`sidebar-item ${route === item.id ? 'active' : ''}`}
                  onClick={() => navigate(item.id as Route)}
                >
                  <span className="sidebar-item-icon">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}

          <div className="sidebar-section">
            <div className="sidebar-section-title sidebar-section-row">
              <span>CATEGORIES</span>
              <button onClick={() => navigate('categories')}>Manage</button>
            </div>
            {areas.filter(a => !a.archived).map(a => (
              <button key={a.id} className={`sidebar-item ${hubAreaId === a.id ? 'active' : ''}`} aria-current={hubAreaId === a.id ? 'page' : undefined} onClick={() => openArea(a.id)}>
                <span className="category-dot" style={{ background: a.color }} />
                <span>{a.name}</span>
                {selectedAreas.includes(a.id) && <span className="sidebar-filter-mark" title="Included in the category filter">filter</span>}
              </button>
            ))}
          </div>
          {navSections.filter(section => section.id === 'library').map(section => (
            <div key={section.id} className="sidebar-section">
              <div className="sidebar-section-title">{section.id === 'library' ? <button aria-expanded={libraryOpen} onClick={() => setLibraryOpen(!libraryOpen)}>LIBRARY {libraryOpen ? '−' : '+'}</button> : section.title}</div>
              {(section.id !== 'library' || libraryOpen) && section.items.map(item => (
                <button
                  key={item.id}
                  className={`sidebar-item ${route === item.id ? 'active' : ''}`}
                  onClick={() => navigate(item.id as Route)}
                >
                  <span className="sidebar-item-icon">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}

        </nav>

        <div className="sidebar-footer">
          <button className="sidebar-item" onClick={() => setSettingsOpen(true)}>
            <span className="sidebar-item-icon">⚙️</span>
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}/>}
      {/* Main Content */}
      <div className="main-content">
        {/* Header - only shown for non-mind map views */}
        {showHeader && (
          <header className="main-header">
            <div className="flex items-center gap-3">
              <button
                className="btn btn-ghost btn-icon"
                onClick={() => setSidebarOpen(v => !v)}
                title="Toggle Sidebar (⌘B)"
              >
                ☰
              </button>
              {/* Breadcrumb */}
              <div className="breadcrumb">
                <button
                  className="breadcrumb-item"
                  onClick={() => navigate('dashboard')}
                  style={{ opacity: route === 'dashboard' ? 1 : 0.7 }}
                >
                  Home
                </button>
                {route !== 'dashboard' && (
                  <>
                    <span className="breadcrumb-separator">/</span>
                    <span className="breadcrumb-item active">{pageTitle}</span>
                  </>
                )}
              </div>
            </div>
            <div className="main-header-actions">
              {installPrompt && (
                <button className="install-app-pill" onClick={async () => {
                  await installPrompt.prompt()
                  await installPrompt.userChoice
                  setInstallPrompt(null)
                }}>
                  ↓ Install app
                </button>
              )}
              <button className="local-save-pill" onClick={() => setSettingsOpen(true)} title={sync.enabled ? `Syncing through ${sync.folderLabel}` : 'Open data safety settings'}>
                <span className="local-save-dot" style={sync.lastError ? { background: 'var(--color-error)' } : sync.enabled ? { background: 'var(--color-info)' } : undefined} />{' '}
                {sync.lastError ? 'Sync needs attention' : sync.busy ? 'Syncing…' : sync.enabled ? 'Synced across devices' : sync.needsPermission ? 'Reconnect sync folder' : 'Saved on this device'}
              </button>
              {route !== 'area' && <AreaFilter areas={areas} selected={selectedAreas} onChange={setSelectedAreas} />}
              <button
                className="btn btn-ghost btn-icon"
                onClick={() => setSearchOpen(true)}
                title="Search (⌘K)"
              >
                🔍
              </button>
              {(route === 'tasks' || route === 'tables') && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (route === 'tasks') emitCreateTaskList()
                    else if (route === 'tables') emitCreateTable()
                  }}
                >
                  {route === 'tasks' ? 'New list' : 'New table'}
                </button>
              )}
              <button className="btn btn-primary btn-sm" data-testid="header-quick-add" onClick={() => setQuickAdd({})} title="Quick add (⌘J)">
                ＋ New
              </button>
            </div>
          </header>
        )}

        {/* Main Body */}
        <Suspense fallback={<div className="page-loading"><span>Loading your workspace…</span></div>}><main className="main-body">
          {views[route](routeContext)}
        </main></Suspense>
      </div>

      <Suspense fallback={null}>
        <FocusRuntime workspaceId={workspaceId}/>
        {cmdOpen&&<CommandMenu open onClose={() => setCmdOpen(false)} commands={commands} />}
        {searchOpen&&<SearchDialog workspaceId={workspaceId} isOpen onClose={() => setSearchOpen(false)} onSelectResult={handleSearchResult} />}
        {settingsOpen&&<SettingsModal isOpen onClose={() => { setSettingsOpen(false); setSettingsTab('data') }} workspaceId={workspaceId} onSwitchWorkspace={switchWorkspace} initialTab={settingsTab} />}
        {pomodoroOpen&&<PomodoroTimer workspaceId={workspaceId} isOpen onClose={() => setPomodoroOpen(false)} />}
        {rewardsReady&&<RewardToast workspaceId={workspaceId}/>}
        {quickAdd&&<QuickAddDialog workspaceId={workspaceId} initial={quickAddInitial(quickAdd)} onClose={() => setQuickAdd(null)} onSaved={setCaptured} />}
      </Suspense>
      {captured && (
        <div className="capture-toast" role="status" data-testid="capture-toast">
          <span>✓ Saved “{captured.title}” to {captured.where}</span>
          <button onClick={() => { openAtlasItem(captured.type, captured.id); setCaptured(null) }}>Open ↗</button>
        </div>
      )}
      <Suspense fallback={null}>
      </Suspense>
    </div></AreaSelectionProvider></WorkspaceProvider>
  )
}

export default App
