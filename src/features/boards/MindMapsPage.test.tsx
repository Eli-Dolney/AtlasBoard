import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { db } from '../../lib/db'
import MindMapsPage from './MindMapsPage'

vi.mock('./BoardCanvas',()=>({BoardCanvas:({boardId,templateId}:{boardId:string;templateId?:string})=><div data-testid="mock-canvas" data-template={templateId??''}>{boardId}</div>}))

beforeEach(async()=>{await db.delete();await db.open();localStorage.clear();await db.areas.add({id:'area-personal',workspaceId:'ws',name:'Personal',color:'#8b5cf6',icon:'✨',sort:0});await db.boards.add({id:'default-board',workspaceId:'ws',areaId:'area-personal',title:'My Map',data:'',updatedAt:1})})

afterEach(()=>{cleanup();window.location.hash=''})

describe('MindMapsPage',()=>{
  it('creates, selects, and persists a second map after the live query refreshes',async()=>{
    render(<MindMapsPage workspaceId="ws" selectedAreas={[]} onOpenTools={vi.fn()}/>)
    await waitFor(()=>expect((screen.getByTestId('mindmap-switcher') as HTMLSelectElement).options).toHaveLength(1))
    fireEvent.click(screen.getByTestId('new-mindmap'))
    await waitFor(()=>expect((screen.getByTestId('mindmap-switcher') as HTMLSelectElement).options).toHaveLength(2))
    const selected=(screen.getByTestId('mindmap-switcher') as HTMLSelectElement).value
    expect(selected).toMatch(/^board-/)
    expect(screen.getByTestId('mock-canvas').textContent).toBe(selected)
    // The remembered board is written by an effect after the selection settles.
    await waitFor(()=>expect(localStorage.getItem('atlas-active-board')).toBe(selected))
  })

  it('applies an address template only to the board the address names, even before that board exists',async()=>{
    window.location.hash='#/mind/board-new/template/life-dashboard'
    render(<MindMapsPage workspaceId="ws" selectedAreas={[]} onOpenTools={vi.fn()}/>)
    await waitFor(()=>expect(screen.getByTestId('mock-canvas').textContent).toBe('default-board'))
    // The existing map is on screen, but it must not receive the template.
    expect(screen.getByTestId('mock-canvas').getAttribute('data-template')).toBe('')
    await db.boards.add({id:'board-new',workspaceId:'ws',areaId:'area-personal',title:'New',data:'',updatedAt:2})
    await waitFor(()=>expect(screen.getByTestId('mock-canvas').textContent).toBe('board-new'))
    expect(screen.getByTestId('mock-canvas').getAttribute('data-template')).toBe('life-dashboard')
    window.location.hash=''
  })
})
