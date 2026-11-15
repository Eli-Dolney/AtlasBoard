import { useState, useEffect, useRef } from 'react'
import { searchService, type SearchResult } from '../lib/search'
import { useAreaSelection } from '../lib/areaSelection'

interface SearchDialogProps {
  workspaceId?: string
  isOpen: boolean
  onClose: () => void
  onSelectResult: (result: SearchResult) => void
}

export function SearchDialog({ workspaceId = 'default-ws', isOpen, onClose, onSelectResult }: SearchDialogProps) {
  const selectedAreas=useAreaSelection()
  const [typeFilter,setTypeFilter]=useState<SearchResult['type']|''>('')
  const [statusFilter,setStatusFilter]=useState('')
  const [dateFilter,setDateFilter]=useState<'any'|'upcoming'|'past'>('any')
  const [tagFilter,setTagFilter]=useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus()
      setQuery('')
      setResults([])
      setSelectedIndex(0)
      void searchService.reindex()
    }
  }, [isOpen])

  useEffect(() => {
    const performSearch = async () => {
      if (!query.trim()) {
        setResults([])
        return
      }

      setIsLoading(true)
      try {
        const now=Date.now()
        const searchResults = await searchService.search(query,{workspaceId,areaIds:selectedAreas,types:typeFilter?[typeFilter]:undefined,statuses:statusFilter?[statusFilter]:undefined,dateFrom:dateFilter==='upcoming'?now:undefined,dateTo:dateFilter==='past'?now:undefined,tags:tagFilter.trim()?[tagFilter.trim()]:undefined})
        setResults(searchResults.slice(0, 20)) // Limit to 20 results
        setSelectedIndex(0)
      } catch (error) {
        console.error('Search error:', error)
        setResults([])
      } finally {
        setIsLoading(false)
      }
    }

    const debounceTimer = setTimeout(performSearch, 150)
    return () => clearTimeout(debounceTimer)
  }, [query,selectedAreas,typeFilter,statusFilter,dateFilter,tagFilter,workspaceId])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return

      switch (e.key) {
        case 'Escape':
          onClose()
          break
        case 'ArrowDown':
          e.preventDefault()
          setSelectedIndex(prev => Math.min(prev + 1, results.length - 1))
          break
        case 'ArrowUp':
          e.preventDefault()
          setSelectedIndex(prev => Math.max(prev - 1, 0))
          break
        case 'Enter':
          e.preventDefault()
          if (results[selectedIndex]) {
            onSelectResult(results[selectedIndex])
            onClose()
          }
          break
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, results, selectedIndex, onClose, onSelectResult])

  if (!isOpen) return null

  const getResultIcon = (type: SearchResult['type']) => {
    switch (type) {
      case 'board':
        return '📋'
      case 'task':
        return '✅'
      case 'list':
        return '📝'
      case 'node':
        return '🧠'
      case 'note': return '🗒️'
      case 'doc': return '📄'
      case 'event': return '📅'
      case 'habit': return '🔥'
      case 'project': return '◫'
      case 'idea': return '◇'
      case 'journal': return '☾'
      case 'goal': return '🎯'
      default:
        return '📄'
    }
  }

  const getResultTypeLabel = (type: SearchResult['type']) => {
    switch (type) {
      case 'board':
        return 'Board'
      case 'task':
        return 'Task'
      case 'list':
        return 'List'
      case 'node':
        return 'Node'
      case 'note': return 'Note'
      case 'doc': return 'Document'
      case 'event': return 'Event'
      case 'habit': return 'Habit'
      case 'project': return 'Project'
      case 'idea': return 'Idea'
      case 'journal': return 'Journal'
      case 'goal': return 'Goal'
      default:
        return 'Item'
    }
  }

  return (
    <div className="modal-overlay modal-palette" onClick={onClose}>
      <div className="modal palette" role="dialog" aria-modal="true" aria-label="Search" onClick={e => e.stopPropagation()}>
        <div className="palette-head">
          <div className="palette-search">
            <span aria-hidden="true">🔍</span>
            <input
              ref={inputRef}
              type="text"
              aria-label="Search everything"
              placeholder="Search tasks, events, maps, notes, goals, and more..."
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            <button onClick={onClose} className="modal-close" aria-label="Close search">
              ✕
            </button>
          </div>
          <div className="search-filters"><select className="select" aria-label="Content type" value={typeFilter} onChange={e=>setTypeFilter(e.target.value as SearchResult['type']|'')}><option value="">All content</option><option value="project">Projects</option><option value="idea">Ideas</option><option value="journal">Journals</option><option value="task">Tasks</option><option value="event">Events</option><option value="habit">Habits</option><option value="goal">Goals</option><option value="board">Mind maps</option><option value="node">Map nodes</option><option value="note">Notes</option><option value="doc">Documents</option></select><select className="select" aria-label="Status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">Any status</option><option value="active">Active</option><option value="scheduled">Scheduled</option><option value="not-started">Not started</option><option value="in-progress">In progress</option><option value="done">Done</option><option value="completed">Completed</option><option value="archived">Archived</option></select><select className="select" aria-label="Date" value={dateFilter} onChange={e=>setDateFilter(e.target.value as 'any'|'upcoming'|'past')}><option value="any">Any date</option><option value="upcoming">Upcoming</option><option value="past">Past</option></select><input className="input" aria-label="Tag" value={tagFilter} onChange={e=>setTagFilter(e.target.value)} placeholder="Tag" />{selectedAreas.length>0&&<span className="tag">Area filter active</span>}</div>
        </div>

        <div className="palette-results">
          {isLoading ? (
            <div className="palette-empty">Searching…</div>
          ) : results.length === 0 && query.trim() ? (
            <div className="palette-empty">No results found for "{query}"</div>
          ) : results.length === 0 ? (
            <div className="palette-empty">Start typing to search across all your content...</div>
          ) : (
            results.map((result, index) => (
              <button
                key={result.id}
                className={`palette-row ${index === selectedIndex ? 'active' : ''}`}
                onMouseEnter={() => setSelectedIndex(index)}
                onClick={() => {
                  onSelectResult(result)
                  onClose()
                }}
              >
                <span className="palette-row-icon" aria-hidden="true">{getResultIcon(result.type)}</span>
                <span className="palette-row-text">
                  <strong>{result.title}</strong>
                  {result.content && result.content !== result.title && <small>{result.content}</small>}
                </span>
                <span className="tag">{getResultTypeLabel(result.type)}</span>
              </button>
            ))
          )}
        </div>

        <div className="palette-foot">
          <span>{results.length > 0 && <>↑↓ Navigate • Enter to select • Esc to close</>}</span>
          <span>{results.length} results</span>
        </div>
      </div>
    </div>
  )
}
