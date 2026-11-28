import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { areaHubData } from './areas'
import { chatSource, saveCapture } from './capture'
import { chatCounts, filterChats, isSavedChat } from './chats'
import { searchService } from './search'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.workspaces.add({ id: 'default-ws', name: 'Test', lastModified: 1 })
  await db.areas.bulkAdd([
    { id: 'area-ai-projects', workspaceId: 'default-ws', name: 'AI Projects', color: '#0f0', icon: '🤖', sort: 0 },
    { id: 'area-work', workspaceId: 'default-ws', name: 'Work', color: '#00f', icon: '•', sort: 1 },
  ])
})

describe('saved AI chats', () => {
  it('reads the source from the link', () => {
    expect(chatSource('https://chatgpt.com/c/1')).toBe('chatgpt')
    expect(chatSource('https://chat.openai.com/c/1')).toBe('chatgpt')
    expect(chatSource('https://claude.ai/chat/1')).toBe('claude')
    expect(chatSource('https://youtu.be/1')).toBeNull()
    expect(chatSource('https://notclaude.ai/chat/1')).toBeNull()
    expect(chatSource(undefined)).toBeNull()
    expect(isSavedChat({ url: 'https://claude.ai/chat/1' })).toBe(true)
    expect(isSavedChat({})).toBe(false)
  })

  it('filters and counts by source', () => {
    const ideas = [{ url: 'https://chatgpt.com/c/1' }, { url: 'https://claude.ai/chat/2' }, { url: 'https://claude.ai/chat/3' }, { url: 'https://example.com' }, {}]
    expect(filterChats(ideas, 'all')).toHaveLength(3)
    expect(filterChats(ideas, 'chatgpt')).toEqual([ideas[0]])
    expect(filterChats(ideas, 'claude')).toEqual([ideas[1], ideas[2]])
    expect(chatCounts(ideas)).toEqual({ chatgpt: 1, claude: 2 })
  })

  it('saves a chat with its summary and takeaway in AI Projects by default', async () => {
    const result = await saveCapture('default-ws', { type: 'chat', title: '', url: 'https://claude.ai/chat/abc', summary: ' Planned the channel relaunch ', takeaway: ' Draft three titles ' })
    expect(result).toMatchObject({ type: 'idea', title: 'Claude chat', where: 'Saved chats' })
    expect(await db.ideas.get(result.id)).toMatchObject({ title: 'Claude chat', url: 'https://claude.ai/chat/abc', content: 'Planned the channel relaunch', takeaway: 'Draft three titles', areaId: 'area-ai-projects' })
    const named = await saveCapture('default-ws', { type: 'chat', title: 'Pricing ideas', url: 'https://chatgpt.com/c/9', areaId: 'area-work' })
    expect(await db.ideas.get(named.id)).toMatchObject({ title: 'Pricing ideas', areaId: 'area-work', content: '' })
    expect((await db.ideas.get(named.id))?.takeaway).toBeUndefined()
    await searchService.reindex()
    expect((await searchService.search('titles', { types: ['idea'] })).map(r => r.itemId)).toContain(result.id)
  })

  it('refuses a chat without a ChatGPT or Claude link', async () => {
    await expect(saveCapture('default-ws', { type: 'chat', title: 'No link' })).rejects.toThrow('ChatGPT or Claude')
    await expect(saveCapture('default-ws', { type: 'chat', title: 'Video', url: 'https://youtu.be/1' })).rejects.toThrow('ChatGPT or Claude')
    expect(await db.ideas.count()).toBe(0)
  })

  it('lists chats on their hub apart from other ideas, including chat links saved as plain ideas', async () => {
    await saveCapture('default-ws', { type: 'chat', title: 'From Claude', url: 'https://claude.ai/chat/1' })
    await saveCapture('default-ws', { type: 'idea', title: 'Pasted earlier', url: 'https://chatgpt.com/c/2', areaId: 'area-ai-projects' })
    await saveCapture('default-ws', { type: 'idea', title: 'Build a bot', areaId: 'area-ai-projects' })
    await saveCapture('default-ws', { type: 'chat', title: 'Work chat', url: 'https://chatgpt.com/c/3', areaId: 'area-work' })
    const hub = await areaHubData('default-ws', 'area-ai-projects')
    expect(hub.chats.map(c => c.title).sort()).toEqual(['From Claude', 'Pasted earlier'])
    expect(hub.ideas.map(i => i.title)).toEqual(['Build a bot'])
    expect(filterChats(hub.chats, 'claude').map(c => c.title)).toEqual(['From Claude'])
  })
})
