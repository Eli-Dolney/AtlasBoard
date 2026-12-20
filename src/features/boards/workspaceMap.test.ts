import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../lib/db'
import { buildForest, isCrossLink } from './boardLayouts'
import { buildWorkspaceMap, loadWorkspaceSnapshot, type WorkspaceSnapshot } from './workspaceMap'

const base: WorkspaceSnapshot = {
  name: 'Home',
  now: 1_000,
  areas: [
    { id: 'work', workspaceId: 'ws', name: 'Work', color: '#2563eb', icon: '💼', sort: 0 },
    { id: 'life', workspaceId: 'ws', name: 'Life', color: '#16a34a', icon: '🌱', sort: 1 },
    { id: 'old', workspaceId: 'ws', name: 'Old', color: '#000000', icon: '🗄', sort: 2, archived: true },
  ],
  projects: [{ id: 'p1', workspaceId: 'ws', title: 'Launch site', description: '', areaId: 'work', tags: [], status: 'active', createdAt: 1, updatedAt: 1 }],
  lists: [
    { id: 'l1', workspaceId: 'ws', title: 'Launch tasks', sort: 0, projectId: 'p1' },
    { id: 'l2', workspaceId: 'ws', title: 'Chores', sort: 1, areaId: 'life' },
  ],
  tasks: [
    { id: 't1', listId: 'l1', title: 'Write copy', sort: 0 },
    { id: 't2', listId: 'l1', title: 'Proofread', sort: 1, parentId: 't1', dependencyIds: ['t1'] },
    { id: 't3', listId: 'l1', title: 'Old task', sort: 2, status: 'done' },
    { id: 't4', listId: 'l2', title: 'Water plants', sort: 0, areaId: 'life' },
    { id: 't5', listId: 'l2', title: 'Hidden', sort: 1, archived: true },
  ],
  notes: [
    { id: 'n1', workspaceId: 'ws', title: 'Copy ideas', content: '<p>See [[Brand guide]] and [[Nowhere]]</p>', areaId: 'work', projectId: 'p1', linkedTaskIds: ['t1'], createdAt: 1, updatedAt: 1 },
    { id: 'n2', workspaceId: 'ws', title: 'Garden plan', content: '', areaId: 'life', createdAt: 1, updatedAt: 1 },
  ],
  docs: [
    { id: 'd1', workspaceId: 'ws', title: 'Brand guide', content: '', areaId: 'work', createdAt: 1, updatedAt: 1 },
    { id: 'd2', workspaceId: 'ws', title: 'Colours', content: '', parentId: 'd1', areaId: 'work', createdAt: 1, updatedAt: 1 },
  ],
  goals: [{ id: 'g1', workspaceId: 'ws', title: 'Ship v1', category: 'work', progress: 40, status: 'active', areaId: 'work', createdAt: 1, updatedAt: 1 }],
  milestones: [{ id: 'm1', goalId: 'g1', title: 'Beta', completed: true, sort: 0 }],
  ideas: [{ id: 'i1', workspaceId: 'ws', title: 'Podcast', content: '', areaId: 'unknown-area', tags: [], linkedTaskId: 't4', createdAt: 1, updatedAt: 1 }],
  habits: [{ id: 'h1', workspaceId: 'ws', title: 'Walk', frequency: 'daily', timeOfDay: 'morning', color: '#000', areaId: 'life', createdAt: 1 }],
  events: [
    { id: 'e1', workspaceId: 'ws', areaId: 'life', title: 'Dentist', startAt: 5_000, endAt: 6_000, allDay: false, createdAt: 1, updatedAt: 1 },
    { id: 'e0', workspaceId: 'ws', areaId: 'life', title: 'Past thing', startAt: 10, endAt: 20, allDay: false, createdAt: 1, updatedAt: 1 },
  ],
  boards: [
    { id: 'self', workspaceId: 'ws', title: 'This map', data: '', updatedAt: 1, areaId: 'work' },
    { id: 'b1', workspaceId: 'ws', title: 'Launch map', data: '', updatedAt: 1, areaId: 'work', projectId: 'p1' },
  ],
  excludeBoardId: 'self',
}

