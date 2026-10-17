import './index.css'
import './planner.css'
import { ensurePlanner } from './lib/planner'
import { lazy, Suspense, useEffect, useState } from 'react'
import AreaFilter from './components/AreaFilter'
import { db } from './lib/db'
import { useLiveQuery } from 'dexie-react-hooks'
import { ensureLifeHub } from './lib/lifeBootstrap'
import { AreaSelectionProvider } from './lib/areaSelection'
import type { Command } from './components/CommandMenu'
import { emitCreateTable, emitCreateTaskList } from './lib/events'
import type { SearchResult } from './lib/search'
import { openAtlasItem } from './lib/navigation'
import { createMindMapForTemplate } from './lib/mindmapCreation'
import { useSyncStatus } from './lib/sync/syncManager'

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
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage'))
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

type Route = 'projects' | 'inbox' | 'journal' | 'review' | 'categories' | 'dashboard' | 'overview' | 'mind' | 'tables' | 'tasks' | 'graph' | 'templates' | 'notes' | 'calendar' | 'focus' | 'habits' | 'goals' | 'gantt' | 'gallery' | 'docs'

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
  const workspaceId = 'default-ws'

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
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [rewardsReady,setRewardsReady]=useState(false)
  const [selectedAreas, setSelectedAreas] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('atlas-area-filter') || '[]') } catch { return [] } })
  const areas = useLiveQuery(() => db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'), [workspaceId], [])
  const sync = useSyncStatus()
  useEffect(() => { void ensureLifeHub(workspaceId).then(() => ensurePlanner(workspaceId)) }, [workspaceId])
  useEffect(() => { localStorage.setItem('atlas-area-filter', JSON.stringify(selectedAreas)) }, [selectedAreas])
  useEffect(()=>{const id=window.setTimeout(()=>setRewardsReady(true),1200);return()=>window.clearTimeout(id)},[])
  useEffect(() => {
    const onInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onInstallPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onInstallPrompt)
  }, [])
  const [route, setRoute] = useState<Route>(() => {
    const hash = (window.location.hash || '').replace(/^#\/?/, '')
    for (const name of ['inbox', 'projects', 'journal', 'review', 'categories'] as const) if (hash.startsWith(name)) return name
    if (hash.startsWith('tables')) return 'tables'
    if (hash.startsWith('tasks')) return 'tasks'
    if (hash.startsWith('graph')) return 'graph'
    if (hash.startsWith('mind')) return 'mind'
    if (hash.startsWith('templates')) return 'templates'
    if (hash.startsWith('notes')) return 'notes'
    if (hash.startsWith('calendar')) return 'calendar'
    if (hash.startsWith('focus')) return 'focus'
    if (hash.startsWith('habits')) return 'habits'
    if (hash.startsWith('goals')) return 'goals'
    if (hash.startsWith('gantt')) return 'gantt'
    if (hash.startsWith('gallery')) return 'gallery'
    if (hash.startsWith('docs')) return 'docs'
    if (hash.startsWith('overview')) return 'overview'
    return 'dashboard'
  })

  const navigate = (to: Route) => {
    window.location.hash = `/${to}`
    if (window.innerWidth <= 760) setSidebarOpen(false)
  }

  useEffect(() => {
    const onHash = () => {
      const hash = (window.location.hash || '').replace(/^#\/?/, '')
      if (hash.startsWith('inbox')) setRoute('inbox')
      else if (hash.startsWith('projects')) setRoute('projects')
      else if (hash.startsWith('journal')) setRoute('journal')
      else if (hash.startsWith('review')) setRoute('review')
      else if (hash.startsWith('categories')) setRoute('categories')
      else if (hash.startsWith('tables')) setRoute('tables')
      else if (hash.startsWith('tasks')) setRoute('tasks')
      else if (hash.startsWith('graph')) setRoute('graph')
      else if (hash.startsWith('mind')) setRoute('mind')
      else if (hash.startsWith('templates')) setRoute('templates')
      else if (hash.startsWith('notes')) setRoute('notes')
      else if (hash.startsWith('calendar')) setRoute('calendar')
      else if (hash.startsWith('focus')) setRoute('focus')
      else if (hash.startsWith('habits')) setRoute('habits')
      else if (hash.startsWith('goals')) setRoute('goals')
      else if (hash.startsWith('gantt')) setRoute('gantt')
      else if (hash.startsWith('gallery')) setRoute('gallery')
      else if (hash.startsWith('docs')) setRoute('docs')
      else if (hash.startsWith('overview')) setRoute('overview')
      else setRoute('dashboard')
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // Cmd+K opens global content search; Shift+Cmd+K opens app commands.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey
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
      localStorage.setItem('atlas-active-board', result.boardId)
      if(result.nodeId) localStorage.setItem('atlas-focus-mind-node',result.nodeId)
      navigate('mind')
      setTimeout(()=>window.dispatchEvent(new CustomEvent('atlas-focus-mind-node',{detail:{boardId:result.boardId,nodeId:result.nodeId}})),150)
      return
    }
    if (result.type === 'task' || result.type === 'list') {
      navigate('tasks')
      if (result.type === 'task' && result.itemId) openAtlasItem('task',result.itemId)
      return
    }
    if(result.itemId&&(result.type==='event'||result.type==='goal'||result.type==='note'||result.type==='doc'||result.type==='project'||result.type==='idea'||result.type==='journal')){openAtlasItem(result.type,result.itemId);return}
    const routes: Partial<Record<SearchResult['type'], Route>> = {habit:'habits'}
    const target=routes[result.type]
    if(target) navigate(target)
  }

  const handleTemplateSelect = async (templateId: string, templateName?:string) => {
    // Templates always start a fresh map, protecting the user's current web.
    await createMindMapForTemplate(workspaceId,selectedAreas[0]||'area-personal',templateName||'New Mind Map')
    localStorage.setItem('atlas-pending-template',templateId)
    navigate('mind')
    setTimeout(() => {
      if(localStorage.getItem('atlas-pending-template')===templateId) window.dispatchEvent(new CustomEvent('insert-template', { detail: templateId }))
    }, 250)
  }

  const commands: Command[] = [
    { id: 'nav-inbox', label: 'Capture an idea', run: () => navigate('inbox') },
    { id: 'nav-projects', label: 'Go to Projects', run: () => navigate('projects') },
    { id: 'nav-journal', label: 'Open your Journal', run: () => navigate('journal') },
    { id: 'nav-review', label: 'Start the Weekly review', run: () => navigate('review') },
    { id: 'nav-dashboard', label: 'Go to Today', hint: 'G D', run: () => navigate('dashboard') },
    { id: 'nav-overview', label: 'Go to Overview', run: () => navigate('overview') },
    { id: 'nav-mind', label: 'Go to Mind Map', hint: 'G M', run: () => navigate('mind') },
    { id: 'nav-tables', label: 'Go to Tables', hint: 'G T', run: () => navigate('tables') },
    { id: 'nav-tasks', label: 'Go to Tasks', hint: 'G P', run: () => navigate('tasks') },
    { id: 'nav-calendar', label: 'Go to Calendar', hint: 'G C', run: () => navigate('calendar') },
    { id: 'nav-notes', label: 'Go to Notes', hint: 'G N', run: () => navigate('notes') },
    { id: 'nav-focus', label: 'Go to Focus Timer', hint: 'G F', run: () => navigate('focus') },
    { id: 'nav-habits', label: 'Go to Habits', hint: 'G H', run: () => navigate('habits') },
    { id: 'nav-goals', label: 'Go to Goals', run: () => navigate('goals') },
    { id: 'nav-gantt', label: 'Go to Timeline/Gantt', run: () => navigate('gantt') },
    { id: 'nav-gallery', label: 'Go to Gallery', run: () => navigate('gallery') },
    { id: 'nav-docs', label: 'Go to Docs', run: () => navigate('docs') },
    { id: 'nav-templates', label: 'Go to Templates', run: () => navigate('templates') },
    { id: 'nav-graph', label: 'Go to Graph View', hint: 'G G', run: () => navigate('graph') },
    { id: 'start-pomodoro', label: 'Start Focus Timer', hint: 'F', run: () => setPomodoroOpen(true) },
    { id: 'quick', label: 'Open Quick Create', hint: 'Q', run: () => navigate('inbox') },
    { id: 'new-table', label: 'New Table', run: () => emitCreateTable() },
    { id: 'new-task-list', label: 'New Task List', run: () => emitCreateTaskList() },
    { id: 'settings', label: 'Open Settings / Data', hint: 'Cmd+,', run: () => setSettingsOpen(true) },
    { id: 'toggle-sidebar', label: 'Toggle Sidebar', hint: 'Cmd+B', run: () => setSidebarOpen(v => !v) },
  ]

  const getPageTitle = () => {
    switch (route) {
      case 'projects': return 'Projects'
      case 'inbox': return 'Inbox & Ideas'
      case 'journal': return 'Journal'
      case 'review': return 'Weekly review'
      case 'categories': return 'Categories'
      case 'dashboard':
        return 'Today'
      case 'overview':
        return 'Overview'
      case 'mind':
        return 'Mind Map'
      case 'tasks':
        return 'Tasks'
      case 'tables':
        return 'Tables'
      case 'graph':
        return 'Graph View'
      case 'calendar':
        return 'Calendar'
      case 'notes':
        return 'Notes'
      case 'templates':
        return 'Templates'
      case 'focus':
        return 'Focus Timer'
      case 'habits':
        return 'Habits'
      case 'goals':
        return 'Goals'
      case 'gantt':
        return 'Timeline'
      case 'gallery':
        return 'Gallery'
      case 'docs':
        return 'Documents'
      default:
        return 'Atlas Boards'
    }
  }

  const showHeader = route !== 'mind'

  return (
    <AreaSelectionProvider selected={selectedAreas}><div className="app-shell">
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
            <div className="sidebar-brand-icon">AH</div>
            <span>atlas<span className="brand-caption">a little space for everything</span></span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navSections.map(section => (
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
            <div className="sidebar-section-title">CATEGORIES</div>
            {areas.filter(a => !a.archived).map(a => <button key={a.id} className={`sidebar-item ${selectedAreas.includes(a.id) ? 'active' : ''}`} onClick={() => setSelectedAreas(selectedAreas.includes(a.id) ? selectedAreas.filter(id => id !== a.id) : [...selectedAreas, a.id])}><span className="category-dot" style={{background: a.color}}/><span>{a.name}</span></button>)}
            <button className="sidebar-item" onClick={() => navigate('categories')}>＋ Manage categories</button>
            <div className="sidebar-section-title">QUICK ACTIONS</div>
            <button className="sidebar-item" onClick={() => navigate('inbox')}>
              <span className="sidebar-item-icon">⚡</span>
              <span>Quick Create</span>
            </button>
            <button className="sidebar-item" onClick={() => setSearchOpen(true)}>
              <span className="sidebar-item-icon">🔍</span>
              <span>Search</span>
              <span className="ml-auto text-xs opacity-50">⌘K</span>
            </button>
          </div>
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
                    <span className="breadcrumb-item active">{getPageTitle()}</span>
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
              <AreaFilter areas={areas} selected={selectedAreas} onChange={setSelectedAreas} />
              <button
                className="btn btn-ghost btn-icon"
                onClick={() => setSearchOpen(true)}
                title="Search (⌘K)"
              >
                🔍
              </button>
              {(route === 'tasks' || route === 'tables') && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    if (route === 'tasks') emitCreateTaskList()
                    else if (route === 'tables') emitCreateTable()
                  }}
                >
                  + New
                </button>
              )}
            </div>
          </header>
        )}

        {/* Main Body */}
        <Suspense fallback={<div className="page-loading"><span>Loading your workspace…</span></div>}><main className="main-body">
          {route === 'inbox' && <InboxPage workspaceId={workspaceId}/>}
          {route === 'projects' && <ProjectsPage workspaceId={workspaceId}/>}
          {route === 'journal' && <JournalPage workspaceId={workspaceId}/>}
          {route === 'review' && <WeeklyReviewPage workspaceId={workspaceId} selectedAreas={selectedAreas}/>}
          {route === 'categories' && <Categories workspaceId={workspaceId}/>}
          {route === 'dashboard' && (
            <TodayPage workspaceId={workspaceId} selectedAreas={selectedAreas} onNavigate={r => navigate(r as Route)} />
          )}

          {route === 'overview' && (
            <DashboardPage workspaceId={workspaceId} onNavigate={r => navigate(r as Route)} />
          )}

          {route === 'mind' && (
            <div style={{ height: '100%', position: 'relative' }}>
              <MindMapsPage
                workspaceId={workspaceId}
                selectedAreas={selectedAreas}
                onOpenTools={t => {
                  if (t === 'kanban') navigate('tasks')
                  if (t === 'tables') navigate('tables')
                  if (t === 'calendar') navigate('calendar')
                  if (t === 'notes') navigate('notes')
                  if (t === 'docs') navigate('docs')
                  if (t === 'goals') navigate('goals')
                }}
              />
              {/* Floating sidebar toggle for mind map view */}
              {!sidebarOpen && (
                <button
                  className="btn btn-secondary btn-icon"
                  style={{
                    position: 'absolute',
                    left: 16,
                    bottom: 16,
                    zIndex: 50,
                  }}
                  onClick={() => setSidebarOpen(true)}
                  title="Show Sidebar (⌘B)"
                >
                  ☰
                </button>
              )}
            </div>
          )}

          {route === 'tables' && (
            <div className="p-6">
              <TablesView workspaceId={workspaceId} />
            </div>
          )}

          {route === 'tasks' && <TasksPage workspaceId={workspaceId} />}

          {route === 'graph' && (
            <div style={{ height: '100%' }}>
              <GraphPage workspaceId={workspaceId} />
            </div>
          )}

          {route === 'calendar' && (
            <div className="p-6" style={{ height: '100%' }}>
              <CalendarPage workspaceId={workspaceId} selectedAreas={selectedAreas} />
            </div>
          )}

          {route === 'notes' && (
            <div style={{ height: '100%' }}>
              <NotesPage workspaceId={workspaceId} />
            </div>
          )}

          {route === 'templates' && (
            <div className="p-6">
              <TemplatesPage onSelectTemplate={handleTemplateSelect} />
            </div>
          )}

          {route === 'focus' && (
            <FocusPage workspaceId={workspaceId} />
          )}

          {route === 'habits' && (
            <HabitsPage workspaceId={workspaceId} />
          )}

          {route === 'goals' && (
            <GoalsPage workspaceId={workspaceId} />
          )}

          {route === 'gantt' && (
            <div className="p-6" style={{ height: '100%' }}>
              <h1 className="text-2xl font-bold mb-4">Timeline View</h1>
              <GanttView workspaceId={workspaceId} />
            </div>
          )}

          {route === 'gallery' && (
            <div className="p-6">
              <h1 className="text-2xl font-bold mb-4">Gallery View</h1>
              <GalleryView workspaceId={workspaceId} />
            </div>
          )}

          {route === 'docs' && (
            <div style={{ height: '100%' }}>
              <DocsPage workspaceId={workspaceId} />
            </div>
          )}
        </main></Suspense>
      </div>

      <Suspense fallback={null}>
        <FocusRuntime workspaceId={workspaceId}/>
        {cmdOpen&&<CommandMenu open onClose={() => setCmdOpen(false)} commands={commands} />}
        {searchOpen&&<SearchDialog isOpen onClose={() => setSearchOpen(false)} onSelectResult={handleSearchResult} />}
        {settingsOpen&&<SettingsModal isOpen onClose={() => setSettingsOpen(false)} />}
        {pomodoroOpen&&<PomodoroTimer workspaceId={workspaceId} isOpen onClose={() => setPomodoroOpen(false)} />}
        {rewardsReady&&<RewardToast workspaceId={workspaceId}/>}
      </Suspense>
    </div></AreaSelectionProvider>
  )
}

export default App
