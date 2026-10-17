import { useAction } from './plannerHooks'
import { activeWorkspaceTasks } from '../../lib/tasks'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Project } from '../../lib/db'
import { splitTags } from '../../lib/planner'
import { useAtlasItemSelection } from '../../lib/itemSelection'
import { inSelectedAreas, useAreaSelection } from '../../lib/areaSelection'
import { openAtlasItem } from '../../lib/navigation'
import { AreaSelect, PageHeading } from './PlannerShared'

export default function ProjectsPage({ workspaceId }: { workspaceId: string }) {
  const projects = useLiveQuery(
    () => db.projects.where('workspaceId').equals(workspaceId).reverse().sortBy('updatedAt'),
    [workspaceId],
    []
  )
  const lists = useLiveQuery(
    () => db.lists.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const tasks = useLiveQuery(() => activeWorkspaceTasks(workspaceId), [workspaceId], [])
  const [selected, select] = useAtlasItemSelection('project')
  const selectedAreas = useAreaSelection()
  const [title, setTitle] = useState(''),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all')
  const action = useAction()
  const project = projects.find(p => p.id === selected)
  if (project)
    return <ProjectDetail key={project.id} project={project} close={() => select(null)} />
  const visible = projects.filter(
    p =>
      (filter === 'archived'
        ? p.archived
        : !p.archived && (filter === 'all' || p.status === filter)) &&
      inSelectedAreas(p.areaId, selectedAreas) &&
      `${p.title} ${p.tags.join(' ')}`.toLowerCase().includes(query.toLowerCase())
  )
  return (
    <div className="planner-page">
      <PageHeading
        eyebrow="FROM SOMEDAY TO SOMETHING"
        title="Projects & possibilities"
        description="A space for the things you’re making, learning, and moving forward."
      />
      <form
        className="planner-toolbar"
        onSubmit={e => {
          e.preventDefault()
          void action.run(async () => {
            if (!title.trim()) return
            const id = crypto.randomUUID()
            await db.projects.add({
              id,
              workspaceId,
              title: title.trim(),
              description: '',
              tags: [],
              areaId: selectedAreas[0],
              status: 'idea',
              createdAt: Date.now(),
              updatedAt: Date.now(),
            })
            setTitle('')
            select(id)
          })
        }}
      >
        <input
          className="input"
          aria-label="New project title"
          placeholder="What would you like to work on?"
          value={title}
          onChange={e => setTitle(e.target.value)}
          required
        />
        <button className="btn btn-primary" disabled={action.busy}>
          ＋ New project
        </button>
      </form>
      <div className="planner-toolbar">
        <input
          className="input"
          aria-label="Search projects"
          placeholder="Search projects or tags…"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        <select
          className="select"
          aria-label="Project status filter"
          value={filter}
          onChange={e => setFilter(e.target.value)}
        >
          {['all', 'idea', 'active', 'paused', 'completed', 'archived'].map(s => (
            <option key={s} value={s}>
              {s === 'all' ? 'All projects' : s.charAt(0).toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
      </div>
      <div className="project-grid">
        {visible.map(p => {
          const ids = lists.filter(l => l.projectId === p.id).map(l => l.id),
            work = tasks.filter(t => ids.includes(t.listId)),
            done = work.filter(t => t.status === 'done').length
          return (
            <button className="planner-card project-card" key={p.id} onClick={() => select(p.id)}>
              <span className={`project-status status-${p.status}`}>{p.status}</span>
              <h2>{p.title}</h2>
              <p>{p.description || 'Every project starts with a possibility.'}</p>
              <div>
                {p.tags.map(t => (
                  <span className="tag" key={t}>
                    #{t}
                  </span>
                ))}
              </div>
              <div className="project-progress">
                <span style={{ width: `${work.length ? (done / work.length) * 100 : 0}%` }} />
              </div>
              <small>
                {done} of {work.length} tasks complete
              </small>
            </button>
          )
        })}
      </div>
      {!visible.length && (
        <div className="planner-empty">
          <span>◫</span>
          <h2>Give an idea a place to grow.</h2>
          <p>Create your first project above.</p>
        </div>
      )}
      {action.feedback}
    </div>
  )
}
function ProjectDetail({ project, close }: { project: Project; close: () => void }) {
  const { workspaceId } = project
  const lists = useLiveQuery(
    () => db.lists.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const notes = useLiveQuery(
    () => db.notes.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const boards = useLiveQuery(
    () => db.boards.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const tasks = useLiveQuery(() => activeWorkspaceTasks(workspaceId), [workspaceId], [])
  const action = useAction()
  const save = (patch: Partial<Project>) =>
    action.run(() => db.projects.update(project.id, { ...patch, updatedAt: Date.now() }))
  const openList = (id: string) => {
    localStorage.setItem('atlas-active-list', id)
    window.location.hash = '/tasks'
  }
  const openBoard = (id: string) => {
    localStorage.setItem('atlas-active-board', id)
    window.location.hash = '/mind'
  }
  const create = (kind: 'list' | 'note' | 'board') =>
    action.run(async () => {
      const id = crypto.randomUUID(),
        base = { id, workspaceId, projectId: project.id, areaId: project.areaId }
      if (kind === 'list') {
        await db.lists.add({ ...base, title: `${project.title} tasks`, sort: Date.now() })
        openList(id)
      }
      if (kind === 'note') {
        await db.notes.add({
          ...base,
          title: 'Project notes',
          content: '',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        })
        openAtlasItem('note', id)
      }
      if (kind === 'board') {
        await db.boards.add({
          ...base,
          title: `${project.title} board`,
          data: '',
          updatedAt: Date.now(),
        })
        openBoard(id)
      }
    })
  return (
    <div className="planner-page">
      <button className="text-button" onClick={close}>
        ← All projects
      </button>
      <PageHeading eyebrow="PROJECT WORKSPACE" title={project.title} />
      <section className="planner-card">
        <label className="field-label">
          Project name
          <input
            className="input"
            defaultValue={project.title}
            onBlur={e => {
              if (e.target.value.trim()) void save({ title: e.target.value.trim() })
            }}
          />
        </label>
        <textarea
          className="input idea-notes"
          aria-label="Project description"
          placeholder="What does this project mean to you? What would done look like?"
          defaultValue={project.description}
          onBlur={e => void save({ description: e.target.value })}
        />
        <div className="planner-toolbar">
          <AreaSelect
            workspaceId={workspaceId}
            value={project.areaId}
            onChange={areaId => void save({ areaId })}
          />
          <select
            className="select"
            aria-label="Project status"
            value={project.status}
            onChange={e => void save({ status: e.target.value as Project['status'] })}
          >
            {['idea', 'active', 'paused', 'completed'].map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input
            className="input"
            aria-label="Project tags"
            defaultValue={project.tags.join(', ')}
            placeholder="Tags, separated by commas"
            onBlur={e => void save({ tags: splitTags(e.target.value) })}
          />
          <button
            className="btn btn-ghost"
            onClick={() => void save({ archived: !project.archived })}
          >
            {project.archived ? 'Restore project' : 'Archive project'}
          </button>
        </div>
      </section>
      <div className="project-resources">
        {(['list', 'note', 'board'] as const).map(kind => {
          const records = kind === 'list' ? lists : kind === 'note' ? notes : boards
          const open =
            kind === 'list'
              ? openList
              : kind === 'note'
                ? (id: string) => openAtlasItem('note', id)
                : openBoard
          return (
            <section className="planner-card" key={kind}>
              <div className="section-title">
                <h2>
                  {kind === 'list' ? 'Task lists' : kind === 'note' ? 'Notes' : 'Visual boards'}
                </h2>
                <button className="btn btn-secondary btn-sm" onClick={() => void create(kind)}>
                  ＋ New
                </button>
              </div>
              {records
                .filter(r => r.projectId === project.id)
                .map(r => (
                  <div className="planner-row" key={r.id}>
                    <button className="text-button" onClick={() => open(r.id)}>
                      {r.title} ↗
                    </button>
                    <button
                      className="icon-button"
                      aria-label={`Unlink ${r.title}`}
                      onClick={() =>
                        void action.run(async () => {
                          if (kind === 'list') await db.lists.update(r.id, { projectId: undefined })
                          if (kind === 'note') await db.notes.update(r.id, { projectId: undefined })
                          if (kind === 'board')
                            await db.boards.update(r.id, { projectId: undefined })
                        })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              <select
                className="select"
                value=""
                aria-label={`Attach existing ${kind}`}
                onChange={e => {
                  const id = e.target.value
                  if (id)
                    void action.run(async () => {
                      if (kind === 'list') await db.lists.update(id, { projectId: project.id })
                      if (kind === 'note') await db.notes.update(id, { projectId: project.id })
                      if (kind === 'board') await db.boards.update(id, { projectId: project.id })
                    })
                }}
              >
                <option value="">Attach an existing {kind}…</option>
                {records
                  .filter(r => !r.projectId)
                  .map(r => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
              </select>
            </section>
          )
        })}
      </div>
      <section className="planner-card">
        <h2>Work in this project</h2>
        {tasks
          .filter(t => lists.some(l => l.id === t.listId && l.projectId === project.id))
          .map(t => (
            <button
              className="planner-row text-button"
              key={t.id}
              onClick={() => openAtlasItem('task', t.id)}
            >
              <span>
                {t.status === 'done' ? '✓' : '○'} {t.title}
              </span>
              <small>{t.status?.replace('-', ' ')}</small>
            </button>
          ))}
      </section>
      {action.feedback}
    </div>
  )
}
