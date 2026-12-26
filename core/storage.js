"use strict";
/* 溪寒灯谜 · storage */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.storage = function ({LEARN_KEY}) {
function store(k, v) {
try { if (v === undefined) { var s = localStorage.getItem(k); return s? JSON.parse(s): null;}
localStorage.setItem(k, JSON.stringify(v));} catch (e) { return null;}
}
function learnLocal() {
  var st = store(LEARN_KEY);
  if (!st || typeof st !== "object" || Array.isArray(st)) st = {};
  if (!Array.isArray(st.items)) st.items = [];
  if (!Array.isArray(st.log)) st.log = [];
  if (!Array.isArray(st.reflections)) st.reflections = [];
  if (typeof st.enabled !== "boolean") st.enabled = true;
  return st;
}

// Old backups/imports default to pending. A disabled record always stays out.
function approved(x) {
  return !!x && typeof x === "object" && !!String(x.explain || "").trim() && x.enabled !== false &&
    (!("status" in x) || x.status === "approved") &&
    (x.state === "approved" || (!x.state && (x.status === "approved" || x.enabled === true)));
}
function save(st) {
  if (store(LEARN_KEY, st) === null) throw new Error("本机保存失败，请导出备份并检查可用空间。");
}

return {store,learnLocal,approved,save};
};
