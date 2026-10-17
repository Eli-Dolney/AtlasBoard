import { describe, it, expect } from 'vitest'
import * as Y from 'yjs'
import {
  LOCAL_EDIT,
  editText,
  seedGraph,
  readGraph,
  removeNodes,
  prepareCopy,
  stateStamp,
} from './boardModel'
function pair() {
  const a = new Y.Doc({ gc: false })
  seedGraph(a, {
    nodes: [{ id: 'n', position: { x: 0, y: 0 }, data: { label: 'Hello' } }],
    edges: [],
  })
  const b = new Y.Doc({ gc: false })
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  return { a, b }
}
function merge(a: Y.Doc, b: Y.Doc) {
  const u = Y.encodeStateAsUpdate(a),
    v = Y.encodeStateAsUpdate(b)
  Y.applyUpdate(a, v)
  Y.applyUpdate(b, u)
}
function label(doc: Y.Doc) {
  return (doc.getMap('nodes').get('n') as Y.Map<unknown>).get('data') as Y.Map<Y.Text>
}
describe('shared board model', () => {
  it('merges simultaneous text insertions and independent movement', () => {
    const { a, b } = pair()
    editText(label(a).get('label')!, 'Hello Alice')
    editText(label(b).get('label')!, 'Hello Bob')
    a.transact(
      () =>
        ((a.getMap('nodes').get('n') as Y.Map<unknown>).get('position') as Y.Map<number>).set(
          'x',
          80
        ),
      LOCAL_EDIT
    )
    merge(a, b)
    expect(readGraph(a)).toEqual(readGraph(b))
    expect(readGraph(a).nodes[0].data.label).toContain('Alice')
    expect(readGraph(a).nodes[0].data.label).toContain('Bob')
    expect(readGraph(a).nodes[0].position.x).toBe(80)
  })
  it('undo only affects local edits', () => {
    const { a, b } = pair()
    const undo = new Y.UndoManager(a.getMap('nodes'), { trackedOrigins: new Set([LOCAL_EDIT]) })
    editText(label(a).get('label')!, 'Hello Alice')
    editText(label(b).get('label')!, 'Hello Bob')
    merge(a, b)
    undo.undo()
    merge(a, b)
    expect(readGraph(a).nodes[0].data.label).toContain('Bob')
    expect(readGraph(a).nodes[0].data.label).not.toContain('Alice')
  })
  it('does not resurrect a deleted node after an offline edit or local undo', () => {
    const { a, b } = pair()
    const undo = new Y.UndoManager(b.getMap('nodes'), { trackedOrigins: new Set([LOCAL_EDIT]) })
    removeNodes(a, ['n'])
    editText(label(b).get('label')!, 'Offline edit')
    merge(a, b)
    undo.undo()
    merge(a, b)
    expect(readGraph(a).nodes).toEqual([])
    expect(readGraph(b).nodes).toEqual([])
  })
  it('save receipts change for deletions too', () => {
    const { a } = pair()
    const previous = stateStamp(a)
    removeNodes(a, ['n'])
    expect(stateStamp(a)).not.toBe(previous)
  })
  it('copy strips private links without changing the original', () => {
    const source = {
      nodes: [
        {
          id: 'n',
          position: { x: 0, y: 0 },
          data: {
            label: 'Hello',
            linkedTaskId: 'private',
            items: [{ text: 'See [[Private note]]', noteId: 'secret' }],
          },
        },
      ],
      edges: [],
    }
    const copy = prepareCopy(source)
    expect(copy.removed).toBe(3)
    expect(JSON.stringify(copy.graph)).not.toContain('secret')
    expect(source.nodes[0].data.linkedTaskId).toBe('private')
  })
})
