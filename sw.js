/* Hypermotion Tracker service worker — app shell + cached static assets.
 * League chunks and major-league crests are cached at runtime by the
 * cache-first handler; the Hypermotion crests are precached with the shell. */
const CACHE = 'ht-v10'
const ROOT = new URL('./', self.location.href)
const INDEX_URL = new URL('index.html', ROOT).href
const TEAM_KEYS = [
  'ALB', 'ALM', 'AND', 'BUR', 'CAD', 'CAS', 'CEF', 'CEU', 'COR', 'EIB', 'ELD',
  'GIR', 'GRA', 'LEG', 'LPA', 'MLL', 'OVI', 'RSB', 'SAB', 'SPO', 'TEN', 'VLL',
]
const CORE_URLS = [
  './',
  './index.html',
  './favicon.svg',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './leagues/hypermotion.png',
  './leagues/premier.png',
  './leagues/championship.png',
  './leagues/laliga.png',
  './leagues/seriea.png',
  './leagues/bundesliga.png',
  './leagues/ligue1.png',
  ...TEAM_KEYS.map((key) => `./teams/${key}.png`),
].map((path) => new URL(path, self.location.href).href)

async function precache() {
  const cache = await caches.open(CACHE)
  const response = await fetch(INDEX_URL, { cache: 'reload' })
  if (!response.ok) throw new Error(`Failed to fetch app shell: ${response.status}`)
  const html = await response.clone().text()
  await cache.put(INDEX_URL, response)

  // Cache the hashed JS/CSS referenced by the shell so the first install works offline too.
  const builtAssets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+\.(?:js|css))"/g)].map((match) =>
    new URL(match[1], self.location.href).href,
  )
  await Promise.all(
    [...new Set([...CORE_URLS, ...builtAssets])].map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' })
        if (res.ok) await cache.put(url, res)
      } catch {
        // A single optional asset failure should not block service worker installation.
      }
    }),
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((key) => key.startsWith('ht-') && key !== CACHE).map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response.ok) {
      await cache.put(INDEX_URL, response.clone())
      return response
    }
    return (await cache.match(INDEX_URL)) || response
  } catch {
    return (await cache.match(INDEX_URL)) || Response.error()
  }
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response.ok) await cache.put(request, response.clone())
    return response
  } catch {
    return (await cache.match(request)) || Response.error()
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  try {
    const response = await fetch(request)
    if (response.ok) await cache.put(request, response.clone())
    return response
  } catch {
    return Response.error()
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request))
    return
  }
  if (url.pathname.endsWith('/manifest.webmanifest')) {
    event.respondWith(networkFirst(request))
    return
  }
  event.respondWith(cacheFirst(request))
})
