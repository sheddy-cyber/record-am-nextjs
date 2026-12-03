// The service worker, served at /sw.js by app/sw.js/route.ts with the build's
// version filled in. Plain JS with no template literals so it can live in a
// string. Rules:
//  - Never touch /api/*, /admin*, non-GET requests or other sites: account
//    data and every access decision always come from the network.
//  - /_next/static/* (content-hashed, public) is cache-first.
//  - App pages (/app/*) are network-first. A copy is kept only after the
//    server returned the page (so the visitor was approved), and those pages
//    contain no account data. A redirect from the server (signed out or no
//    access) deletes all kept pages at once. Sign-out deletes them too.
//  - Anything else that fails offline gets the /offline page.
//  - A new version waits until the person taps Update.
export const SW_SOURCE = String.raw`
"use strict";
var VERSION = "%VERSION%";
var STATIC_CACHE = "ra-static-" + VERSION;
var PAGES_CACHE = "ra-app-pages";
var OFFLINE_URL = "/offline";
var CORE = ["/offline", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png", "/icons/favicon-32.png", "/icons/apple-touch-icon.png"];
var NETWORK_TIMEOUT_MS = 4000;
var ASSET_RE = /\/_next\/static\/[^"'\s)\\<>]+/g;

function isAppPath(p) { return p === "/app" || p.indexOf("/app/") === 0; }

// Fetches a same-origin URL and stores it; for HTML and CSS also stores the
// build files they reference, so a page works offline with its styles and code.
function store(url, cacheName, key) {
  return fetch(url, { credentials: "same-origin", redirect: "manual", cache: "no-cache" }).then(function (res) {
    if (!res.ok || res.type !== "basic") return null;
    var type = res.headers.get("content-type") || "";
    var copy = res.clone();
    return caches.open(cacheName).then(function (cache) {
      return cache.put(key || url, copy);
    }).then(function () {
      if (type.indexOf("text/html") === -1 && type.indexOf("text/css") === -1) return null;
      return res.text().then(function (text) {
        var found = text.match(ASSET_RE) || [];
        var unique = found.filter(function (u, i) { return found.indexOf(u) === i; });
        return caches.open(STATIC_CACHE).then(function (cache) {
          return Promise.all(unique.map(function (u) {
            return cache.match(u).then(function (hit) {
              if (hit) return null;
              return u.slice(-4) === ".css" ? store(u, STATIC_CACHE) : cache.add(u).catch(function () {});
            });
          }));
        });
      });
    });
  }).catch(function () { return null; });
}

self.addEventListener("install", function (event) {
  event.waitUntil(Promise.all(CORE.map(function (u) { return store(u, STATIC_CACHE); })));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        // Old builds' files, and pages kept by an older version (they point at old files).
        return (k.indexOf("ra-static-") === 0 && k !== STATIC_CACHE) || k === PAGES_CACHE;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (event) {
  var data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  else if (data.type === "CLEAR_USER_DATA") event.waitUntil(caches.delete(PAGES_CACHE));
  else if (data.type === "CACHE_APP") {
    var routes = (data.routes || []).filter(function (r) { return typeof r === "string" && isAppPath(r); });
    var urls = (data.urls || []).filter(function (u) {
      try { var x = new URL(u); return x.origin === self.location.origin && x.pathname.indexOf("/_next/static/") === 0; } catch (e) { return false; }
    });
    event.waitUntil(
      caches.open(STATIC_CACHE).then(function (cache) {
        return Promise.all(urls.map(function (u) { return cache.match(u).then(function (hit) { return hit || cache.add(u).catch(function () {}); }); }));
      }).then(function () {
        return Promise.all(routes.map(function (r) { return store(r, PAGES_CACHE, r); }));
      })
    );
  }
});

function cacheFirst(req) {
  return caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (res) {
      if (res.ok && res.type === "basic") {
        var copy = res.clone();
        caches.open(STATIC_CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    });
  });
}

function staleWhileRevalidate(req) {
  return caches.open(STATIC_CACHE).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res.ok && res.type === "basic") cache.put(req, res.clone());
        return res;
      }).catch(function () { return hit || Response.error(); });
      return hit || network;
    });
  });
}

function offlinePage() {
  return caches.match(OFFLINE_URL).then(function (r) { return r || Response.error(); });
}

function appNavigation(req, path) {
  return caches.open(PAGES_CACHE).then(function (cache) {
    var network = fetch(req).then(function (res) {
      if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) {
        // Signed out or no longer allowed: never open the app from this device's copy again.
        return caches.delete(PAGES_CACHE).then(function () { return res; });
      }
      var type = res.headers.get("content-type") || "";
      if (res.ok && type.indexOf("text/html") !== -1) cache.put(path, res.clone());
      return res;
    });
    // On a slow connection, show the kept copy after a few seconds (if there is one).
    var slow = new Promise(function (resolve) {
      setTimeout(function () { cache.match(path).then(function (hit) { if (hit) resolve(hit); }); }, NETWORK_TIMEOUT_MS);
    });
    var networkOrCopy = network.catch(function () {
      return cache.match(path).then(function (hit) { return hit || offlinePage(); });
    });
    return Promise.race([networkOrCopy, slow]);
  });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var p = url.pathname;
  if (p.indexOf("/api/") === 0 || p === "/sw.js" || p === "/admin" || p.indexOf("/admin/") === 0) return;
  // React Server Component requests carry account-specific rendering: network only.
  if (req.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;

  if (p.indexOf("/_next/static/") === 0) { event.respondWith(cacheFirst(req)); return; }
  if (p.indexOf("/icons/") === 0 || p === "/manifest.webmanifest") { event.respondWith(staleWhileRevalidate(req)); return; }

  if (req.mode === "navigate") {
    if (isAppPath(p)) { event.respondWith(appNavigation(req, p)); return; }
    event.respondWith(fetch(req).catch(function () { return offlinePage(); }));
  }
});
`;
