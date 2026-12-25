/* 溪寒灯谜 Service Worker v4.0.0 — 缓存拆版：app 缓存随前端升版，题库 data 缓存用数据版本，
   前端小修复不再作废 2.25MB 题库分片缓存。资源 ?v= 只升改动过的文件。 */
var APP_CACHE = "dengmi-app-v4.0.0";
var DATA_CACHE = "dengmi-data-v2.1.0"; /* 与 app.js DATA_VER 同步；learning.json 以 ?v=LEARN_VER 区分 */
var ASSETS = [
  "./", "./index.html", "./style.css?v=2.12.2", "./coach.js?v=4.0.0", "./core/model.js?v=4.0.0",
  "./core/learner.js?v=4.0.0",
  "./core/validator.js?v=4.0.0",
  "./core/storage.js?v=4.0.0",
  "./core/prompt.js?v=4.0.0",
  "./core/hanzi.js?v=4.0.0",
  "./core/adaptive.js?v=4.0.0",
  "./core/retriever.js?v=4.0.0",
  "./core/solver.js?v=4.0.0",
  "./core/panels.js?v=4.0.0",
  "./app.js?v=4.0.0",
  "./data.js?v=2.14.0", "./lantern-bg.js?v=2.12.2", "./manifest.webmanifest", "./assets/icon.svg"
];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(APP_CACHE).then(function (c) { return c.addAll(ASSETS); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) {
      if (k === APP_CACHE || k === DATA_CACHE) return false;
      return k.startsWith("dengmi-v") || k.startsWith("dengmi-app-") || k.startsWith("dengmi-data-");
    }).map(function (k) { return caches.delete(k); }));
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
        caches.open(APP_CACHE).then(function (c) { c.put(e.request, copy); }); }
      return res;
    }).catch(function () { return caches.match(e.request); }));
    return;
  }
  var cacheName = url.pathname.indexOf("/data/") >= 0 ? DATA_CACHE : APP_CACHE;
  e.respondWith(
    caches.open(cacheName).then(function (cache) {
      return cache.match(e.request).then(function (hit) {
        if (hit && url.searchParams.has("v")) return hit;
        var net = fetch(e.request).then(function (res) {
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        }).catch(function () { return hit; });
        return hit || net;
      });
    })
  );
});
