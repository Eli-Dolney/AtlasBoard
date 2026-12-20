// A small force-directed layout for the Connections graph, written for size:
// positions live in typed arrays and repulsion uses a Barnes–Hut quadtree, so
// one step is O(n log n) and graphs with thousands of nodes settle smoothly.

export type SimLink = { source: number; target: number; distance: number; weight: number }

const MAX_DEPTH = 22
const THETA2 = 0.81 // (0.9)²: how far away a cluster must be to count as one mass

export class ForceSim {
  readonly n: number
  readonly x: Float64Array
  readonly y: Float64Array
  private vx: Float64Array
  private vy: Float64Array
  // NaN where a node is free; a number pins it (while it is being dragged).
  private pinX: Float64Array
  private pinY: Float64Array
  private linkSource: Int32Array
  private linkTarget: Int32Array
  private linkDistance: Float64Array
  private linkStrength: Float64Array
  private linkBias: Float64Array

  alpha = 1
  alphaTarget = 0
  private readonly alphaMin = 0.002
  private readonly alphaDecay = 0.025
  private readonly friction = 0.6
  private readonly repulsion: number
  private readonly gravity = 0.035

  // Quadtree storage, reused every step.
  private child: Int32Array
  private mass: Float64Array
  private sumX: Float64Array
  private sumY: Float64Array
  private leaf: Int32Array
  private cells = 0
  private stackCell = new Int32Array(256)
  private stackSize = new Float64Array(256)

  constructor(x: ArrayLike<number>, y: ArrayLike<number>, links: SimLink[], options: { repulsion?: number } = {}) {
    this.n = x.length
    this.x = Float64Array.from(x)
    this.y = Float64Array.from(y)
    this.vx = new Float64Array(this.n)
    this.vy = new Float64Array(this.n)
    this.pinX = new Float64Array(this.n).fill(NaN)
    this.pinY = new Float64Array(this.n).fill(NaN)
    this.repulsion = options.repulsion ?? 46

    const degree = new Float64Array(this.n)
    for (const link of links) {
      degree[link.source]++
      degree[link.target]++
    }
    this.linkSource = Int32Array.from(links, link => link.source)
    this.linkTarget = Int32Array.from(links, link => link.target)
    this.linkDistance = Float64Array.from(links, link => link.distance)
    // A hub with many links pulls each one gently; a leaf follows its one link closely.
    this.linkStrength = Float64Array.from(links, link => link.weight / Math.min(degree[link.source], degree[link.target]))
    this.linkBias = Float64Array.from(links, link => degree[link.source] / (degree[link.source] + degree[link.target]))

    const capacity = Math.max(64, this.n * 4)
    this.child = new Int32Array(capacity * 4)
    this.mass = new Float64Array(capacity)
    this.sumX = new Float64Array(capacity)
    this.sumY = new Float64Array(capacity)
    this.leaf = new Int32Array(capacity)
  }

  get settled() {
    return this.alpha < this.alphaMin && this.alphaTarget === 0
  }

  reheat(alpha = 0.6) {
    this.alpha = Math.max(this.alpha, alpha)
  }

  pin(i: number, x: number, y: number) {
    this.pinX[i] = x
    this.pinY[i] = y
    this.x[i] = x
    this.y[i] = y
    this.vx[i] = 0
    this.vy[i] = 0
  }

  unpin(i: number) {
    this.pinX[i] = NaN
    this.pinY[i] = NaN
  }

  // Runs steps until the layout settles or the time budget is spent.
  run(budgetMs: number, maxSteps = Infinity) {
    const started = performance.now()
    let steps = 0
    while (!this.settled && steps < maxSteps) {
      this.step()
      steps++
      if (performance.now() - started >= budgetMs) break
    }
    return steps
  }

  step() {
    const { n, x, y, vx, vy } = this
    this.alpha += (this.alphaTarget - this.alpha) * this.alphaDecay
    const alpha = this.alpha

    // Springs along links.
    for (let l = 0; l < this.linkSource.length; l++) {
      const s = this.linkSource[l]
      const t = this.linkTarget[l]
      let dx = x[t] + vx[t] - x[s] - vx[s] || (Math.random() - 0.5) * 1e-3
      let dy = y[t] + vy[t] - y[s] - vy[s] || (Math.random() - 0.5) * 1e-3
      const length = Math.sqrt(dx * dx + dy * dy)
      const pull = ((length - this.linkDistance[l]) / length) * alpha * this.linkStrength[l]
      dx *= pull
      dy *= pull
      const bias = this.linkBias[l]
      vx[t] -= dx * bias
      vy[t] -= dy * bias
      vx[s] += dx * (1 - bias)
      vy[s] += dy * (1 - bias)
    }

    // Everything repels everything else, approximated through the quadtree.
    if (n > 1) {
      this.buildTree()
      for (let i = 0; i < n; i++) this.repel(i, alpha)
    }

    for (let i = 0; i < n; i++) {
      // A light pull to the middle keeps loose pieces from drifting away.
      vx[i] -= x[i] * this.gravity * alpha
      vy[i] -= y[i] * this.gravity * alpha
      if (this.pinX[i] === this.pinX[i]) {
        x[i] = this.pinX[i]
        y[i] = this.pinY[i]
        vx[i] = 0
        vy[i] = 0
        continue
      }
      vx[i] *= this.friction
      vy[i] *= this.friction
      x[i] += vx[i]
      y[i] += vy[i]
    }
  }

