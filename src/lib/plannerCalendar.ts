import type { Task } from './db'
export type CalendarTask = Task & {
  occurrenceAt: number
  occurrenceKind: 'deadline' | 'work'
  occurrenceKey: string
}
export function taskCalendarEntries(tasks: Task[]): CalendarTask[] {
  return tasks.flatMap(task => [
    ...(task.dueAt != null
      ? [
          {
            ...task,
            occurrenceAt: task.dueAt,
            occurrenceKind: 'deadline' as const,
            occurrenceKey: `${task.id}-deadline`,
          },
        ]
      : []),
    ...(task.scheduledStartAt != null
      ? [
          {
            ...task,
            occurrenceAt: task.scheduledStartAt,
            occurrenceKind: 'work' as const,
            occurrenceKey: `${task.id}-work`,
          },
        ]
      : []),
  ])
}
