export function publicSettings(value?: string) {
  if (!value) return { publicOrigin: undefined, secureCookies: false }
  const url = new URL(value)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw new Error(
      'PUBLIC_ORIGIN must be just the website address, without a path, password, or query.'
    )
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    throw new Error('Public sharing requires an HTTPS address. HTTP is allowed only on localhost.')
  return { publicOrigin: url.origin, secureCookies: url.protocol === 'https:' }
}
