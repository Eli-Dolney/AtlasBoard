import { db, type Task, type TaskStage } from './db'
import { presentDefaultAreaId } from './lifeBootstrap'
import { setTaskCompleted } from './life'
import { createTask, moveTask, setTaskStatus } from './planner'

// The video pipeline is an ordinary task list with five stages, so every video
// is a task: it has a link, a publish date, a checklist, and shows up on the
// Tasks board as well as on the YouTube hub. No extra table.

export const VIDEO_STAGES: { key: string; title: string; status: TaskStage['status'] }[] = [
  { key: 'idea', title: 'Idea', status: 'not-started' },
  { key: 'script', title: 'Script', status: 'in-progress' },
  { key: 'filming', title: 'Filming', status: 'in-progress' },
  { key: 'editing', title: 'Editing', status: 'in-progress' },
  { key: 'published', title: 'Published', status: 'done' },
]

export const videoListId = (workspaceId: string) => `videos-${workspaceId}`

const defaultStages = (listId: string): TaskStage[] =>
  VIDEO_STAGES.map((stage, sort) => ({ id: `${listId}-${stage.key}`, listId, title: stage.title, status: stage.status, sort }))

// Creates the Videos list and its stages the first time a video is added.
// Call inside a transaction that covers lists, taskStages and areas.
export async function ensureVideoPipeline(workspaceId: string) {
  const listId = videoListId(workspaceId)
  if (!(await db.lists.get(listId)))
    await db.lists.add({ id: listId, workspaceId, title: 'Videos', sort: Date.now(), areaId: await presentDefaultAreaId(workspaceId, 'area-youtube') })
  let stages = await db.taskStages.where('listId').equals(listId).sortBy('sort')
  if (!stages.length) {
    stages = defaultStages(listId)
    await db.taskStages.bulkAdd(stages)
  }
  return { listId, stages }
}

// The column a video sits in: its own stage, else the first one matching its status.
export function videoStageOf(task: Pick<Task, 'stageId' | 'status'>, stages: TaskStage[]) {
  const status = task.status ?? 'not-started'
  return stages.find(s => s.id === task.stageId && s.status === status) ?? stages.find(s => s.status === status) ?? stages[0]
}

export type VideoPipeline = { listId: string; exists: boolean; stages: TaskStage[]; videos: Task[] }

// Read-only: before the first video exists the default stages are returned
// so the hub can still draw its columns.
export async function videoPipeline(workspaceId: string): Promise<VideoPipeline> {
  const listId = videoListId(workspaceId)
  const [list, stages, tasks] = await Promise.all([
    db.lists.get(listId),
    db.taskStages.where('listId').equals(listId).sortBy('sort'),
    db.tasks.where('listId').equals(listId).sortBy('sort'),
  ])
  return { listId, exists: !!list, stages: stages.length ? stages : defaultStages(listId), videos: tasks.filter(t => !t.archived) }
}

export type VideoDraft = Pick<Task, 'areaId' | 'url' | 'description' | 'tags' | 'dueAt'>

export async function createVideo(workspaceId: string, title: string, draft: VideoDraft = {}) {
  return db.transaction('rw', [db.tasks, db.lists, db.taskStages, db.areas], async () => {
    const { listId, stages } = await ensureVideoPipeline(workspaceId)
    const first = stages[0]
    return createTask(workspaceId, title, {
      ...draft,
      areaId: draft.areaId ?? (await presentDefaultAreaId(workspaceId, 'area-youtube')),
      listId,
      stageId: first.id,
      status: first.status,
    })
  })
}

// Moves a video to another stage. Reaching a "done" stage completes the task
// (with its reward); moving back out reopens it.
export async function moveVideo(taskId: string, stageId: string, workspaceId: string) {
  const task = await db.tasks.get(taskId)
  const stage = await db.taskStages.get(stageId)
  if (!task || !stage || stage.listId !== task.listId) throw new Error('That stage is not part of this pipeline.')
  await setTaskStatus(taskId, stage.status, stage.id)
  if (stage.status === 'done' && task.status !== 'done') await setTaskCompleted(taskId, workspaceId, true)
}

// Turns an idea into a video at the first stage, keeping its link, notes, tags
// and category. An idea that already became a task moves that task into the pipeline.
export async function ideaToVideo(ideaId: string) {
  return db.transaction('rw', [db.ideas, db.tasks, db.lists, db.taskStages, db.areas], async () => {
    const idea = await db.ideas.get(ideaId)
    if (!idea) throw new Error('Idea not found.')
    const { listId, stages } = await ensureVideoPipeline(idea.workspaceId)
    const linked = idea.linkedTaskId ? await db.tasks.get(idea.linkedTaskId) : undefined
    if (linked) {
      if (linked.listId !== listId) {
        await moveTask(linked.id, listId)
        if (!linked.url && idea.url) await db.tasks.update(linked.id, { url: idea.url })
      }
      return linked.id
    }
    const first = stages[0]
    const taskId = await createTask(idea.workspaceId, idea.title, {
      description: idea.content,
      areaId: idea.areaId ?? (await presentDefaultAreaId(idea.workspaceId, 'area-youtube')),
      tags: idea.tags,
      url: idea.url,
      listId,
      stageId: first.id,
      status: first.status,
    })
    await db.ideas.update(ideaId, { linkedTaskId: taskId, updatedAt: Date.now() })
    return taskId
  })
}
