import { chatSource, type ChatSource } from './capture'
import type { Idea } from './db'

// A saved AI chat is an idea whose link points at ChatGPT or Claude. Its
// summary lives in the idea's notes and its takeaway in `takeaway`; the source
// is read from the link, so nothing extra is stored.

export const CHAT_SOURCES: { source: ChatSource; label: string }[] = [
  { source: 'chatgpt', label: 'ChatGPT' },
  { source: 'claude', label: 'Claude' },
]
export type ChatFilter = ChatSource | 'all'

export const isSavedChat = (idea: Pick<Idea, 'url'>) => chatSource(idea.url) !== null

export const filterChats = <T extends Pick<Idea, 'url'>>(ideas: T[], source: ChatFilter) =>
  ideas.filter(idea => {
    const from = chatSource(idea.url)
    return from !== null && (source === 'all' || from === source)
  })

export const chatCounts = (ideas: Pick<Idea, 'url'>[]) =>
  Object.fromEntries(CHAT_SOURCES.map(({ source }) => [source, filterChats(ideas, source).length])) as Record<ChatSource, number>
