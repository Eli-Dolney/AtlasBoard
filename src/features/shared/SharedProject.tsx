import { useEffect, useState } from 'react'
import { getActiveWorkspaceId } from '../../lib/workspace'
import { api, ApiError, type Member, type Project, type SharedRecord, type User } from './api'
import SharedBoard from './SharedBoard'
import { TaskPlanner, CalendarPlanner } from './PlanningViews'
import { statuses, categories } from './planning'
import { db, type BoardRecord } from '../../lib/db'
import { prepareCopy, type Graph } from './boardModel'

const emptyTask = {
  title: '',
  description: '',
  status: 'not-started',
  assignee: '',
  dueAt: '',
  priority: 'medium',
  listId: '',
}
const emptyEvent = {
  title: '',
  description: '',
  startAt: '',
  endAt: '',
  allDay: false,
  assignee: '',
  category: 'general',
  location: '',
}
function RecordEditor({
  record,
  kind,
  projectId,
  online,
  members,
  lists,
  initialListId,
  onDone,
}: {
  record?: SharedRecord
  kind: 'task' | 'event'
  projectId: string
  online: boolean
  members: Member[]
  lists: SharedRecord[]
  initialListId?: string
  onDone: () => void
}) {
  const [draft, setDraft] = useState<Record<string, string | boolean>>(
    record
      ? { ...(kind === 'task' ? emptyTask : emptyEvent), ...record.data }
      : kind === 'task'
        ? { ...emptyTask, listId: initialListId || '' }
        : { ...emptyEvent }
  )
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [latest, setLatest] = useState<SharedRecord | null>(null)
  const update = (field: string, value: string | boolean) =>
    setDraft(d => ({ ...d, [field]: value }))
  const dateValue = (v: string | boolean) => {
    if (!v) return ''
    const d = new Date(String(v))
    if (!Number.isFinite(d.getTime())) return ''
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  }
  async function save(revision = record?.revision) {
    setBusy(true)
    setError('')
    try {
      await api(
        `/projects/${projectId}/records${record ? '/' + record.id : ''}`,
        record ? { data: draft, revision } : { kind, data: draft },
        record ? 'PATCH' : 'POST'
      )
      onDone()
    } catch (e) {
      setError((e as Error).message)
      if (e instanceof ApiError && e.status === 409 && record) {
        const records = await api<SharedRecord[]>(`/projects/${projectId}/records`)
        setLatest(records.find(r => r.id === record.id) || null)
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="shared-editor"
      onSubmit={e => {
        e.preventDefault()
        void save()
      }}
    >
      <h3>
        {record ? 'Edit' : 'New'} {kind}
      </h3>
      <label>
        Title
        <input
          required
          maxLength={200}
          value={String(draft.title)}
          onChange={e => update('title', e.target.value)}
        />
      </label>
      <label>
        Description
        <textarea
          maxLength={10000}
          value={String(draft.description || '')}
          onChange={e => update('description', e.target.value)}
        />
      </label>
      {kind === 'task' ? (
        <>
          <label>
            List
            <select
              value={String(draft.listId || '')}
              onChange={e => update('listId', e.target.value)}
            >
              <option value="">Unsorted</option>
              {lists.map(l => (
                <option key={l.id} value={l.id}>
                  {String(l.data.title)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select value={String(draft.status)} onChange={e => update('status', e.target.value)}>
              {Object.entries(statuses).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Assign to
            <select
              value={String(draft.assignee)}
              onChange={e => update('assignee', e.target.value)}
            >
              <option value="">Unassigned</option>
              {members.map(m => (
                <option key={m.id}>{m.username}</option>
              ))}
            </select>
          </label>
          <label>
            Due date
            <input
              type="date"
              value={String(draft.dueAt || '')}
              onChange={e => update('dueAt', e.target.value)}
            />
          </label>
          <label>
            Priority
            <select
              value={String(draft.priority)}
              onChange={e => update('priority', e.target.value)}
            >
              {['low', 'medium', 'high'].map(p => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          <label>
            For
            <select
              value={String(draft.assignee || '')}
              onChange={e => update('assignee', e.target.value)}
            >
              <option value="">Everyone</option>
              {members.map(m => (
                <option key={m.id} value={m.username}>
                  {m.username}
                </option>
              ))}
            </select>
          </label>
          <label>
            Event type
            <select
              value={String(draft.category || 'general')}
              onChange={e => update('category', e.target.value)}
            >
              {Object.entries(categories).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Location or meeting link
            <input
              maxLength={300}
              value={String(draft.location || '')}
              onChange={e => update('location', e.target.value)}
            />
          </label>
          <label>
            Starts
            <input
              required
              type="datetime-local"
              value={dateValue(draft.startAt)}
              onChange={e =>
                update('startAt', e.target.value ? new Date(e.target.value).toISOString() : '')
              }
            />
          </label>
          <label>
            Ends
            <input
              required
              type="datetime-local"
              value={dateValue(draft.endAt)}
              onChange={e =>
                update('endAt', e.target.value ? new Date(e.target.value).toISOString() : '')
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!draft.allDay}
              onChange={e => update('allDay', e.target.checked)}
            />{' '}
            All day
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {latest && (
        <aside>
          <strong>Latest saved version</strong>
          <pre>{JSON.stringify(latest.data, null, 2)}</pre>
          <button
            type="button"
            onClick={() => {
              setDraft({ ...latest.data })
              setError('')
              onDone()
            }}
          >
            Close draft and use latest
          </button>
          <button
            type="button"
            disabled={!online || busy}
            onClick={() => void save(latest.revision)}
          >
            Replace latest with my draft
          </button>
        </aside>
      )}
      <div className="shared-actions">
        <button disabled={!online || busy || !!latest}>Save {kind}</button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
      {!online && <p>Reconnect before saving. Your open draft is kept here.</p>}
    </form>
  )
}
function CopyBoard({ project, onDone }: { project: Project; onDone: () => void }) {
  const [boards, setBoards] = useState<BoardRecord[]>([]),
    [selected, setSelected] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    void db.boards.where('workspaceId').equals(getActiveWorkspaceId()).toArray().then(setBoards)
  }, [])
  const board = boards.find(b => b.id === selected)
  let preview: ReturnType<typeof prepareCopy> | undefined
  try {
    if (board) preview = prepareCopy(JSON.parse(board.data) as Graph)
  } catch {
    /* Show an invalid-copy message below. */
  }
  return (
    <section className="shared-editor">
      <h3>Copy a personal board to {project.name}</h3>
      <select
        aria-label="Personal board"
        value={selected}
        onChange={e => setSelected(e.target.value)}
      >
        <option value="">Choose a board on this device</option>
        {boards.map(b => (
          <option key={b.id} value={b.id}>
            {b.title}
          </option>
        ))}
      </select>
      {preview && (
        <p>
          Copy {preview.graph.nodes.length} nodes and {preview.graph.edges.length} connections.
          Remove {preview.removed} private link fields/references. The original stays in Personal.
          Board text and embedded lists are shared; private tasks, notes, and other linked records
          are not copied. Shared cards use a simpler layout, with existing content available as
          editable fields.
        </p>
      )}
      {board && !preview && (
        <p role="alert">This board cannot be read. Export a backup before repairing it.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="shared-actions">
        <button
          disabled={!preview || busy}
          onClick={async () => {
            setBusy(true)
            try {
              await api(`/projects/${project.id}/records`, {
                kind: 'board',
                data: { title: board!.title },
                graph: preview!.graph,
              })
              onDone()
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          Copy to shared project
        </button>
        <button onClick={onDone}>Cancel</button>
      </div>
    </section>
  )
}
export default function SharedProject({
  project,
  user,
  onAccessLost,
}: {
  project: Project
  user: User
  onAccessLost: () => void
}) {
  const [records, setRecords] = useState<SharedRecord[]>([]),
    [members, setMembers] = useState<Member[]>([]),
    [online, setOnline] = useState(false),
    [error, setError] = useState('')
  const [tab, setTab] = useState<'boards' | 'tasks' | 'calendar' | 'members'>('boards'),
    [boardId, setBoardId] = useState(''),
    [copy, setCopy] = useState(false)
  const [editor, setEditor] = useState<{
    kind: 'task' | 'event'
    record?: SharedRecord
    initialListId?: string
  } | null>(null)
  const [invite, setInvite] = useState(''),
    [invites, setInvites] = useState<{ id: string; expires_at: string }[]>([])
  useEffect(() => {
    let active = true,
      sequence = 0
    const refresh = async () => {
      const request = ++sequence
      try {
        const [r, m] = await Promise.all([
          api<SharedRecord[]>(`/projects/${project.id}/records`),
          api<Member[]>(`/projects/${project.id}/members`),
        ])
        if (active && request === sequence) {
          setRecords(r)
          setMembers(m)
          setOnline(true)
        }
      } catch (e) {
        if (active) {
          setOnline(false)
          setError((e as Error).message)
          if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessLost()
        }
      }
    }
    void refresh()
    const stream = new EventSource(`/api/projects/${project.id}/stream`)
    stream.addEventListener('change', () => void refresh())
    stream.addEventListener('heartbeat', () => {
      if (active) setOnline(true)
    })
    stream.addEventListener('revoked', () => {
      stream.close()
      onAccessLost()
    })
    stream.onerror = () => {
      if (active) setOnline(false)
    }
    const offline = () => setOnline(false)
    window.addEventListener('offline', offline)
    return () => {
      active = false
      stream.close()
      window.removeEventListener('offline', offline)
    }
  }, [project.id, onAccessLost])
  const refreshInvites = async () => setInvites(await api(`/projects/${project.id}/invites`))
  const act = async (fn: () => Promise<unknown>) => {
    setError('')
    try {
      await fn()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }
  const deleteRecord = (r: SharedRecord) => {
    if (confirm(`Delete “${r.data.title}” for everyone in this project?`))
      void act(() =>
        api(`/projects/${project.id}/records/${r.id}`, { revision: r.revision }, 'DELETE')
      )
  }
  const board = records.find(r => r.id === boardId && r.kind === 'board')
  const [query, setQuery] = useState('')
  const matched = (r: SharedRecord) =>
    JSON.stringify(r.data).toLowerCase().includes(query.toLowerCase())
  return (
    <div className="shared-project">
      <header className="shared-project-header">
        <div>
          <div className="section-eyebrow">SHARED WORKSPACE</div>
          <h1>{project.name}</h1>
          <span role="status">
            {online ? 'Connected' : 'Disconnected · task and calendar edits paused'}
          </span>
        </div>
        <nav>
          {(['boards', 'tasks', 'calendar', 'members'] as const).map(t => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t)
                setBoardId('')
                setEditor(null)
                if (t === 'members' && project.role === 'owner') void act(refreshInvites)
              }}
            >
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </nav>
        <input
          aria-label="Search this project"
          placeholder="Search this project"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </header>
      {error && (
        <p className="shared-error" role="alert">
          {error}
        </p>
      )}
      {tab === 'boards' &&
        (board ? (
          <>
            <div className="shared-board-heading">
              <button onClick={() => setBoardId('')}>← All boards</button>
              <h2>{String(board.data.title)}</h2>
            </div>
            <SharedBoard
              key={`${user.id}-${board.id}`}
              boardId={board.id}
              projectId={project.id}
              user={user}
              onAccessLost={onAccessLost}
            />
          </>
        ) : (
          <section className="shared-content">
            <div className="shared-actions">
              <button
                disabled={!online}
                onClick={() => {
                  const title = prompt('Board name', 'New board')
                  if (title?.trim())
                    void act(() =>
                      api(`/projects/${project.id}/records`, {
                        kind: 'board',
                        data: { title },
                      }).then(() => {})
                    )
                }}
              >
                + Board
              </button>
              <button disabled={!online} onClick={() => setCopy(true)}>
                Copy a personal board
              </button>
            </div>
            {copy && <CopyBoard project={project} onDone={() => setCopy(false)} />}
            <div className="shared-cards">
              {records
                .filter(r => r.kind === 'board' && matched(r))
                .map(r => (
                  <article key={r.id}>
                    <button className="shared-board-link" onClick={() => setBoardId(r.id)}>
                      {String(r.data.title)}
                    </button>
                    <div>
                      <button
                        disabled={!online}
                        onClick={() => {
                          const title = prompt('Rename board', String(r.data.title))
                          if (title)
                            void act(() =>
                              api(
                                `/projects/${project.id}/records/${r.id}`,
                                { revision: r.revision, data: { title } },
                                'PATCH'
                              )
                            )
                        }}
                      >
                        Rename
                      </button>
                      <button disabled={!online} onClick={() => deleteRecord(r)}>
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
            </div>
            {!records.some(r => r.kind === 'board') && (
              <p>Create a board, then invite someone to edit with you.</p>
            )}
          </section>
        ))}
      {tab === 'tasks' && (
        <TaskPlanner
          records={records.filter(r => r.kind === 'list' || matched(r))}
          members={members}
          online={online}
          onEdit={r => setEditor({ kind: 'task', record: r })}
          onCreate={listId => setEditor({ kind: 'task', initialListId: listId })}
          onUpdate={(r, data) =>
            void act(() =>
              api(
                `/projects/${project.id}/records/${r.id}`,
                { revision: r.revision, data },
                'PATCH'
              )
            )
          }
          onDelete={deleteRecord}
          onNewList={async name => {
            return act(() =>
              api(`/projects/${project.id}/records`, { kind: 'list', data: { title: name } })
            )
          }}
          onRenameList={r => {
            const title = prompt('List name', String(r.data.title))
            if (title)
              void act(() =>
                api(
                  `/projects/${project.id}/records/${r.id}`,
                  { revision: r.revision, data: { title } },
                  'PATCH'
                )
              )
          }}
        />
      )}
      {tab === 'calendar' && (
        <CalendarPlanner
          records={records.filter(matched)}
          members={members}
          online={online}
          onCreate={() => setEditor({ kind: 'event' })}
          onEdit={r => setEditor({ kind: r.kind as 'task' | 'event', record: r })}
        />
      )}
      {editor && (
        <div className="shared-modal" role="dialog" aria-label={`Edit ${editor.kind}`}>
          <RecordEditor
            key={editor.record?.id || editor.kind}
            {...editor}
            projectId={project.id}
            online={online}
            members={members}
            lists={records.filter(r => r.kind === 'list')}
            onDone={() => setEditor(null)}
          />
          {editor.record && (
            <button
              disabled={!online}
              onClick={() => {
                deleteRecord(editor.record!)
                setEditor(null)
              }}
            >
              Delete {editor.kind}
            </button>
          )}
        </div>
      )}
      {tab === 'members' && (
        <section className="shared-content">
          <h2>People in this project</h2>
          {members.map(m => (
            <p key={m.id}>
              {m.username} · {m.role}{' '}
              {project.role === 'owner' && m.role !== 'owner' && (
                <button
                  disabled={!online}
                  onClick={() =>
                    void act(() => api(`/projects/${project.id}/members/${m.id}`, {}, 'DELETE'))
                  }
                >
                  Remove access
                </button>
              )}
            </p>
          ))}
          {project.role === 'owner' && (
            <>
              <button
                disabled={!online}
                onClick={() =>
                  void act(async () => {
                    const r = await api<{ token: string }>(`/projects/${project.id}/invites`, {})
                    setInvite(`${location.origin}/#join=${r.token}`)
                    await refreshInvites()
                  })
                }
              >
                Create invitation link
              </button>
              {invite && (
                <label>
                  One person can use this link within 7 days
                  <input readOnly value={invite} onFocus={e => e.target.select()} />
                  <small>
                    {location.hostname === 'localhost'
                      ? 'This local link works on this MacBook only. Use your public Atlas address before inviting a friend.'
                      : 'Send this invitation to your friend. They only need a browser.'}
                  </small>
                </label>
              )}
              <h3>Unused invitations</h3>
              {invites.map(i => (
                <p key={i.id}>
                  Expires {new Date(i.expires_at).toLocaleString()}{' '}
                  <button
                    disabled={!online}
                    onClick={() =>
                      void act(async () => {
                        await api(`/projects/${project.id}/invites/${i.id}`, {}, 'DELETE')
                        await refreshInvites()
                        setInvite('')
                      })
                    }
                  >
                    Revoke
                  </button>
                </p>
              ))}
            </>
          )}
        </section>
      )}
    </div>
  )
}
