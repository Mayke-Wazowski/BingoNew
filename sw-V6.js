/**
 * BINGO 75 V6 — Service Worker (Offline-First)
 * - Local (HTML/JS/CSS): rede primeiro com TIMEOUT de 3,5 s e fallback para o cache
 *   (Wi-Fi conectado mas sem Internet não trava mais o carregamento).
 * - SDK do Firebase (gstatic, versão fixa): cache primeiro; pré-cacheado na instalação.
 * - Nunca intercepta o tráfego em tempo real do Firebase (firebaseio.com / WebSocket).
 * - Só apaga caches antigos da MESMA versão (V6 e V7 podem coexistir na mesma pasta).
 */
const VERSION = "V6";
const CACHE_PREFIX = "bingo75-" + VERSION + "-";
const CACHE_NAME = CACHE_PREFIX + "cache-1";
const NETWORK_TIMEOUT_MS = 3500;

const CORE_ASSETS = [
  "./index-V6.html",
  "./controle-V6.html",
  "./telao-V6.html",
  "./desempate-V6.html",
  "./config-V6.js",
  "./manifest-V6.json",
  "./regras-firebase-V6.json",
  "./icon-V6.svg"
];
const SDK_ASSETS = [
  "https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/9.23.0/firebase-database-compat.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => Promise.all([
      ...CORE_ASSETS.map((a) => cache.add(new Request(a, { cache: "reload" })).catch(() => {})),
      ...SDK_ASSETS.map((u) => fetch(u, { mode: "no-cors" }).then((r) => cache.put(u, r)).catch(() => {}))
    ])).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function cacheFirst(req) {
  return caches.match(req.url).then((hit) => {
    if (hit) return hit;
    return fetch(req).then((res) => {
      if (res && (res.status === 200 || res.type === "opaque")) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req.url, copy)).catch(() => {});
      }
      return res;
    }).catch(() => new Response("", { status: 503, statusText: "Offline" }));
  });
}

function networkFirst(req) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };

    const timer = setTimeout(() => {
      // rede lenta/sem Internet: usa o cache se houver, senão continua esperando a rede
      caches.match(req, { ignoreSearch: true }).then((hit) => { if (hit) finish(hit); });
    }, NETWORK_TIMEOUT_MS);

    fetch(req).then((res) => {
      if (res && res.status === 200 && res.type === "basic") {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
      }
      finish(res);
    }).catch(() => {
      caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || (req.mode === "navigate" ? caches.match("./index-" + VERSION + ".html") : null))
        .then((hit) => finish(hit || new Response("Offline", { status: 503, statusText: "Offline" })));
    });
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  if (url.hostname.includes("firebaseio.com") || url.hostname.includes("firebasedatabase.app")) return;

  const isLocal = url.origin === self.location.origin;
  const isSdk = url.hostname === "www.gstatic.com" && url.pathname.includes("/firebasejs/");
  if (!isLocal && !isSdk) return;

  event.respondWith(isSdk ? cacheFirst(req) : networkFirst(req));
});
