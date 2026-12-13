// Service worker - Portal de Documentos por Ruta (Combuses)
// Mismo patron que la Planilla de Enturnamiento:
//   - Assets propios (HTML/JS/CSS/icons): Network-First con timeout, fallback a cache.
//   - Supabase (API, storage, funciones) y CDNs externos: pasan directo a la red, NUNCA se cachean.
//   - Auto-update: skipWaiting + clients.claim para que la nueva version reemplace a la anterior al instante.

const VERSION = "v1.16.2";
const CACHE_NAME = `portal-docs-rutas-${VERSION}`;
const NETWORK_TIMEOUT_MS = 4000;

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./js/app.js",
  "./css/styles.css",
  "./icons/icon-192.svg",
  "./icons/icon-512.svg",
  "./icons/icon-maskable.svg",
  "./preoperacional.html",
  "./manifest-preoperacional.webmanifest",
  "./js/preoperacional-publico.js",
  "./js/pwa.js",
  "./js/conectividad.js",
  "./js/avisos.js",
  "./icons/icon-192.png",
  "./icons/badge-96.png",
];

// Dominios cuyas respuestas NUNCA se cachean (datos vivos / auth).
const NO_CACHE_HOSTS = [
  "supabase.co",
  "supabase.in",
  "jsdelivr.net",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => null))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: "window" });
    clients.forEach((c) => c.postMessage({ type: "SW_ACTIVATED", version: VERSION }));
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
  if (event.data && event.data.type === "GET_VERSION") {
    if (event.ports && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
    else if (event.source) event.source.postMessage({ type: "SW_ACTIVATED", version: VERSION });
  }
});

function shouldBypass(url) {
  if (url.protocol !== "http:" && url.protocol !== "https:") return true;
  if (NO_CACHE_HOSTS.some((host) => url.hostname.endsWith(host))) return true;
  return false;
}

function isSameOriginAsset(url) {
  return url.origin === self.location.origin;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const fetchPromise = fetch(request);
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("network-timeout")), NETWORK_TIMEOUT_MS)
    );
    const response = await Promise.race([fetchPromise, timeoutPromise]);
    if (response && response.status === 200 && response.type === "basic") {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      const fallback = await cache.match("./index.html");
      if (fallback) return fallback;
    }
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (shouldBypass(url)) return;

  if (isSameOriginAsset(url)) {
    event.respondWith(networkFirst(request));
  }
});

// ---------------- Avisos al celular (v1.16.0) ----------------
// La función preop-avisos manda { title, body, tag, url, tipo } cifrado; aquí se
// muestra como notificación, aunque el portal esté cerrado. Si el portal está
// abierto, además se le avisa para que recargue la lista.
// v1.16.2: el celular le cuenta a la función preop-avisos que el aviso llegó, que lo tocaron o que lo
// quitaron sin abrirlo. Cada aviso trae su recibo firmado (seg); sin él no se manda nada.
const RECIBO_URL = /^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/preop-avisos$/;
function reportar(seg, tipo) {
  if (!seg || !RECIBO_URL.test(String(seg.u || ""))) return Promise.resolve();
  return fetch(seg.u, {
    method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({ action: "recibo", tipo, p: seg.p, s: seg.s, w: seg.w, f: seg.f }),
  }).catch(() => {});
}

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; }
  catch { d = { title: "Preoperacional", body: event.data ? event.data.text() : "" }; }
  const title = d.title || "Preoperacional";
  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: d.body || "",
      tag: d.tag || undefined,
      renotify: !!d.tag,
      icon: "./icons/icon-192.png",
      badge: "./icons/badge-96.png",
      vibrate: [200, 100, 200],
      data: { url: d.url || "./index.html#preoperacional", seg: d.seg || null },
    });
    await reportar(d.seg, "llego");
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    ventanas.forEach((c) => c.postMessage({ type: "PREOP_NUEVA", title, tipo: d.tipo || "" }));
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || "./index.html#preoperacional", self.registration.scope).href;
  const seg = event.notification.data && event.notification.data.seg;
  // El recibo sale al mismo tiempo: abrir el portal no lo espera (el celular solo deja abrir ventanas
  // justo después del toque).
  event.waitUntil(Promise.all([reportar(seg, "toco"), (async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const portal = ventanas.find((c) => c.url.startsWith(self.registration.scope) && !c.url.includes("preoperacional.html"));
    if (portal) {
      await portal.focus();
      portal.postMessage({ type: "ABRIR_PREOP" });
      return;
    }
    await self.clients.openWindow(destino);
  })()]));
});

// La quitaron sin abrirla (solo Android lo avisa).
self.addEventListener("notificationclose", (event) => {
  event.waitUntil(reportar(event.notification.data && event.notification.data.seg, "borro"));
});
