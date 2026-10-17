import { describe, expect, it } from 'vitest'
import { htmlToMarkdown, markdownDocument, safeFilename } from './markdown'

describe('markdown export', () => {
  it('converts editor HTML including task lists and code', () => {
    const html =
      '<h2>Plan</h2><p>Some <strong>bold</strong> and <mark>marked</mark> text.</p>' +
      '<ul data-type="taskList"><li data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>Done thing</p></div></li>' +
      '<li data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Open thing</p></div></li></ul>' +
      '<pre><code class="language-ts">const a = 1</code></pre>'
    const md = htmlToMarkdown(html)
    expect(md).toContain('## Plan')
    expect(md).toContain('**bold**')
    expect(md).toContain('==marked==')
    expect(md).toContain('- [x] Done thing')
    expect(md).toContain('- [ ] Open thing')
    expect(md).toContain('```ts\nconst a = 1\n```')
  })

  it('writes front matter and a title heading', () => {
    const md = markdownDocument({ title: 'Trip: Plan', updated: Date.UTC(2026, 0, 2), tags: ['travel', 'family'] }, '<p>Hi</p>')
    expect(md.startsWith('---\ntitle: "Trip: Plan"\nupdated: 2026-01-02T00:00:00.000Z\ntags: ["travel", "family"]\n---\n\n# Trip: Plan\n\nHi\n')).toBe(true)
  })

  it('keeps file names safe', () => {
    expect(safeFilename('  a/b:c*?  "d" ')).toBe('a b c d')
    expect(safeFilename('///')).toBe('Untitled')
  })
})

describe('markdown export of editor blocks', () => {
  it('converts callouts, toggles, tables, and local images', () => {
    const html =
      '<div data-type="callout" data-emoji="⚠️"><span class="callout-emoji">⚠️</span><div class="callout-content"><p>Careful</p><p>Two lines</p></div></div>' +
      '<div data-type="toggle" data-open="false"><div data-type="toggle-summary">More</div><div data-type="toggle-content"><p>Hidden</p></div></div>' +
      '<table><tbody><tr><th><p>Name</p></th><th><p>Qty</p></th></tr><tr><td><p>Apple | red</p></td><td><p>3</p></td></tr></tbody></table>' +
      '<img src="atlas-attachment:abc" alt="shot"><img src="https://x.test/y.png" alt="remote">'
    const md = htmlToMarkdown(html, { imagePath: id => `../attachments/${id}.png` })
    expect(md).toContain('> ⚠️ Careful\n> \n> Two lines')
    expect(md).toContain('<details>\n<summary>More</summary>\n\nHidden\n</details>')
    expect(md).toContain('| Name | Qty |\n| --- | --- |\n| Apple \\| red | 3 |')
    expect(md).toContain('![shot](../attachments/abc.png)')
    expect(md).toContain('![remote](https://x.test/y.png)')
  })
})
