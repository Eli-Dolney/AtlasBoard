import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../lib/db'
import { useAreaPredicate } from '../../lib/areaSelection'
import { hashFor } from '../../lib/routes'
import { ForceSim } from './forceSim'
import { boardsSignature, buildConnectionsGraph, type ConnectionsGraph } from './graphModel'
import './graph.css'

// Connections: every node of every mind map as one graph, drawn on a canvas
// so thousands of nodes stay smooth. Hover or click a node to light up what it
// touches, search to jump, double-click to open it on its map.

type Theme = { bg: string; text: string; muted: string; edge: string }
type View = { k: number; tx: number; ty: number }

const KIND_LABEL: Record<string, string> = { branch: 'branch', link: 'linked', wiki: 'mentions', map: 'opens map', item: 'same item' }

export default function GraphPage({ workspaceId }: { workspaceId: string }) {
  const isVisible = useAreaPredicate()
  const boards = useLiveQuery(() => db.boards.where('workspaceId').equals(workspaceId).toArray(), [workspaceId])

  // Rebuilt only when a visible map was actually saved, not on every query refresh.
  const built = useRef<{ signature: string; graph: ConnectionsGraph } | null>(null)
  const graph = useMemo(() => {
    if (!boards) return null
    const visible = boards.filter(board => isVisible(board.areaId))
    const signature = boardsSignature(visible)
    if (built.current?.signature !== signature) built.current = { signature, graph: buildConnectionsGraph(visible) }
    return built.current.graph
  }, [boards, isVisible])

  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const controlsRef = useRef<HTMLDivElement | null>(null)
  const detailRef = useRef<HTMLDivElement | null>(null)
  const simRef = useRef<ForceSim | null>(null)
  const view = useRef<View>({ k: 1, tx: 0, ty: 0 })
  const size = useRef({ w: 0, h: 0 })
  const theme = useRef<Theme>({ bg: '#fff', text: '#111', muted: '#777', edge: '#ccc' })
  const raf = useRef(0)
  const dirty = useRef(true)
  const autoFit = useRef(true)
  const hover = useRef(-1)
  const selectedRef = useRef(-1)
  const matchRef = useRef<Set<number> | null>(null)
  const settingsRef = useRef({ byBranch: false, labels: true })

  const [selected, setSelected] = useState(-1)
  const [query, setQuery] = useState('')
  const [byBranch, setByBranch] = useState(false)
  const [labels, setLabels] = useState(true)
  const [settling, setSettling] = useState(false)

  // Per-graph drawing data: node sizes, label priority, and nodes grouped by colour.
  const shape = useMemo(() => {
    if (!graph) return null
    const radius = graph.nodes.map((node, i) => (node.isRoot ? 6 : 2.6) + Math.sqrt(graph.degree[i]) * 1.3)
    const order = graph.nodes.map((_, i) => i).sort((a, b) => radius[b] - radius[a])
    const group = (pick: (i: number) => string) => {
      const groups = new Map<string, number[]>()
      graph.nodes.forEach((_, i) => {
        const color = pick(i)
        if (!groups.has(color)) groups.set(color, [])
        groups.get(color)!.push(i)
      })
      return [...groups]
    }
    const tree: number[] = []
    const cross: number[] = []
    graph.links.forEach((link, i) => (link.kind === 'branch' ? tree : cross).push(i))
    return { radius, order, byMap: group(i => graph.nodes[i].mapColor), byBranch: group(i => (graph.nodes[i].isRoot ? '' : graph.nodes[i].branchColor)), tree, cross }
  }, [graph])

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const sim = simRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !sim || !graph || !shape) return
    const { w, h } = size.current
    const dpr = window.devicePixelRatio || 1
    const { k, tx, ty } = view.current
    const colors = theme.current
    const { x, y } = sim
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    const focus = selectedRef.current >= 0 ? selectedRef.current : hover.current
    const matches = matchRef.current
    // Which nodes stay bright: the focused node and its neighbours, or the search matches.
    let lit: Set<number> | null = null
    if (focus >= 0) lit = new Set([focus, ...graph.neighbors[focus]])
    else if (matches) lit = matches
    const grow = Math.pow(k, 0.6)
    const sx = (i: number) => x[i] * k + tx
    const sy = (i: number) => y[i] * k + ty
    const off = (px: number, py: number, pad: number) => px < -pad || py < -pad || px > w + pad || py > h + pad

    const strokeLinks = (ids: number[], test?: (source: number, target: number) => boolean) => {
      ctx.beginPath()
      for (const id of ids) {
        const link = graph.links[id]
        if (test && !test(link.source, link.target)) continue
        const ax = sx(link.source)
        const ay = sy(link.source)
        const bx = sx(link.target)
        const by = sy(link.target)
        if ((ax < 0 && bx < 0) || (ay < 0 && by < 0) || (ax > w && bx > w) || (ay > h && by > h)) continue
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
      }
      ctx.stroke()
    }
    ctx.lineWidth = 1
    ctx.strokeStyle = colors.edge
    ctx.globalAlpha = lit ? 0.25 : 0.9
    strokeLinks(shape.tree)
    ctx.setLineDash([4, 4])
    ctx.strokeStyle = colors.muted
    ctx.globalAlpha = lit ? 0.2 : 0.75
    strokeLinks(shape.cross)
    ctx.setLineDash([])
    if (focus >= 0) {
      const touches = (source: number, target: number) => source === focus || target === focus
      ctx.globalAlpha = 1
      ctx.strokeStyle = colors.text
      ctx.lineWidth = 1.4
      strokeLinks(shape.tree, touches)
      ctx.setLineDash([4, 4])
      strokeLinks(shape.cross, touches)
      ctx.setLineDash([])
    }

    const fillNodes = (ids: number[]) => {
      ctx.beginPath()
      for (const i of ids) {
        const px = sx(i)
        const py = sy(i)
        const r = Math.max(1.3, shape.radius[i] * grow)
        if (off(px, py, r)) continue
        ctx.moveTo(px + r, py)
        ctx.arc(px, py, r, 0, Math.PI * 2)
      }
      ctx.fill()
    }
    const groups = settingsRef.current.byBranch ? shape.byBranch : shape.byMap
    ctx.globalAlpha = lit ? 0.16 : 1
    for (const [color, ids] of groups) {
      ctx.fillStyle = color || colors.text
      fillNodes(ids)
    }
    if (lit) {
      const bright = lit
      ctx.globalAlpha = 1
      for (const [color, ids] of groups) {
        ctx.fillStyle = color || colors.text
        fillNodes(ids.filter(i => bright.has(i)))
      }
    }
    if (focus >= 0) {
      ctx.strokeStyle = colors.text
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(sx(focus), sy(focus), Math.max(1.3, shape.radius[focus] * grow) + 3, 0, Math.PI * 2)
      ctx.stroke()
    }

    // Labels: the biggest nodes first, more of them the closer you zoom, and
    // never one on top of another.
    if (settingsRef.current.labels || lit) {
      ctx.globalAlpha = 1
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 3
      ctx.strokeStyle = colors.bg
      const budget = lit ? 90 : k >= 1.7 ? 320 : Math.min(320, Math.round(18 + 260 * k * k))
      const placed: number[] = []
      let drawn = 0
      const place = (i: number) => {
        const r = Math.max(1.3, shape.radius[i] * grow)
        const px = sx(i)
        const py = sy(i)
        if (off(px, py, 60)) return
        const strong = i === focus || graph.nodes[i].isRoot
        const label = graph.nodes[i].label
        const half = label.length * (strong ? 3.6 : 3.2) + 4
        const top = py + r + 3
        for (let b = 0; b < placed.length; b += 4) {
          if (px - half < placed[b + 2] && px + half > placed[b] && top < placed[b + 3] && top + 14 > placed[b + 1]) return
        }
        placed.push(px - half, top, px + half, top + 14)
        ctx.font = `${strong ? '600 12px' : '11px'} ui-sans-serif, system-ui, -apple-system, sans-serif`
        ctx.fillStyle = strong || lit ? colors.text : colors.muted
        ctx.strokeText(label, px, top)
        ctx.fillText(label, px, top)
        drawn++
      }
      if (focus >= 0) place(focus)
      for (const i of shape.order) {
        if (drawn >= budget) break
        if (i === focus || (lit && !lit.has(i))) continue
        if (!lit && !settingsRef.current.labels) break
        place(i)
      }
    }
    ctx.globalAlpha = 1
  }, [graph, shape])

  // The part of the canvas the floating panels leave free: beside the
  // controls on wide screens, between the two panels on narrow ones.
  const clearArea = useCallback(() => {
    const { w, h } = size.current
    const narrow = w <= 760
    const controls = controlsRef.current
    const detail = detailRef.current
    const left = !narrow && controls ? controls.offsetWidth + 24 : 0
    const right = !narrow && detail ? detail.offsetWidth + 24 : 0
    const top = narrow && controls ? controls.offsetHeight + 24 : 0
    const bottom = narrow && detail ? detail.offsetHeight + 24 : 0
    const width = Math.max(160, w - left - right)
    const height = Math.max(120, h - top - bottom)
    return { w: width, h: height, cx: left + width / 2, cy: top + height / 2 }
  }, [])

  const fit = useCallback((ids?: number[]) => {
    const sim = simRef.current
    const { w, h } = size.current
    if (!sim || !sim.n || !w || !h) return
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    const each = (i: number) => {
      minX = Math.min(minX, sim.x[i])
      minY = Math.min(minY, sim.y[i])
      maxX = Math.max(maxX, sim.x[i])
      maxY = Math.max(maxY, sim.y[i])
    }
    if (ids) ids.forEach(each)
    else for (let i = 0; i < sim.n; i++) each(i)
    const area = clearArea()
    const k = Math.min(4, Math.max(0.02, Math.min((area.w - 80) / Math.max(maxX - minX, 1), (area.h - 90) / Math.max(maxY - minY, 1))))
    view.current = { k, tx: area.cx - ((minX + maxX) / 2) * k, ty: area.cy - ((minY + maxY) / 2) * k }
    dirty.current = true
  }, [clearArea])

  // The loop and the observers below outlive a render, so they call the
  // current draw through a ref instead of holding on to an old one.
  const drawNow = useRef(draw)
  useEffect(() => {
    drawNow.current = draw
  }, [draw])

  // One animation loop: advances the layout while it is still moving, redraws when something changed.
  const schedule = useCallback(() => {
    if (raf.current) return
    const frame = () => {
      raf.current = 0
      const sim = simRef.current
      if (!sim) return
      if (!sim.settled) {
        sim.run(10)
        if (autoFit.current) fit()
        dirty.current = true
        if (sim.settled) setSettling(false)
      }
      if (dirty.current) {
        dirty.current = false
        drawNow.current()
      }
      if (!sim.settled) raf.current = requestAnimationFrame(frame)
    }
    raf.current = requestAnimationFrame(frame)
  }, [fit])
  const invalidate = useCallback(() => {
    dirty.current = true
    schedule()
  }, [schedule])

  // Canvas size, theme colours, and the simulation for the current graph.
  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const readTheme = () => {
      const style = getComputedStyle(canvas)
      const pick = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
      theme.current = { bg: pick('--bg-secondary', '#f6f6f7'), text: pick('--text-primary', '#18181b'), muted: pick('--text-tertiary', '#6b6b74'), edge: pick('--border-default', '#d4d4d8') }
      invalidate()
    }
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      const w = wrap.clientWidth
      const h = wrap.clientHeight
      const first = !size.current.w
      size.current = { w, h }
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      if (first || autoFit.current) fit()
      // Resizing wipes the canvas: repaint straight away rather than a frame later.
      drawNow.current()
      invalidate()
    }
    readTheme()
    resize()
    const sizes = new ResizeObserver(resize)
    sizes.observe(wrap)
    const themes = new MutationObserver(readTheme)
    themes.observe(document.documentElement, { attributes: true })
    themes.observe(document.body, { attributes: true })
    return () => {
      sizes.disconnect()
      themes.disconnect()
    }
  }, [fit, invalidate])

  useEffect(() => {
    if (!graph) return
    const links = graph.links.map(link => (link.kind === 'branch' ? { source: link.source, target: link.target, distance: 30, weight: 1 } : { source: link.source, target: link.target, distance: 80, weight: 0.35 }))
    const sim = new ForceSim(graph.nodes.map(node => node.x), graph.nodes.map(node => node.y), links)
    simRef.current = sim
    selectedRef.current = -1
    hover.current = -1
    autoFit.current = true
    setSelected(-1)
    // One map holding most of the graph would be a single colour: show its branches instead.
    const largest = Math.max(0, ...graph.boards.map(board => board.count))
    setByBranch(graph.nodes.length > 0 && largest / graph.nodes.length > 0.6)
    // A head start before the first paint, then the rest animates in.
    sim.run(90)
    setSettling(!sim.settled)
    fit()
    invalidate()
    return () => {
      cancelAnimationFrame(raf.current)
      raf.current = 0
      simRef.current = null
    }
  }, [graph, fit, invalidate])

  useEffect(() => {
    settingsRef.current = { byBranch, labels }
    invalidate()
  }, [byBranch, labels, invalidate])

  const matches = useMemo(() => {
    const text = query.trim().toLowerCase()
    if (!graph || text.length < 2) return []
    const found: number[] = []
    graph.nodes.forEach((node, i) => {
      if (node.label.toLowerCase().includes(text)) found.push(i)
    })
    return found.sort((a, b) => graph.degree[b] - graph.degree[a])
  }, [graph, query])
  useEffect(() => {
    matchRef.current = matches.length ? new Set(matches) : null
    invalidate()
  }, [matches, invalidate])

  const select = useCallback(
    (i: number) => {
      selectedRef.current = i
      setSelected(i)
      invalidate()
    },
    [invalidate]
  )

  // Selects a node and glides the view to it.
  const focusNode = useCallback(
    (i: number) => {
      const sim = simRef.current
      if (!sim) return
      autoFit.current = false
      select(i)
      const from = { ...view.current }
      const k = Math.max(from.k, 1.6)
      const area = clearArea()
      const to = { k, tx: area.cx - sim.x[i] * k, ty: area.cy - sim.y[i] * k }
      const started = performance.now()
      const glide = () => {
        const t = Math.min(1, (performance.now() - started) / 320)
        const ease = 1 - Math.pow(1 - t, 3)
        view.current = { k: from.k + (to.k - from.k) * ease, tx: from.tx + (to.tx - from.tx) * ease, ty: from.ty + (to.ty - from.ty) * ease }
        invalidate()
        if (t < 1) requestAnimationFrame(glide)
      }
      glide()
    },
    [clearArea, invalidate, select]
  )

  // The detail panel opens over the canvas: if it would cover the node that
  // was just picked, slide the view so the node stays in sight.
  useEffect(() => {
    const sim = simRef.current
    const panel = detailRef.current
    const wrap = wrapRef.current
    if (selected < 0 || !sim || !panel || !wrap) return
    const { k, tx, ty } = view.current
    const px = sim.x[selected] * k + tx
    const py = sim.y[selected] * k + ty
    const box = panel.getBoundingClientRect()
    const origin = wrap.getBoundingClientRect()
    const hidden = px > box.left - origin.left - 20 && px < box.right - origin.left + 20 && py > box.top - origin.top - 20 && py < box.bottom - origin.top + 20
    if (!hidden) return
    const area = clearArea()
    autoFit.current = false
    view.current = { k, tx: tx + area.cx - px, ty: ty + area.cy - py }
    invalidate()
  }, [clearArea, invalidate, selected])

  const openOnMap = useCallback(
    (i: number) => {
      const node = graph?.nodes[i]
      if (node) window.location.hash = hashFor('mind', node.boardId, 'node', node.nodeId)
    },
    [graph]
  )

  // Pointer, wheel and pinch handling.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !graph || !shape) return
    const pointers = new Map<number, { x: number; y: number }>()
    let drag: { node: number; startX: number; startY: number; lastX: number; lastY: number; moved: boolean } | null = null
    let pinch: { distance: number; k: number } | null = null
    const local = (event: { clientX: number; clientY: number }) => {
      const rect = canvas.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    const pick = (px: number, py: number) => {
      const sim = simRef.current
      if (!sim) return -1
      const { k, tx, ty } = view.current
      const grow = Math.pow(k, 0.6)
      let best = -1
      let bestDistance = Infinity
      for (let i = 0; i < sim.n; i++) {
        const dx = sim.x[i] * k + tx - px
        const dy = sim.y[i] * k + ty - py
        const reach = Math.max(7, shape.radius[i] * grow + 3)
        const distance = dx * dx + dy * dy
        if (distance <= reach * reach && distance < bestDistance) {
          best = i
          bestDistance = distance
        }
      }
      return best
    }
    const zoomAt = (px: number, py: number, factor: number) => {
      const current = view.current
      const k = Math.min(6, Math.max(0.02, current.k * factor))
      const scale = k / current.k
      view.current = { k, tx: px - (px - current.tx) * scale, ty: py - (py - current.ty) * scale }
      autoFit.current = false
      invalidate()
    }
    // The node chosen by the last click. A second press soon after opens it,
    // wherever the pointer is by then: selecting can slide the view under it.
    let lastClick = { node: -1, time: 0 }
    const down = (event: PointerEvent) => {
      const point = local(event)
      if (lastClick.node >= 0 && performance.now() - lastClick.time < 400) {
        openOnMap(lastClick.node)
        return
      }
      pointers.set(event.pointerId, point)
      canvas.setPointerCapture(event.pointerId)
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: view.current.k }
        drag = null
        return
      }
      drag = { node: pick(point.x, point.y), startX: point.x, startY: point.y, lastX: point.x, lastY: point.y, moved: false }
    }
    const move = (event: PointerEvent) => {
      const point = local(event)
      const sim = simRef.current
      if (pointers.has(event.pointerId)) pointers.set(event.pointerId, point)
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1
        zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.k * distance) / pinch.distance / view.current.k)
        return
      }
      if (drag && sim) {
        if (Math.hypot(point.x - drag.startX, point.y - drag.startY) > 4) drag.moved = true
        if (!drag.moved) return
        autoFit.current = false
        if (drag.node >= 0) {
          // Dragging a node: it follows the pointer and the graph around it relaxes.
          sim.pin(drag.node, (point.x - view.current.tx) / view.current.k, (point.y - view.current.ty) / view.current.k)
          sim.alphaTarget = 0.22
          sim.reheat(0.22)
        } else {
          view.current = { ...view.current, tx: view.current.tx + point.x - drag.lastX, ty: view.current.ty + point.y - drag.lastY }
        }
        drag.lastX = point.x
        drag.lastY = point.y
        invalidate()
        return
      }
      const over = pick(point.x, point.y)
      canvas.style.cursor = over >= 0 ? 'pointer' : 'grab'
      if (over !== hover.current) {
        hover.current = over
        invalidate()
      }
    }
    const up = (event: PointerEvent) => {
      pointers.delete(event.pointerId)
      if (pointers.size < 2) pinch = null
      const sim = simRef.current
      if (drag && sim) {
        if (drag.node >= 0) {
          sim.unpin(drag.node)
          sim.alphaTarget = 0
        }
        if (!drag.moved) {
          select(drag.node)
          lastClick = { node: drag.node, time: performance.now() }
        }
        invalidate()
      }
      drag = null
    }
    const leave = () => {
      if (hover.current !== -1) {
        hover.current = -1
        invalidate()
      }
    }
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const point = local(event)
      zoomAt(point.x, point.y, Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016)))
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('pointerleave', leave)
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('wheel', wheel)
    }
  }, [graph, invalidate, openOnMap, select, shape])

  const cursor = useRef(0)
  const dot = (i: number) => (byBranch ? (graph!.nodes[i].isRoot ? 'var(--text-primary)' : graph!.nodes[i].branchColor) : graph!.nodes[i].mapColor)
  const crossLinks = shape?.cross.length ?? 0
  const node = graph && selected >= 0 ? graph.nodes[selected] : null
  const related = useMemo(() => {
    if (!graph || selected < 0) return []
    return graph.links
      .filter(link => link.source === selected || link.target === selected)
      .map(link => ({ index: link.source === selected ? link.target : link.source, kind: link.kind }))
      .sort((a, b) => Number(a.kind === 'branch') - Number(b.kind === 'branch') || graph.degree[b.index] - graph.degree[a.index])
  }, [graph, selected])

  return (
    <div className="graph-page" ref={wrapRef}>
      <canvas ref={canvasRef} className="graph-canvas" role="img" aria-label="Graph of every mind map node and the links between them" />

      <div className="graph-panel graph-controls" ref={controlsRef}>
        <div className="graph-title">Connections</div>
        <div className="graph-stats" data-testid="graph-stats">
          {graph ? `${graph.nodes.length.toLocaleString()} nodes · ${graph.links.length.toLocaleString()} links · ${crossLinks.toLocaleString()} cross-links` : 'Loading…'}
          {settling && ' · arranging…'}
        </div>
        <input
          className="graph-search"
          type="search"
          placeholder="Find a node…"
          aria-label="Find a node"
          value={query}
          onChange={event => {
            setQuery(event.target.value)
            cursor.current = 0
          }}
          onKeyDown={event => {
            if (event.key !== 'Enter' || !matches.length) return
            focusNode(matches[cursor.current % matches.length])
            cursor.current++
          }}
        />
        {query.trim().length >= 2 && (
          <div className="graph-results">
            {matches.length === 0 && <span className="graph-empty-note">No nodes match</span>}
            {matches.slice(0, 8).map(i => (
              <button key={i} onClick={() => focusNode(i)}>
                <i style={{ background: dot(i) }} />
                <span>{graph!.nodes[i].label}</span>
              </button>
            ))}
            {matches.length > 8 && <span className="graph-empty-note">+{matches.length - 8} more. Enter steps through them</span>}
          </div>
        )}
        <div className="graph-buttons">
          <button
            onClick={() => {
              autoFit.current = true
              fit()
              invalidate()
            }}
          >
            Fit
          </button>
          <button aria-pressed={labels} className={labels ? 'is-on' : ''} onClick={() => setLabels(value => !value)}>
            Labels
          </button>
          <button title="Switch between one colour per map and one colour per main branch" onClick={() => setByBranch(value => !value)}>
            Colour: {byBranch ? 'branches' : 'maps'}
          </button>
        </div>
        {graph && graph.boards.length > 0 && (
          <div className="graph-legend">
            {graph.boards.map(board => (
              <button
                key={board.id}
                title="Zoom to this map"
                onClick={() => {
                  autoFit.current = false
                  fit(graph.nodes.flatMap((item, i) => (item.boardId === board.id ? [i] : [])))
                  invalidate()
                }}
              >
                <i style={{ background: byBranch ? 'var(--text-tertiary)' : board.color }} />
                <span>{board.title}</span>
                <small>{board.count.toLocaleString()}</small>
              </button>
            ))}
          </div>
        )}
        <div className="graph-hint">Drag to move, scroll to zoom, double-click a node to open it on its map.</div>
      </div>

      {node && graph && (
        <div className="graph-panel graph-detail" data-testid="graph-detail" ref={detailRef}>
          <button className="graph-close" aria-label="Close" onClick={() => select(-1)}>
            ✕
          </button>
          <div className="graph-detail-title">{node.label}</div>
          <div className="graph-stats">
            {graph.boards[node.boardIndex]?.title} · {related.length} connection{related.length === 1 ? '' : 's'}
          </div>
          <button className="graph-open" onClick={() => openOnMap(selected)}>
            Open on map ↗
          </button>
          <div className="graph-related">
            {related.slice(0, 40).map(item => (
              <button key={`${item.index}-${item.kind}`} onClick={() => focusNode(item.index)}>
                <i style={{ background: dot(item.index) }} />
                <span>{graph.nodes[item.index].label}</span>
                <small>{KIND_LABEL[item.kind]}</small>
              </button>
            ))}
            {related.length > 40 && <span className="graph-empty-note">+{related.length - 40} more</span>}
          </div>
        </div>
      )}

      {graph && graph.nodes.length === 0 && (
        <div className="graph-empty">
          <b>Nothing to connect yet</b>
          <span>Mind maps you create show up here as one graph, with links wherever their ideas meet.</span>
        </div>
      )}
    </div>
  )
}