  private rootX = 0
  private rootY = 0
  private rootHalf = 1

  private newCell() {
    const cell = this.cells++
    if (cell >= this.mass.length) this.grow()
    this.mass[cell] = 0
    this.sumX[cell] = 0
    this.sumY[cell] = 0
    this.leaf[cell] = -1
    const at = cell * 4
    this.child[at] = this.child[at + 1] = this.child[at + 2] = this.child[at + 3] = 0
    return cell
  }

  private grow() {
    const size = this.mass.length * 2
    const copy = <T extends Float64Array | Int32Array>(from: T, length: number) => {
      const next = new (from.constructor as new (length: number) => T)(length)
      next.set(from)
      return next
    }
    this.child = copy(this.child, size * 4)
    this.mass = copy(this.mass, size)
    this.sumX = copy(this.sumX, size)
    this.sumY = copy(this.sumY, size)
    this.leaf = copy(this.leaf, size)
  }

  private buildTree() {
    const { n, x, y } = this
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (let i = 0; i < n; i++) {
      if (x[i] < minX) minX = x[i]
      if (x[i] > maxX) maxX = x[i]
      if (y[i] < minY) minY = y[i]
      if (y[i] > maxY) maxY = y[i]
    }
    this.rootX = (minX + maxX) / 2
    this.rootY = (minY + maxY) / 2
    this.rootHalf = Math.max(maxX - minX, maxY - minY, 1) / 2 + 1
    this.cells = 0
    this.newCell()
    for (let i = 0; i < n; i++) this.insert(i)
  }

  private insert(i: number) {
    const px = this.x[i]
    const py = this.y[i]
    let cell = 0
    let cx = this.rootX
    let cy = this.rootY
    let half = this.rootHalf
    for (let depth = 0; ; depth++) {
      const empty = this.mass[cell] === 0
      this.mass[cell]++
      this.sumX[cell] += px
      this.sumY[cell] += py
      if (empty) {
        this.leaf[cell] = i
        return
      }
      // Points too close to separate stay together as one heavier point.
      if (depth >= MAX_DEPTH) return
      const resident = this.leaf[cell]
      if (resident >= 0) {
        // The cell held one node: move it down a level before adding the new one.
        this.leaf[cell] = -1
        const quadrant = (this.x[resident] >= cx ? 1 : 0) + (this.y[resident] >= cy ? 2 : 0)
        const down = this.newCell()
        this.child[cell * 4 + quadrant] = down
        this.mass[down] = 1
        this.sumX[down] = this.x[resident]
        this.sumY[down] = this.y[resident]
        this.leaf[down] = resident
      }
      const quadrant = (px >= cx ? 1 : 0) + (py >= cy ? 2 : 0)
      half /= 2
      cx += px >= cx ? half : -half
      cy += py >= cy ? half : -half
      let next = this.child[cell * 4 + quadrant]
      if (!next) {
        next = this.newCell()
        this.child[cell * 4 + quadrant] = next
      }
      cell = next
    }
  }

  private repel(i: number, alpha: number) {
    const px = this.x[i]
    const py = this.y[i]
    const strength = this.repulsion * alpha
    let top = 0
    this.stackCell[0] = 0
    this.stackSize[0] = this.rootHalf * 2
    while (top >= 0) {
      const cell = this.stackCell[top]
      const size = this.stackSize[top--]
      const mass = this.mass[cell]
      if (!mass) continue
      const at = cell * 4
      const isLeaf = !this.child[at] && !this.child[at + 1] && !this.child[at + 2] && !this.child[at + 3]
      if (isLeaf && mass === 1 && this.leaf[cell] === i) continue
      let dx = this.sumX[cell] / mass - px
      let dy = this.sumY[cell] / mass - py
      let d2 = dx * dx + dy * dy
      if (isLeaf || (size * size) / d2 < THETA2) {
        if (d2 < 1e-6) {
          // Sitting on top of each other: nudge apart in a random direction.
          dx = (Math.random() - 0.5) * 1e-2
          dy = (Math.random() - 0.5) * 1e-2
          d2 = dx * dx + dy * dy
        }
        if (d2 < 9) d2 = Math.sqrt(9 * d2)
        const push = (strength * (isLeaf && this.leaf[cell] === i ? mass - 1 : mass)) / d2
        this.vx[i] -= dx * push
        this.vy[i] -= dy * push
        continue
      }
      if (top + 4 >= this.stackCell.length) {
        const cells = new Int32Array(this.stackCell.length * 2)
        cells.set(this.stackCell)
        this.stackCell = cells
        const sizes = new Float64Array(this.stackSize.length * 2)
        sizes.set(this.stackSize)
        this.stackSize = sizes
      }
      for (let q = 0; q < 4; q++) {
        const next = this.child[at + q]
        if (!next) continue
        this.stackCell[++top] = next
        this.stackSize[top] = size / 2
      }
    }
  }
}
