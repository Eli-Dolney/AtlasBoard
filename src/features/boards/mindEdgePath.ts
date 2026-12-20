// Geometry for branch edges: curves that attach to whichever sides of two
// node boxes face each other.

export type Box = { x: number; y: number; w: number; h: number }

const round = (value: number) => Math.round(value * 10) / 10

// Where the line from this box's centre towards (tx, ty) leaves the box.
function borderPoint(box: Box, tx: number, ty: number) {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const dx = tx - cx
  const dy = ty - cy
  if (!dx && !dy) return { x: cx, y: cy }
  const scale = Math.min(dx ? box.w / 2 / Math.abs(dx) : Infinity, dy ? box.h / 2 / Math.abs(dy) : Infinity)
  return { x: cx + dx * scale, y: cy + dy * scale }
}

// `flow` is the direction the map's layout grows in: 'h' for mind maps and
// trees (attach at the sides), 'v' for org charts (attach top and bottom).
// Without it the edge uses whichever pair of sides is further apart.
export function mindEdgePath(source: Box, target: Box, options: { straight?: boolean; flow?: 'h' | 'v' } = {}): { path: string; labelX: number; labelY: number } {
  const { straight = false, flow } = options
  const sx = source.x + source.w / 2
  const sy = source.y + source.h / 2
  const tx = target.x + target.w / 2
  const ty = target.y + target.h / 2
  if (straight) {
    const a = borderPoint(source, tx, ty)
    const b = borderPoint(target, sx, sy)
    // A gentle bow keeps parallel links from hiding behind each other.
    const mx = (a.x + b.x) / 2 - (b.y - a.y) * 0.08
    const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.08
    return { path: `M${round(a.x)},${round(a.y)} Q${round(mx)},${round(my)} ${round(b.x)},${round(b.y)}`, labelX: mx, labelY: my }
  }
  const gapX = Math.max(source.x - (target.x + target.w), target.x - (source.x + source.w))
  const gapY = Math.max(source.y - (target.y + target.h), target.y - (source.y + source.h))
  const sideways = flow === 'h' ? gapX >= 8 || gapY < 0 : flow === 'v' ? gapY < 8 && gapX >= 0 : gapX >= gapY
  if (gapX >= 0 && sideways) {
    // Side by side: leave and arrive horizontally.
    const dir = tx > sx ? 1 : -1
    const x1 = sx + (dir * source.w) / 2
    const x2 = tx - (dir * target.w) / 2
    const bend = Math.max(24, Math.abs(x2 - x1) / 2)
    return {
      path: `M${round(x1)},${round(sy)} C${round(x1 + dir * bend)},${round(sy)} ${round(x2 - dir * bend)},${round(ty)} ${round(x2)},${round(ty)}`,
      labelX: (x1 + x2) / 2,
      labelY: (sy + ty) / 2,
    }
  }
  if (gapY >= 0) {
    // Stacked: leave and arrive vertically.
    const dir = ty > sy ? 1 : -1
    const y1 = sy + (dir * source.h) / 2
    const y2 = ty - (dir * target.h) / 2
    const bend = Math.max(20, Math.abs(y2 - y1) / 2)
    return {
      path: `M${round(sx)},${round(y1)} C${round(sx)},${round(y1 + dir * bend)} ${round(tx)},${round(y2 - dir * bend)} ${round(tx)},${round(y2)}`,
      labelX: (sx + tx) / 2,
      labelY: (y1 + y2) / 2,
    }
  }
  const a = borderPoint(source, tx, ty)
  const b = borderPoint(target, sx, sy)
  return { path: `M${round(a.x)},${round(a.y)} L${round(b.x)},${round(b.y)}`, labelX: (a.x + b.x) / 2, labelY: (a.y + b.y) / 2 }
}
