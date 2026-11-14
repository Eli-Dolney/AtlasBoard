import { describeLink, safeUrl } from '../lib/capture'

// A saved web link. As a label it only names the source; with `open` it is
// a real link that opens in a new tab.
export default function LinkBadge({ url, open = false }: { url?: string | null; open?: boolean }) {
  const safe = safeUrl(url)
  if (!safe) return null
  const link = describeLink(safe)
  const content = (
    <>
      <span aria-hidden="true">{link.icon}</span>
      {link.label}
      {open && ' ↗'}
    </>
  )
  return open ? (
    <a className="link-badge" href={safe} target="_blank" rel="noopener noreferrer" title={safe}>
      {content}
    </a>
  ) : (
    <span className="link-badge" title={safe}>
      {content}
    </span>
  )
}
