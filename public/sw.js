const CACHE_NAME = 'atlas-v1.3'
const APP_SHELL = ['./', './manifest.webmanifest', './atlas-home-192.png', './atlas-home-512.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => (key.startsWith('atlas-home-') || key.startsWith('atlas-')) && key !== CACHE_NAME).map(key => caches.delete(key))),
    ),
  )
  self.clients.claim()
})

self.addEventListener('fetch', event => {
  if (new URL(event.request.url).pathname.startsWith('/api/') || new URL(event.request.url).pathname.startsWith('/collaboration')) return
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return

  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy))
        }
        return response
      })
      .catch(async () => {
        const cached = await caches.match(event.request)
        if (cached) return cached
        if (event.request.mode === 'navigate') return caches.match('./')
        return Response.error()
      }),
  )
})
