/* Fawz — versioned, data-safe service worker */
/* eslint-disable no-restricted-globals */
const CACHE_VERSION = "__CACHE_VERSION__";
const PRECACHE_URLS = __PRECACHE_MANIFEST__;
const RUNTIME_ASSET_PATHS = new Set(__RUNTIME_ASSET_ALLOWLIST__);
const SHELL_CACHE = `fawz-shell-${CACHE_VERSION}`;
const ASSET_CACHE = `fawz-assets-${CACHE_VERSION}`;
const APP_ROUTES = /^\/(home|notifications|more|peers|memories|profile|tournaments(?:\/[0-9a-f-]+(?:\/(?:match\/[0-9a-f-]+(?:\/check-in)?|free-agents))?)?|players\/[0-9a-f-]+|admin(?:\/[a-z-]+)?)\/?$/i;

function isNetworkOnly(url, request) { return request.method !== "GET" || url.origin !== self.location.origin || /\.supabase\.co$/i.test(url.hostname) || /^\/(rest|auth|realtime|functions|storage)\/v1(?:\/|$)/.test(url.pathname); }
function safeResponse(response, origin) { return response && response.ok && response.type === "basic" && !response.redirected && new URL(response.url).origin === origin; }
function sanitizeNotificationTarget(raw) { try { const url = new URL(typeof raw === "string" ? raw : "/home", self.location.origin); if (!/^https?:$/.test(url.protocol) || url.origin !== self.location.origin || url.username || url.password || !APP_ROUTES.test(url.pathname)) return "/home"; const clean = new URL(url.pathname, self.location.origin); const lang = url.searchParams.get("lang"); if (lang === "ar" || lang === "en") clean.searchParams.set("lang", lang); return `${clean.pathname}${clean.search}`; } catch { return "/home"; } }

self.addEventListener("install", (event) => { event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))); });
self.addEventListener("activate", (event) => { event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("fawz-") && key !== SHELL_CACHE && key !== ASSET_CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener("message", (event) => { if (event.data?.type === "SKIP_WAITING") void self.skipWaiting(); });
self.addEventListener("fetch", (event) => {
  const request = event.request; const url = new URL(request.url); if (isNetworkOnly(url, request)) return;
  if (request.mode === "navigate") { event.respondWith(fetch(request).catch(async () => (await caches.match("/index.html")) || (await caches.match("/offline.html")))); return; }
  if (!RUNTIME_ASSET_PATHS.has(url.pathname)) return;
  event.respondWith(caches.open(ASSET_CACHE).then(async (cache) => { const hit = await cache.match(request); if (hit) return hit; const response = await fetch(request); if (safeResponse(response, self.location.origin)) await cache.put(request, response.clone()); return response; }));
});
self.addEventListener("push", (event) => { let payload = {}; try { payload = event.data ? event.data.json() : {}; } catch { payload = { title: event.data ? event.data.text() : "Fawz" }; } const title = payload.title || "Fawz"; const target = sanitizeNotificationTarget(payload.data?.url || payload.url || "/notifications"); event.waitUntil(self.registration.showNotification(title, { body: payload.body || "", icon: payload.icon || "/notification-icon.png", badge: payload.badge || "/notification-badge.png", image: payload.image, tag: payload.tag || "fawz", data: { ...(payload.data || {}), url: target }, dir: payload.dir || "auto", lang: payload.lang || "ar", requireInteraction: !!payload.requireInteraction, vibrate: payload.vibrate || [120,60,120], timestamp: Date.now() })); });
self.addEventListener("notificationclick", (event) => { event.notification.close(); const target = sanitizeNotificationTarget(event.notification.data?.url); event.waitUntil((async () => { const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true }); for (const client of clients) { if (new URL(client.url).origin === self.location.origin) { await client.focus(); if ("navigate" in client) { try { await client.navigate(target); } catch { /* focus is still useful */ } } return; } } await self.clients.openWindow(target); })()); });
