import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { Node, ReactFlowInstance } from '@reactflow/core'
import type { NodeData } from './boardTypes'

type Props = {
  showUI: boolean
  rfInstance: MutableRefObject<ReactFlowInstance | null>
  setShowMinimap: Dispatch<SetStateAction<boolean>>
  setDark: Dispatch<SetStateAction<boolean>>
  setShowUI: Dispatch<SetStateAction<boolean>>
  snapToGrid: boolean
  setSnapToGrid: Dispatch<SetStateAction<boolean>>
  setShowPalette: Dispatch<SetStateAction<boolean>>
  nodes: Node<NodeData>[]
  setNodes: Dispatch<SetStateAction<Node<NodeData>[]>>
}

// Vertical toolbar on the left of the canvas: zoom, view toggles, alignment.
export default function BoardLeftbar({ showUI, rfInstance, setShowMinimap, setDark, setShowUI, snapToGrid, setSnapToGrid, setShowPalette, nodes, setNodes }: Props) {
  return (
      <div className={`leftbar ${showUI ? '' : 'hidden'}`}>
        <button
          className="leftbar-btn"
          title="Zoom In"
          onClick={() => {
            rfInstance.current?.zoomIn()
          }}
        >
          +
        </button>
        <button
          className="leftbar-btn"
          title="Zoom Out"
          onClick={() => {
            rfInstance.current?.zoomOut()
          }}
        >
          −
        </button>
        <button
          className="leftbar-btn"
          title="Fit View"
          onClick={() => rfInstance.current?.fitView()}
        >
          ⤢
        </button>
        <div className="toolbar-sep" />
        <button
          className="leftbar-btn"
          title="Toggle Minimap"
          onClick={() => setShowMinimap(v => !v)}
        >
          MM
        </button>
        <button
          className="leftbar-btn"
          title="Dark Mode"
          onClick={() => {
            setDark(prev => {
            const next = !prev
            const root = document.documentElement
            if (next) root.classList.add('dark')
            else root.classList.remove('dark')
              try {
                localStorage.setItem('theme', next ? 'dark' : 'light')
              } catch { /* localStorage may be unavailable */ }
            return next
          })
          }}
        >
          🌓
        </button>
        <button
          className="leftbar-btn"
          title="Present (hide UI)"
          onClick={() => setShowUI(v => !v)}
        >
          👁️
        </button>
        <button
          className={`leftbar-btn ${snapToGrid ? 'bg-neutral-100 dark:bg-neutral-700' : ''}`}
          title="Snap to grid"
          onClick={() => setSnapToGrid(v => !v)}
        >
          #
        </button>
        <button
          className="leftbar-btn"
          title="Quick Create (Q)"
          onClick={() => setShowPalette(true)}
        >
          ⚡
        </button>
        <div className="toolbar-sep" />
        <button
          className="leftbar-btn"
          title="Align Left"
          onClick={() => {
            const selected = nodes.filter(n => n.selected)
          if (selected.length < 2) return
            const x = Math.min(...selected.map(n => n.position.x))
            setNodes(cur =>
              cur.map(n => (n.selected ? { ...n, position: { ...n.position, x } } : n))
            )
          }}
        >
          ⟸
        </button>
        <button
          className="leftbar-btn"
          title="Align Top"
          onClick={() => {
            const selected = nodes.filter(n => n.selected)
          if (selected.length < 2) return
            const y = Math.min(...selected.map(n => n.position.y))
            setNodes(cur =>
              cur.map(n => (n.selected ? { ...n, position: { ...n.position, y } } : n))
            )
          }}
        >
          ⟰
        </button>
        <button
          className="leftbar-btn"
          title="Distribute Horiz"
          onClick={() => {
            const selected = nodes
              .filter(n => n.selected)
              .sort((a, b) => a.position.x - b.position.x)
          if (selected.length < 3) return
          const minX = selected[0].position.x
          const maxX = selected[selected.length - 1].position.x
          const step = (maxX - minX) / (selected.length - 1)
            setNodes(cur =>
              cur.map(n => {
                const idx = selected.findIndex(s => s.id === n.id)
            if (idx === -1) return n
            return { ...n, position: { ...n.position, x: minX + step * idx } }
              })
            )
          }}
        >
          ⇔
        </button>
      </div>
  )
}
