/* 溪寒灯谜 Service Worker v2.12.3 — 缓存版本与资源 ?v= 一起升；大题库分片 data/*.json 运行时缓存（首屏不预缓存） */
var CACHE = "dengmi-v2.12.3";
var ASSETS = [
  "./", "./index.html", "./style.css?v=2.12.3", "./coach.js?v=2.12.3", "./app.js?v=2.12.3",
  "./data.js?v=2.12.3", "./lantern-bg.js?v=2.12.3", "./manifest.webmanifest", "./assets/icon.svg"
];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.startsWith("dengmi-v") && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET" || url.pathname.indexOf("/api/") >= 0) return; // API 不缓存
  var isHtml = e.request.mode === "navigate" || url.pathname.endsWith("/") ||
    url.pathname.endsWith(".html");
  if (isHtml) { // HTML network-first，避免缓存卡旧版
    e.respondWith(fetch(e.request).then(function (res) {
      if (res.ok) { var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
      return res;
    }).catch(function () { return caches.match(e.request); }));
    return;
  }
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      if (hit && url.searchParams.has("v")) return hit;
      var net = fetch(e.request).then(function (res) {
        if (res.ok && url.origin === location.origin) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
