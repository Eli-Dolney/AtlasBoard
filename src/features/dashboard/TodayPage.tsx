import { useToday } from '../planner/plannerHooks'
import { activeWorkspaceTasks } from '../../lib/tasks'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../lib/db'
import { inSelectedAreas } from '../../lib/areaSelection'
import { expandCalendarEvents } from '../../lib/calendar'
import { openAtlasItem } from '../../lib/navigation'
import { PageHeading, QuickCapture, TopThree } from '../planner/PlannerShared'

export default function TodayPage({
  workspaceId,
  selectedAreas,
  onNavigate,
}: {
  workspaceId: string
  selectedAreas: string[]
  onNavigate: (route: string) => void
}) {
  const today = useToday()
  const tasks = useLiveQuery(() => activeWorkspaceTasks(workspaceId), [workspaceId], [])
  const events = useLiveQuery(
    () => db.calendarEvents.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const focusSessions = useLiveQuery(
    () => db.focusSessions.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const areas = useLiveQuery(
    () => db.areas.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const start = new Date(`${today}T00:00:00`),
    end = new Date(start)
  end.setDate(end.getDate() + 1)
  const visible = tasks.filter(t => inSelectedAreas(t.areaId, selectedAreas))
  const agenda = [
    ...expandCalendarEvents(
      events.filter(e => inSelectedAreas(e.areaId, selectedAreas)),
      start.getTime(),
      end.getTime()
    ).map(e => ({
      key: e.occurrenceId,
      id: e.sourceEventId,
      title: e.title,
      at: e.startAt,
      kind: 'Event',
      type: 'event' as const,
      areaId: e.areaId,
      allDay: e.allDay,
    })),
    ...visible.flatMap(t => [
      ...(t.scheduledStartAt && t.scheduledStartAt >= +start && t.scheduledStartAt < +end
        ? [
            {
              key: `work-${t.id}`,
              id: t.id,
              title: t.title,
              at: t.scheduledStartAt,
              kind: 'Work block',
              type: 'task' as const,
              areaId: t.areaId,
              allDay: false,
            },
          ]
        : []),
      ...(t.dueAt && t.dueAt >= +start && t.dueAt < +end
        ? [
            {
              key: `due-${t.id}`,
              id: t.id,
              title: t.title,
              at: t.dueAt,
              kind: 'Deadline',
              type: 'task' as const,
              areaId: t.areaId,
              allDay: true,
            },
          ]
        : []),
    ]),
  ].sort((a, b) => a.at - b.at)
  const overdue = visible.filter(t => t.status !== 'done' && t.dueAt && t.dueAt < +start)
  return (
    <div className="planner-page today-home">
      <PageHeading
        eyebrow={start
          .toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
          .toUpperCase()}
        title="A little intention. A little progress."
        description="Your plans, people, and possibilities. One day at a time."
      >
        <button className="btn btn-ghost" onClick={() => onNavigate('review')}>
          ◴ Weekly review
        </button>
        <button className="btn btn-secondary" onClick={() => onNavigate('journal')}>
          ☾ Nightly review
        </button>
      </PageHeading>
      <div className="today-layout">
        <TopThree workspaceId={workspaceId} initialDate={today} />
        <section className="planner-card agenda-card">
          <div className="section-title">
            <h2>On your calendar</h2>
            <button className="text-button" onClick={() => onNavigate('calendar')}>
              View calendar ↗
            </button>
          </div>
          {agenda.length ? (
            agenda.map(item => (
              <button
                className="agenda-item"
                key={item.key}
                onClick={() => openAtlasItem(item.type, item.id)}
              >
                <time>
                  {item.allDay
                    ? 'All day'
                    : new Date(item.at).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                </time>
                <span
                  className="agenda-marker"
                  style={{
                    background:
                      areas.find(a => a.id === item.areaId)?.color ?? 'var(--brand-primary)',
                  }}
                />
                <span>
                  <strong>{item.title}</strong>
                  <small>
                    {item.kind} · {areas.find(a => a.id === item.areaId)?.name ?? 'Uncategorized'}
                  </small>
                </span>
              </button>
            ))
          ) : (
            <div className="planner-empty">
              <span>◷</span>
              <h3>A little breathing room</h3>
              <p>No plans on your calendar today.</p>
              <button className="text-button" onClick={() => onNavigate('calendar')}>
                Plan some time →
              </button>
            </div>
          )}
        </section>
      </div>
      <section className="planner-card today-focus">
        <div>
          <p className="eyebrow">BUILD A LITTLE FOCUS INTO YOUR DAY</p>
          <h2>One task. Your full attention.</h2>
          <p className="muted">
            {Math.round(
              focusSessions
                .filter(s => s.type === 'work' && s.completedAt >= +start && s.completedAt < +end)
                .reduce((n, s) => n + s.duration, 0)
            )}{' '}
            minutes of focus today
          </p>
        </div>
        <button className="btn btn-secondary" onClick={() => onNavigate('focus')}>
          ◷ Open focus clock
        </button>
      </section>
      <QuickCapture workspaceId={workspaceId} />
      <div className="evening-banner">
        <div>
          <p className="eyebrow">CLOSE THE DAY WITH A CLEARER HEAD</p>
          <h2>Leave your thoughts here. Start fresh tomorrow.</h2>
          <p>Write a little, gather loose ends, and choose what comes next.</p>
        </div>
        <button className="btn btn-primary" onClick={() => onNavigate('journal')}>
          Open your journal →
        </button>
      </div>
      <details className="planner-card overdue-panel">
        <summary>
          Needs attention <span className="count-pill">{overdue.length}</span>
        </summary>
        {overdue.length ? (
          overdue.map(t => (
            <div className="planner-row" key={t.id}>
              <button className="text-button" onClick={() => openAtlasItem('task', t.id)}>
                {t.title}
              </button>
              <small className="muted">Due {new Date(t.dueAt!).toLocaleDateString()}</small>
            </div>
          ))
        ) : (
          <p className="muted">No overdue tasks.</p>
        )}
      </details>
    </div>
  )
}
