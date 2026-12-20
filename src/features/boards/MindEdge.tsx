import { memo, useCallback } from 'react'
import { BaseEdge, EdgeLabelRenderer, useStore, type EdgeProps, type ReactFlowState } from '@reactflow/core'
import { mindEdgePath } from './mindEdgePath'

// A branch edge that ignores the fixed connection handles and attaches to
// whichever sides of the two nodes face each other, so every layout (left,
// right, top-down, radial) gets clean curves. Cross-links (data.kind ===
// 'link') are drawn dashed with an optional label.

function MindEdge({ id, source, target, style, markerEnd, data, selected }: EdgeProps) {
  // A string selector: the edge re-renders only when one of its two nodes moves or resizes.
  const geometry = useStore(
    useCallback(
      (state: ReactFlowState) => {
        const a = state.nodeInternals.get(source)
        const b = state.nodeInternals.get(target)
        if (!a || !b) return ''
        const pa = a.positionAbsolute ?? a.position
        const pb = b.positionAbsolute ?? b.position
        return `${pa.x},${pa.y},${a.width ?? 0},${a.height ?? 0},${pb.x},${pb.y},${b.width ?? 0},${b.height ?? 0}`
      },
      [source, target]
    )
  )
  if (!geometry) return null
  const [ax, ay, aw, ah, bx, by, bw, bh] = geometry.split(',').map(Number)
  const isLink = data?.kind === 'link'
  const { path, labelX, labelY } = mindEdgePath({ x: ax, y: ay, w: aw, h: ah }, { x: bx, y: by, w: bw, h: bh }, { straight: isLink, flow: data?.flow })
  const label = typeof data?.label === 'string' ? data.label : ''
  const linkWidth = typeof style?.strokeWidth === 'number' ? style.strokeWidth : 1.6
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        // Selected edges drop their own colour so the stylesheet's selection colour shows.
        style={
          isLink
            ? { strokeWidth: 1.6, ...style, strokeDasharray: `${linkWidth * 3.75} ${linkWidth * 3.75}`, ...(selected ? { strokeWidth: linkWidth * 1.5 } : null) }
            : { fill: 'none', strokeLinecap: 'round', ...style, ...(selected ? { stroke: undefined, strokeWidth: undefined } : null) }
        }
      />
      {label && (
        <EdgeLabelRenderer>
          <div className="mind-edge-label" style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}>
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export default memo(MindEdge)
