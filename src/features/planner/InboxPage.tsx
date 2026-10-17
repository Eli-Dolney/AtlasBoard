import { useAction } from './plannerHooks'
import { activeWorkspaceTasks } from '../../lib/tasks'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Idea } from '../../lib/db'
import { convertIdea, deleteLinkedItem, splitTags } from '../../lib/planner'
import { useAtlasItemSelection } from '../../lib/itemSelection'
import { inSelectedAreas, useAreaSelection } from '../../lib/areaSelection'
import { openAtlasItem } from '../../lib/navigation'
import { AreaSelect, PageHeading, QuickCapture } from './PlannerShared'

export default function InboxPage({ workspaceId }: { workspaceId: string }) {
  const ideas = useLiveQuery(
    () => db.ideas.where('workspaceId').equals(workspaceId).reverse().sortBy('updatedAt'),
    [workspaceId],
    []
  )
  const tasks = useLiveQuery(() => activeWorkspaceTasks(workspaceId), [workspaceId], [])
  const selectedAreas = useAreaSelection()
  const [selected, select] = useAtlasItemSelection('idea')
  const [query, setQuery] = useState(''),
    [view, setView] = useState<'ideas' | 'tasks'>('ideas')
  const visible = ideas.filter(
    i =>
      inSelectedAreas(i.areaId, selectedAreas) &&
      `${i.title} ${i.content} ${i.tags.join(' ')}`.toLowerCase().includes(query.toLowerCase())
  )
  const inboxTasks = tasks.filter(
    t =>
      t.listId === `inbox-${workspaceId}` &&
      t.status !== 'done' &&
      inSelectedAreas(t.areaId, selectedAreas) &&
      t.title.toLowerCase().includes(query.toLowerCase())
  )
  const active = ideas.find(i => i.id === selected)
  return (
    <div className="planner-page">
      <PageHeading
        eyebrow="GET IT OUT OF YOUR HEAD"
        title="A home for every idea"
        description="Video concepts, mod ideas, little reminders. Nothing needs a plan yet."
      />
      <QuickCapture workspaceId={workspaceId} />
      <div className="planner-toolbar">
        <div className="segmented-control">
          <button className={view === 'ideas' ? 'active' : ''} onClick={() => setView('ideas')}>
            Ideas · {visible.length}
          </button>
          <button className={view === 'tasks' ? 'active' : ''} onClick={() => setView('tasks')}>
            Unsorted tasks · {inboxTasks.length}
          </button>
        </div>
        <input
          className="input"
          aria-label="Search inbox"
          placeholder="Find an idea or tag…"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>
      {active && <IdeaEditor key={active.id} idea={active} close={() => select(null)} />}
      <div className="idea-grid">
        {view === 'ideas'
          ? visible.map(i => (
              <button className="planner-card idea-card" key={i.id} onClick={() => select(i.id)}>
                <span className="eyebrow">
                  {i.linkedProjectId
                    ? 'PROJECT STARTED'
                    : i.linkedTaskId
                      ? 'TASK CREATED'
                      : 'A POSSIBILITY'}
                </span>
                <h2>{i.title}</h2>
                <p>{i.content || 'An idea worth coming back to.'}</p>
                <div>
                  {i.tags.map(t => (
                    <span className="tag" key={t}>
                      #{t}
                    </span>
                  ))}
                </div>
                <small>{new Date(i.createdAt).toLocaleDateString()}</small>
              </button>
            ))
          : inboxTasks.map(t => (
              <button
                className="planner-card idea-card"
                key={t.id}
                onClick={() => openAtlasItem('task', t.id)}
              >
                <span className="eyebrow">TO SORT WHEN YOU’RE READY</span>
                <h2>{t.title}</h2>
                <p>{t.description || 'Open to choose a list, add detail, or schedule time.'}</p>
              </button>
            ))}
      </div>
      {!(view === 'ideas' ? visible.length : inboxTasks.length) && (
        <div className="planner-empty">
          <span>◇</span>
          <h2>Let your next thought land here.</h2>
          <p>Use the capture box above. A title is enough.</p>
        </div>
      )}
    </div>
  )
}
function IdeaEditor({ idea, close }: { idea: Idea; close: () => void }) {
  const action = useAction()
  const saveAction = useAction()
  const save = (patch: Partial<Idea>) =>
    saveAction.run(() => db.ideas.update(idea.id, { ...patch, updatedAt: Date.now() }))
  return (
    <section className="planner-card">
      <div className="section-title">
        <h2>Shape your idea</h2>
        <button className="icon-button" aria-label="Close idea" onClick={close}>
          ×
        </button>
      </div>
      <input
        className="input"
        aria-label="Idea title"
        defaultValue={idea.title}
        onBlur={e => {
          if (e.target.value.trim()) void save({ title: e.target.value.trim() })
        }}
      />
      <textarea
        className="input idea-notes"
        aria-label="Idea notes"
        placeholder="What are you imagining?"
        defaultValue={idea.content}
        onBlur={e => void save({ content: e.target.value })}
      />
      <div className="planner-toolbar">
        <AreaSelect
          workspaceId={idea.workspaceId}
          value={idea.areaId}
          onChange={areaId => void save({ areaId })}
        />
        <input
          className="input"
          aria-label="Idea tags"
          defaultValue={idea.tags.join(', ')}
          placeholder="Tags, separated by commas"
          onBlur={e => void save({ tags: splitTags(e.target.value) })}
        />
      </div>
      <div className="planner-toolbar">
        <button
          className="btn btn-primary"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () =>
              openAtlasItem('project', await convertIdea(idea.id, 'project'))
            )
          }
        >
          {idea.linkedProjectId ? 'Open project ↗' : 'Make a project'}
        </button>
        <button
          className="btn btn-secondary"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => openAtlasItem('task', await convertIdea(idea.id, 'task')))
          }
        >
          {idea.linkedTaskId ? 'Open task ↗' : 'Make a task'}
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => {
            if (confirm('Delete this idea? Any task or project created from it will be kept.'))
              void action.run(async () => {
                await deleteLinkedItem('idea', idea.id)
                close()
              })
          }}
        >
          Delete idea
        </button>
      </div>
      {saveAction.feedback}
      {action.feedback}
    </section>
  )
}
