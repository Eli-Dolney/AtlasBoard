import type { SharedRecord } from './api'
export const statuses = {
  'not-started': 'To do',
  'in-progress': 'In progress',
  blocked: 'Blocked',
  done: 'Done',
}
export const categories = {
  general: 'Event',
  upload: 'Upload',
  work: 'Work',
  interview: 'Interview',
  activity: 'Activity',
}
export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
export function onDay(record: SharedRecord, day: Date) {
  if (record.kind === 'task') return record.data.dueAt === dayKey(day)
  if (record.kind !== 'event') return false
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  const starts = new Date(String(record.data.startAt)),
    ends = new Date(String(record.data.endAt))
  return starts < end && (ends > day || starts.getTime() === day.getTime())
}