describe('workspace map', () => {
  const built = buildWorkspaceMap(base, 'w')
  const labels = built.nodes.map(node => node.data.label as string)
  const byLabel = (label: string) => built.nodes.find(node => node.data.label === label)!
  const forest = buildForest(built.nodes, built.edges)
  const parentLabel = (label: string) => built.nodes.find(node => node.id === forest.parent.get(byLabel(label).id))?.data.label

  it('grows one tree from the workspace with a branch per live area', () => {
    expect(forest.roots).toHaveLength(1)
    expect(labels[0]).toBe('🧠 Home')
    expect(labels).toContain('💼 Work')
    expect(labels).toContain('🌱 Life')
    expect(labels.some(label => label.includes('Old'))).toBe(false)
    expect(byLabel('💼 Work').data.borderColor).toBe('#2563eb')
  })

  it('hangs tasks, notes and maps under their project and nests subtasks', () => {
    expect(parentLabel('📁 Launch site')).toBe('🚀 Projects · 1')
    expect(parentLabel('Write copy')).toBe('📁 Launch site')
    expect(parentLabel('Proofread')).toBe('Write copy')
    expect(parentLabel('📝 Copy ideas')).toBe('📁 Launch site')
    expect(parentLabel('🗺 Launch map')).toBe('📁 Launch site')
  })

  it('leaves out finished and archived tasks, past events and the map itself', () => {
    for (const hidden of ['Old task', 'Hidden', 'Past thing', 'This map']) expect(labels.some(label => label.includes(hidden))).toBe(false)
  })

  it('links every node to the real item', () => {
    expect(byLabel('Write copy').data.linkedTaskId).toBe('t1')
    expect(byLabel('📝 Garden plan').data.linkedNoteId).toBe('n2')
    expect(byLabel('📄 Brand guide').data.linkedDocId).toBe('d1')
    expect(byLabel('Ship v1 · 40%').data.linkedGoalId).toBe('g1')
    expect(byLabel('📁 Launch site').data.linkedProjectId).toBe('p1')
    expect(byLabel('🗺 Launch map').data.linkedBoardId).toBe('b1')
    expect(parentLabel('☑ Beta')).toBe('Ship v1 · 40%')
    expect(parentLabel('📄 Colours')).toBe('📄 Brand guide')
  })

  it('files items from unknown areas under the first area instead of dropping them', () => {
    expect(labels).toContain('💡 Podcast')
    expect(forest.depth.get(byLabel('💡 Podcast').id)).toBe(3)
  })

  it('draws cross-links for dependencies, linked items and wikilinks that resolve', () => {
    const links = built.edges.filter(isCrossLink).map(edge => {
      const name = (id: string) => built.nodes.find(node => node.id === id)!.data.label
      return `${name(edge.source)} > ${name(edge.target)}`
    })
    expect(links.sort()).toEqual(['Write copy > Proofread', '💡 Podcast > Water plants', '📝 Copy ideas > Write copy', '📝 Copy ideas > 📄 Brand guide'].sort())
  })
})

describe('loading a workspace snapshot', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('reads only the named workspace', async () => {
    await db.workspaces.add({ id: 'ws', name: 'Mine', lastModified: 1 })
    await db.areas.add({ id: 'a', workspaceId: 'ws', name: 'Personal', color: '#8b5cf6', icon: '✨', sort: 0 })
    await db.lists.bulkAdd([{ id: 'l', workspaceId: 'ws', title: 'General', sort: 0 }, { id: 'x', workspaceId: 'other', title: 'Theirs', sort: 0 }])
    await db.tasks.bulkAdd([{ id: 't', listId: 'l', title: 'Mine', sort: 0, areaId: 'a' }, { id: 'u', listId: 'x', title: 'Not mine', sort: 0 }])
    const snapshot = await loadWorkspaceSnapshot('ws', 'board')
    expect(snapshot.name).toBe('Mine')
    expect(snapshot.tasks.map(task => task.id)).toEqual(['t'])
    const built = buildWorkspaceMap(snapshot, 'w')
    // One area in use: its groups hang straight off the centre.
    expect(built.nodes.map(node => node.data.label)).toEqual(['🧠 Mine', '✓ Tasks · 1', 'Mine'])
    expect(built.nodes[0].data.layout).toBe('mindmap')
  })

  it('switches to the cluster layout once the workspace is large', async () => {
    await db.workspaces.add({ id: 'ws', name: 'Mine', lastModified: 1 })
    await db.areas.bulkAdd([
      { id: 'a', workspaceId: 'ws', name: 'Personal', color: '#8b5cf6', icon: '✨', sort: 0 },
      { id: 'b', workspaceId: 'ws', name: 'Work', color: '#2563eb', icon: '💼', sort: 1 },
    ])
    await db.lists.add({ id: 'l', workspaceId: 'ws', title: 'General', sort: 0 })
    await db.tasks.bulkAdd(Array.from({ length: 1200 }, (_, index) => ({ id: `t${index}`, listId: 'l', title: `Task number ${index}`, sort: index, areaId: index % 2 ? 'a' : 'b' })))
    const started = performance.now()
    const built = buildWorkspaceMap(await loadWorkspaceSnapshot('ws'), 'w')
    expect(performance.now() - started).toBeLessThan(2000)
    expect(built.nodes).toHaveLength(1200 + 5)
    expect(built.nodes[0].data.layout).toBe('cluster')
    // Hub labels grow with what they hold, so the areas are readable when zoomed out.
    expect(built.nodes[0].data.fontSize!).toBeGreaterThan(100)
    expect(built.nodes.find(node => node.data.label === '💼 Work')!.data.fontSize!).toBeGreaterThan(40)
  })
})
