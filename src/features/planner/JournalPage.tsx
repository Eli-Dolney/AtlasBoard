import { useAction } from './plannerHooks'
import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type JournalEntry } from '../../lib/db'
import {
  captureFromJournal,
  createJournalEntry,
  localDate,
  shiftDate,
  splitTags,
} from '../../lib/planner'
import { RichTextEditor } from '../../components/RichTextEditor'
import { useAtlasItemSelection } from '../../lib/itemSelection'
import { openAtlasItem } from '../../lib/navigation'
import { AreaSelect, PageHeading, TopThree } from './PlannerShared'
import { inSelectedAreas, useAreaSelection } from '../../lib/areaSelection'

export default function JournalPage({ workspaceId }: { workspaceId: string }) {
  const journals = useLiveQuery(
    () => db.journals.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const templates = useLiveQuery(
    () => db.journalTemplates.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const entries = useLiveQuery(
    () => db.journalEntries.where('workspaceId').equals(workspaceId).reverse().sortBy('date'),
    [workspaceId],
    []
  )
  const [journalId, setJournal] = useState(''),
    [date, setDate] = useState(localDate()),
    [templateId, setTemplate] = useState<string | null>(null)
  const [selected, select] = useAtlasItemSelection('journal')
  const [search, setSearch] = useState(''),
    [newName, setNewName] = useState(''),
    [editingTemplates, setEditingTemplates] = useState(false)
  const categories = useAreaSelection()
  const action = useAction()
  const currentJournal =
    journalId || journals.find(j => j.id === `journal-${workspaceId}`)?.id || journals[0]?.id || ''
  const active = entries.find(e => e.id === selected)
  const chosenTemplate =
    templateId ?? templates.find(t => t.id === `nightly-${workspaceId}`)?.id ?? ''
  const filtered = entries.filter(
    e =>
      e.journalId === currentJournal &&
      inSelectedAreas(e.areaId, categories) &&
      `${e.title} ${e.content.replace(/<[^>]+>/g, ' ')} ${e.tags.join(' ')}`
        .toLowerCase()
        .includes(search.toLowerCase())
  )
  const newEntry = () =>
    action.run(async () =>
      select(
        await createJournalEntry(workspaceId, currentJournal, date, chosenTemplate || undefined)
      )
    )
  return (
    <div className="planner-page">
      <PageHeading
        eyebrow="MAKE SPACE FOR YOURSELF"
        title="Your journal"
        description="Dreams, daily life, and everything in between."
      >
        <button
          className="btn btn-secondary"
          onClick={() => setEditingTemplates(!editingTemplates)}
        >
          Edit templates
        </button>
      </PageHeading>
      <div className="journal-tabs" role="group" aria-label="Journals">
        {journals.map(j => (
          <button
            className={`btn ${currentJournal === j.id ? 'btn-primary' : 'btn-secondary'}`}
            key={j.id}
            onClick={() => {
              setJournal(j.id)
              select(null)
              setTemplate(j.id === `journal-${workspaceId}` ? `nightly-${workspaceId}` : '')
            }}
          >
            {j.title}
          </button>
        ))}
      </div>
      <details className="planner-card compact-card">
        <summary>Manage journals</summary>
        <form
          className="planner-toolbar"
          onSubmit={e => {
            e.preventDefault()
            void action.run(async () => {
              if (!newName.trim()) return
              const id = crypto.randomUUID()
              await db.journals.add({
                id,
                workspaceId,
                title: newName.trim(),
                createdAt: Date.now(),
              })
              setJournal(id)
              select(null)
              setTemplate('')
              setNewName('')
            })
          }}
        >
          <input
            className="input"
            aria-label="New journal name"
            placeholder="A journal of your own…"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            required
          />
          <button className="btn btn-secondary">Add journal</button>
        </form>
        {journals.map(j => (
          <label className="planner-row" key={j.id}>
            <span>Journal name</span>
            <input
              key={`${j.id}-${j.title}`}
              className="input"
              aria-label={`Rename ${j.title}`}
              defaultValue={j.title}
              onBlur={e => {
                if (e.target.value.trim())
                  void action.run(() => db.journals.update(j.id, { title: e.target.value.trim() }))
              }}
            />
          </label>
        ))}
      </details>
      {editingTemplates && (
        <section className="planner-card">
          <h2>Templates</h2>
          <p className="muted">
            Changes apply only to new entries. Your past writing stays as it is.
          </p>
          {templates.map(t => (
            <TemplateEditor key={t.id} id={t.id} title={t.title} content={t.content} />
          ))}
          <button
            className="btn btn-secondary"
            onClick={() =>
              void action.run(() =>
                db.journalTemplates.add({
                  id: crypto.randomUUID(),
                  workspaceId,
                  title: 'New template',
                  content: '<p></p>',
                  updatedAt: Date.now(),
                })
              )
            }
          >
            ＋ Add template
          </button>
        </section>
      )}
      <div className="journal-layout">
        <aside className="planner-card journal-browser">
          <h2>Entries</h2>
          <input
            className="input"
            aria-label="Search journal entries"
            placeholder="Search your writing…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <label className="field-label">
            Entry date
            <input
              className="input"
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
            />
          </label>
          <select
            className="select"
            aria-label="Entry template"
            value={chosenTemplate}
            onChange={e => setTemplate(e.target.value)}
          >
            <option value="">Blank page</option>
            {templates.map(t => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <button
            className="btn btn-primary"
            disabled={!currentJournal || !date || action.busy}
            onClick={() => void newEntry()}
          >
            ＋ New entry
          </button>
          <div className="entry-list">
            {filtered.map(e => (
              <button
                key={e.id}
                className={`entry-link ${e.id === selected ? 'active' : ''}`}
                onClick={() => select(e.id)}
              >
                <small>
                  {new Date(`${e.date}T12:00:00`).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </small>
                <strong>{e.title}</strong>
                <span>{e.content.replace(/<[^>]+>/g, ' ').slice(0, 90)}</span>
              </button>
            ))}
            {!filtered.length && (
              <p className="muted">Your next thought is a good place to start.</p>
            )}
          </div>
        </aside>
        <div className="journal-writing">
          {active ? (
            <EntryEditor key={active.id} entry={active} />
          ) : (
            <section className="planner-card planner-empty">
              <span>☾</span>
              <h2>There’s room for all of it.</h2>
              <p>Start a new entry or return to an earlier page.</p>
              <button
                className="btn btn-primary"
                disabled={!currentJournal || action.busy}
                onClick={() => void newEntry()}
              >
                Start writing
              </button>
            </section>
          )}
          <TopThree
            workspaceId={workspaceId}
            initialDate={shiftDate(active?.date ?? date, 1)}
            review
          />
        </div>
      </div>
      {action.feedback}
    </div>
  )
}
function TemplateEditor({ id, title, content }: { id: string; title: string; content: string }) {
  const action = useAction()
  return (
    <details className="template-editor">
      <summary>{title}</summary>
      <input
        className="input"
        aria-label="Template title"
        defaultValue={title}
        onBlur={e => {
          if (e.target.value.trim())
            void action.run(() =>
              db.journalTemplates.update(id, {
                title: e.target.value.trim(),
                updatedAt: Date.now(),
              })
            )
        }}
      />
      <RichTextEditor
        content={content}
        onChange={html =>
          void action.run(() =>
            db.journalTemplates.update(id, { content: html, updatedAt: Date.now() })
          )
        }
      />
      {action.feedback}
    </details>
  )
}
function EntryEditor({ entry }: { entry: JournalEntry }) {
  const [draft, setDraft] = useState(entry),
    [status, setStatus] = useState('Saved'),
    [thought, setThought] = useState('')
  const latestDraft = useRef(entry)
  const queue = useRef(Promise.resolve()),
    mounted = useRef(true),
    revision = useRef(0)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const action = useAction()
  const links = useLiveQuery(async () => {
    const current = await db.journalEntries.get(entry.id)
    return {
      tasks: (await db.tasks.bulkGet(current?.linkedTaskIds ?? [])).filter(t => !!t),
      ideas: (await db.ideas.bulkGet(current?.linkedIdeaIds ?? [])).filter(i => !!i),
    }
  }, [entry.id])
  const save = (patch: Partial<JournalEntry>) => {
    latestDraft.current = { ...latestDraft.current, ...patch }
    setDraft(latestDraft.current)
    const { title, content, date, areaId, tags } = latestDraft.current
    const snapshot = { title, content, date, areaId, tags }
    setStatus('Saving…')
    const version = ++revision.current
    queue.current = queue.current
      .catch(() => {})
      .then(async () => {
        await db.journalEntries.update(entry.id, { ...snapshot, updatedAt: Date.now() })
        if (mounted.current && version === revision.current) setStatus('Saved')
      })
      .catch(() => {
        if (mounted.current) setStatus('Save failed — retry below')
      })
  }
  const capture = (kind: 'task' | 'idea', text = thought) =>
    action.run(async () => {
      await captureFromJournal(entry.id, text, kind)
      setThought('')
    })
  return (
    <section className="planner-card entry-editor">
      <div className="section-title">
        <input
          className="entry-title"
          aria-label="Entry title"
          value={draft.title}
          onChange={e => save({ title: e.target.value })}
        />
        <span className="save-status" role="status">
          {status}
        </span>
      </div>
      <div className="planner-toolbar">
        <input
          className="input"
          aria-label="Journal entry date"
          type="date"
          value={draft.date}
          onChange={e => {
            if (e.target.value) save({ date: e.target.value })
          }}
        />
        <AreaSelect
          workspaceId={entry.workspaceId}
          value={draft.areaId}
          onChange={areaId => save({ areaId })}
        />
        <input
          className="input"
          aria-label="Entry tags"
          placeholder="Tags, separated by commas"
          defaultValue={draft.tags.join(', ')}
          onBlur={e => save({ tags: splitTags(e.target.value) })}
        />
      </div>
      <RichTextEditor
        content={draft.content}
        onChange={content => save({ content })}
        onCreateTask={text => void capture('task', text)}
        className="journal-prose"
      />
      {status.startsWith('Save failed') && (
        <button
          className="btn btn-secondary"
          onClick={() =>
            save({
              title: draft.title,
              content: draft.content,
              date: draft.date,
              areaId: draft.areaId,
              tags: draft.tags,
            })
          }
        >
          Retry saving
        </button>
      )}
      <div className="journal-capture">
        <h3>A thought you want to act on?</h3>
        <p className="muted">
          Copy a thought here, or select text above to create a task. Your writing stays intact.
        </p>
        <input
          className="input"
          aria-label="Thought to capture"
          placeholder="Something worth keeping…"
          value={thought}
          onChange={e => setThought(e.target.value)}
        />
        <div className="planner-toolbar">
          <button
            className="btn btn-secondary"
            disabled={!thought.trim() || action.busy}
            onClick={() => void capture('task')}
          >
            ＋ Task
          </button>
          <button
            className="btn btn-secondary"
            disabled={!thought.trim() || action.busy}
            onClick={() => void capture('idea')}
          >
            ＋ Idea
          </button>
        </div>
        {links?.tasks.map(t => (
          <button key={t.id} className="link-chip" onClick={() => openAtlasItem('task', t.id)}>
            ✓ {t.title} ↗
          </button>
        ))}
        {links?.ideas.map(i => (
          <button key={i.id} className="link-chip" onClick={() => openAtlasItem('idea', i.id)}>
            ◇ {i.title} ↗
          </button>
        ))}
      </div>
      {action.feedback}
    </section>
  )
}
