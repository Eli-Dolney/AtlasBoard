import './areas.css'
import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { areaHubData, HUB_HORIZON_DAYS, type UpcomingItem } from '../../lib/areas'
import type { CaptureType } from '../../lib/capture'
import { emitOpenQuickAdd } from '../../lib/events'
import { setTaskCompleted } from '../../lib/life'
import { openAtlasItem } from '../../lib/navigation'
import { localDate, shiftDate } from '../../lib/planner'
import { hashFor, type Route } from '../../lib/routes'
import { dueBadge } from '../../lib/tasks'
import LinkBadge from '../../components/LinkBadge'
import { useAction, useToday } from '../planner/plannerHooks'

const PREVIEW = 6

function dayLabel(at: number, today: string) {
  const day = localDate(new Date(at))
  if (day === today) return 'Today'
  if (day === shiftDate(today, 1)) return 'Tomorrow'
  return new Date(at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
}

// A card with a count, an add button and a "show all" toggle once the list gets long.
function HubSection<T>({
  title,
  items,
  add,
  empty,
  render,
  wide,
}: {
  title: string
  items: T[]
  add?: { label: string; run: () => void }
  empty: ReactNode
  render: (item: T) => ReactNode
  wide?: boolean
}) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, PREVIEW)
  return (
    <section className={`planner-card hub-section ${wide ? 'hub-wide' : ''}`} aria-label={title}>
      <div className="section-title">
        <h2>
          {title} {items.length > 0 && <span className="hub-count">{items.length}</span>}
        </h2>
        {add && (
          <button className="btn btn-ghost btn-sm" onClick={add.run}>
            ＋ {add.label}
          </button>
        )}
      </div>
      {items.length ? <div className="hub-list">{shown.map(render)}</div> : <p className="hub-empty">{empty}</p>}
      {items.length > PREVIEW && (
        <button className="text-button hub-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </section>
  )
}

// Everything in one life area: what is coming up, open tasks, projects, ideas and notes.
export default function AreaHubPage({
  workspaceId,
  areaId,
  onNavigate,
}: {
  workspaceId: string
  areaId: string | undefined
  onNavigate: (route: Route) => void
}) {
  const today = useToday()
  const hub = useLiveQuery(() => (areaId ? areaHubData(workspaceId, areaId) : undefined), [workspaceId, areaId, today])
  const action = useAction()
  if (areaId && !hub) return <div className="planner-page" />
  const area = hub?.area
  if (!hub || !area)
    return (
      <div className="planner-page">
        <div className="planner-empty">
          <span>◇</span>
          <h2>This category isn’t available</h2>
          <p>It may have been removed, or it belongs to another workspace.</p>
          <button className="btn btn-primary" onClick={() => onNavigate('categories')}>
            See all categories
          </button>
        </div>
      </div>
    )

  const add = (type: CaptureType, text?: string) => emitOpenQuickAdd({ type, areaId: area.id, text })
  const capture = (type: CaptureType, label: string) => (
    <button className="text-button" onClick={() => add(type)}>
      {label}
    </button>
  )
  const summary = [
    `${hub.tasks.length} open ${hub.tasks.length === 1 ? 'task' : 'tasks'}`,
    `${hub.projects.length} ${hub.projects.length === 1 ? 'project' : 'projects'}`,
    `${hub.ideas.length} ${hub.ideas.length === 1 ? 'idea' : 'ideas'}`,
  ].join(' · ')
  const more = [
    ...hub.notes.map(n => ({ key: `note-${n.id}`, icon: '▤', kind: 'Note', title: n.title || 'Untitled note', at: n.updatedAt, open: () => openAtlasItem('note', n.id) })),
    ...hub.docs.map(d => ({ key: `doc-${d.id}`, icon: d.icon || '▧', kind: 'Document', title: d.title || 'Untitled', at: d.updatedAt, open: () => openAtlasItem('doc', d.id) })),
    ...hub.boards.map(b => ({ key: `board-${b.id}`, icon: '⌘', kind: 'Board', title: b.title, at: b.updatedAt, open: () => void (window.location.hash = hashFor('mind', b.id)) })),
  ].sort((a, b) => b.at - a.at)

  return (
    <div className="planner-page area-hub" data-testid="area-hub" style={{ ['--area-color' as string]: area.color }}>
      <header className="planner-heading hub-heading">
        <div>
          <p className="eyebrow">{area.archived ? 'ARCHIVED CATEGORY' : 'LIFE AREA'}</p>
          <h1>
            <span className="hub-icon" aria-hidden="true">
              {area.icon}
            </span>
            {area.name}
          </h1>
          <p>{summary}</p>
        </div>
        <div className="hub-actions">
          <button className="btn btn-primary" data-testid="hub-add" onClick={() => add('task')}>
            ＋ Add to {area.name}
          </button>
          <button className="btn btn-ghost" onClick={() => onNavigate('categories')}>
            Edit category
          </button>
        </div>
      </header>

      <div className="hub-grid">
        <HubSection<UpcomingItem>
          title="Coming up"
          items={hub.upcoming}
          add={{ label: 'Event', run: () => add('event') }}
          empty={<>Nothing dated in the next {HUB_HORIZON_DAYS} days. {capture('event', 'Add an event')} or give a task a due date.</>}
          render={item => (
            <button key={`${item.kind}-${item.id}-${item.at}`} className={`hub-row ${item.overdue ? 'overdue' : ''}`} onClick={() => openAtlasItem(item.kind, item.id)}>
              <time>
                {item.overdue ? 'Overdue · ' : ''}
                {dayLabel(item.at, today)}
                {!item.allDay && ` · ${new Date(item.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
              </time>
              <strong>{item.title}</strong>
              <small>{item.kind === 'event' ? 'Event' : 'Task'}</small>
            </button>
          )}
        />

        <HubSection
          title="Tasks"
          items={hub.tasks}
          add={{ label: 'Task', run: () => add('task') }}
          empty={<>No open tasks here. {capture('task', 'Add one')}.</>}
          render={task => {
            const due = dueBadge(task, today)
            return (
              <div key={task.id} className="hub-row hub-task">
                <input type="checkbox" aria-label={`Complete ${task.title}`} checked={false} disabled={action.busy} onChange={() => void action.run(() => setTaskCompleted(task.id, workspaceId, true))} />
                <button className="text-button hub-title" onClick={() => openAtlasItem('task', task.id)}>
                  {task.title}
                </button>
                <LinkBadge url={task.url} open />
                {due && <small className={`hub-due ${due.tone}`}>{due.text}</small>}
              </div>
            )
          }}
        />

        <HubSection
          title="Ideas"
          items={hub.ideas}
          add={{ label: 'Idea', run: () => add('idea') }}
          empty={<>No ideas here yet. {capture('idea', 'Capture one')}, or paste a chat or video link.</>}
          render={idea => (
            <div key={idea.id} className="hub-row">
              <button className="text-button hub-title" onClick={() => openAtlasItem('idea', idea.id)}>
                {idea.title}
              </button>
              <LinkBadge url={idea.url} open />
              {(idea.linkedProjectId || idea.linkedTaskId) && <small>{idea.linkedProjectId ? 'Project started' : 'Task created'}</small>}
            </div>
          )}
        />

        <HubSection
          title="Projects"
          items={hub.projects}
          add={{ label: 'Project', run: () => onNavigate('projects') }}
          empty={
            <>
              No projects in this category.{' '}
              <button className="text-button" onClick={() => onNavigate('projects')}>
                Start one in Projects
              </button>
              , or turn an idea into one.
            </>
          }
          render={project => (
            <button key={project.id} className="hub-row" onClick={() => openAtlasItem('project', project.id)}>
              <strong>{project.title}</strong>
              <small className="hub-status">{project.status}</small>
            </button>
          )}
        />

        <HubSection
          wide
          title="Notes, documents and boards"
          items={more}
          add={{ label: 'Note', run: () => add('note') }}
          empty={<>Nothing written here yet. {capture('note', 'Add a note')}.</>}
          render={item => (
            <button key={item.key} className="hub-row" onClick={item.open}>
              <span aria-hidden="true">{item.icon}</span>
              <strong>{item.title}</strong>
              <small>
                {item.kind} · {new Date(item.at).toLocaleDateString()}
              </small>
            </button>
          )}
        />
      </div>
      {action.feedback}
    </div>
  )
}
