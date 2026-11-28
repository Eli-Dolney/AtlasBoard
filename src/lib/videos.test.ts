import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { areaHubData } from './areas'
import { saveCapture } from './capture'
import { convertIdea } from './planner'
import { VIDEO_STAGES, createVideo, ideaToVideo, moveVideo, videoListId, videoPipeline, videoStageOf } from './videos'

const listId = videoListId('default-ws')
const stageId = (key: string) => `${listId}-${key}`

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.workspaces.add({ id: 'default-ws', name: 'Test', lastModified: 1 })
  await db.areas.bulkAdd([
    { id: 'area-youtube', workspaceId: 'default-ws', name: 'YouTube', color: '#f00', icon: '▶️', sort: 0 },
    { id: 'area-family', workspaceId: 'default-ws', name: 'Family', color: '#0f0', icon: '•', sort: 1 },
  ])
  await db.playerProfiles.add({ id: 'p', workspaceId: 'default-ws', lifetimeXp: 0, rewardsEnabled: true, animationsEnabled: false, soundsEnabled: false, streaksEnabled: false, showXp: true, updatedAt: 1 })
})

describe('the video pipeline', () => {
  it('shows the five default stages before any video exists, without writing', async () => {
    const pipeline = await videoPipeline('default-ws')
    expect(pipeline.exists).toBe(false)
    expect(pipeline.stages.map(s => s.title)).toEqual(['Idea', 'Script', 'Filming', 'Editing', 'Published'])
    expect(pipeline.videos).toEqual([])
    expect(await db.lists.count()).toBe(0)
    expect(await db.taskStages.count()).toBe(0)
  })

  it('creates the Videos list once and starts a video at the first stage in the YouTube category', async () => {
    const first = await createVideo('default-ws', 'Desk tour', { url: 'https://youtu.be/1' })
    await createVideo('default-ws', 'Second', { areaId: 'area-family' })
    expect(await db.lists.toArray()).toMatchObject([{ id: listId, title: 'Videos', areaId: 'area-youtube' }])
    expect(await db.taskStages.where('listId').equals(listId).count()).toBe(VIDEO_STAGES.length)
    expect(await db.tasks.get(first)).toMatchObject({ listId, stageId: stageId('idea'), status: 'not-started', areaId: 'area-youtube', url: 'https://youtu.be/1' })
    const pipeline = await videoPipeline('default-ws')
    expect(pipeline.exists).toBe(true)
    expect(pipeline.videos.map(v => v.title)).toEqual(['Desk tour', 'Second'])
    expect(pipeline.videos[1].areaId).toBe('area-family')
  })

  it('moves a video through the stages, completing it at Published and reopening it on the way back', async () => {
    const id = await createVideo('default-ws', 'Desk tour')
    for (const key of ['script', 'filming', 'editing']) {
      await moveVideo(id, stageId(key), 'default-ws')
      expect(await db.tasks.get(id)).toMatchObject({ stageId: stageId(key), status: 'in-progress' })
    }
    await moveVideo(id, stageId('published'), 'default-ws')
    const published = await db.tasks.get(id)
    expect(published).toMatchObject({ stageId: stageId('published'), status: 'done' })
    expect(published?.completedAt).toBeTypeOf('number')
    expect(await db.rewardActivities.where('sourceKey').equals(`task:${id}`).count()).toBe(1)
    await moveVideo(id, stageId('editing'), 'default-ws')
    const reopened = await db.tasks.get(id)
    expect(reopened).toMatchObject({ stageId: stageId('editing'), status: 'in-progress' })
    expect(reopened?.completedAt).toBeUndefined()
    await expect(moveVideo(id, 'some-other-stage', 'default-ws')).rejects.toThrow('not part of this pipeline')
  })

  it('places a video by its stage, falling back to its status when the stage is gone', async () => {
    const { stages } = await videoPipeline('default-ws')
    expect(videoStageOf({ stageId: stageId('filming'), status: 'in-progress' }, stages)?.title).toBe('Filming')
    expect(videoStageOf({ stageId: 'deleted', status: 'in-progress' }, stages)?.title).toBe('Script')
    expect(videoStageOf({ status: 'done' }, stages)?.title).toBe('Published')
    expect(videoStageOf({}, stages)?.title).toBe('Idea')
  })

  it('turns an idea into a video once, keeping its link, notes, tags and category', async () => {
    await db.ideas.add({ id: 'i1', workspaceId: 'default-ws', title: 'React to this', content: 'Hook first', tags: ['shorts'], areaId: 'area-family', url: 'https://www.youtube.com/watch?v=abc', createdAt: 1, updatedAt: 1 })
    const id = await ideaToVideo('i1')
    expect(await db.tasks.get(id)).toMatchObject({ title: 'React to this', description: 'Hook first', tags: ['shorts'], areaId: 'area-family', url: 'https://www.youtube.com/watch?v=abc', listId, stageId: stageId('idea') })
    expect((await db.ideas.get('i1'))?.linkedTaskId).toBe(id)
    expect(await ideaToVideo('i1')).toBe(id)
    expect(await db.tasks.count()).toBe(1)
  })

  it('moves an idea’s existing task into the pipeline instead of duplicating it', async () => {
    await db.ideas.add({ id: 'i2', workspaceId: 'default-ws', title: 'Uncategorised', content: '', tags: [], url: 'https://youtu.be/9', createdAt: 1, updatedAt: 1 })
    const taskId = await convertIdea('i2', 'task')
    expect(await ideaToVideo('i2')).toBe(taskId)
    expect(await db.tasks.get(taskId)).toMatchObject({ listId, stageId: stageId('idea'), url: 'https://youtu.be/9' })
    expect(await db.tasks.count()).toBe(1)
  })

  it('is saved from quick add with a publish date, and the hub lists it apart from ordinary tasks', async () => {
    await db.lists.add({ id: 'l1', workspaceId: 'default-ws', title: 'List', sort: 0 })
    await db.tasks.add({ id: 'plain', listId: 'l1', title: 'Buy tripod', areaId: 'area-youtube', status: 'not-started', sort: 1 })
    const result = await saveCapture('default-ws', { type: 'video', title: 'Desk tour', date: '2026-01-16', url: 'https://youtu.be/1' })
    expect(result).toMatchObject({ type: 'task', title: 'Desk tour', where: 'Videos' })
    const video = await db.tasks.get(result.id)
    expect(video).toMatchObject({ listId, areaId: 'area-youtube', url: 'https://youtu.be/1', dueAt: new Date(2026, 0, 16).getTime() })
    await createVideo('default-ws', 'Family vlog', { areaId: 'area-family' })

    const hub = await areaHubData('default-ws', 'area-youtube', new Date(2026, 0, 14, 12).getTime())
    expect(hub.tasks.map(t => t.id)).toEqual(['plain'])
    expect(hub.videos.videos.map(v => v.id)).toEqual([result.id])
    expect(hub.videos.stages).toHaveLength(5)
    expect(hub.upcoming.map(u => u.id)).toEqual([result.id])
    await moveVideo(result.id, stageId('published'), 'default-ws')
    const after = await areaHubData('default-ws', 'area-youtube', new Date(2026, 0, 14, 12).getTime())
    expect(after.videos.videos.map(v => v.status)).toEqual(['done'])
    expect(after.upcoming).toEqual([])
  })
})
