import { z } from 'zod'
export const credentials = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{3,32}$/),
  password: z.string().min(12).max(128),
})
export const uuid = z.string().uuid()
// Attachment ids are made on the device; keep them to a safe, bounded shape.
export const attachmentId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/)
const title = z.string().trim().min(1).max(200)
export const boardData = z.object({ title })
export const listData = z.object({ title }).strict()
export const taskData = z
  .object({
    title,
    description: z.string().max(10000).default(''),
    listId: z.union([z.string().uuid(), z.literal('')]).default(''),
    status: z.enum(['not-started', 'in-progress', 'blocked', 'done']).default('not-started'),
    assignee: z.string().max(32).default(''),
    dueAt: z.string().max(30).default(''),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
  })
  .strict()
export const eventData = z
  .object({
    title,
    description: z.string().max(10000).default(''),
    startAt: z.string().datetime(),
    endAt: z.string().datetime(),
    allDay: z.boolean().default(false),
    assignee: z.string().max(32).default(''),
    category: z.enum(['general', 'upload', 'work', 'interview', 'activity']).default('general'),
    location: z.string().max(300).default(''),
  })
  .strict()
  .refine(x => x.endAt >= x.startAt, 'End must follow start')
export function parseData(kind: string, data: unknown) {
  if (kind === 'list') return listData.parse(data)
  if (kind === 'board') return boardData.parse(data)
  if (kind === 'task') return taskData.parse(data)
  if (kind === 'event') return eventData.parse(data)
  throw new Error('Unknown record kind')
}
export const graphSchema = z
  .object({
    nodes: z
      .array(
        z.object({
          id: z.string().min(1).max(200),
          type: z.string().max(50).optional(),
          position: z.object({ x: z.number().finite(), y: z.number().finite() }),
          data: z.record(z.string(), z.json()),
        })
      )
      .max(2000),
    edges: z
      .array(
        z.object({
          id: z.string().min(1).max(200),
          source: z.string().max(200),
          target: z.string().max(200),
          label: z.string().max(1000).optional(),
        })
      )
      .max(5000),
  })
  .superRefine((g, ctx) => {
    if (
      new Set(g.nodes.map(n => n.id)).size !== g.nodes.length ||
      new Set(g.edges.map(e => e.id)).size !== g.edges.length
    )
      ctx.addIssue({ code: 'custom', message: 'Duplicate graph IDs' })
    const ids = new Set(g.nodes.map(n => n.id))
    if (g.edges.some(e => !ids.has(e.source) || !ids.has(e.target)))
      ctx.addIssue({ code: 'custom', message: 'Connection references missing node' })
  })
