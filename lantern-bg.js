/* 溪寒灯谜 v2.9.0 — 动态元宵灯会背景（纯原生 JS + CSS/SVG，无图片无库）
   分层：远/中/近三层灯笼串（线绳弧线下垂）+ 星空分层闪烁 + 月亮云层飘移
   + 孔明灯缓升 + 金色光点拖尾 + 偶尔小烟花 + 屋檐剪影暖光 + 水面倒影微光
   性能：只动 transform/opacity；元素克制；移动端减量；reduced-motion 全关；
   页面不可见时暂停生成与动画。背景层 fixed / z-index:-1 / pointer-events:none。 */
(function () {
  "use strict";
  var root = document.getElementById("lantern-bg");
  if (!root) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var mobile = window.matchMedia("(max-width: 760px)").matches;
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  function el(cls, parent) {
    var d = document.createElement("div");
    if (cls) d.className = cls;
    if (parent) parent.appendChild(d);
    return d;
  }

  /* ---------- 星星：大小/亮度三层，闪烁节奏错开 ---------- */
  var starLayer = el("lb-stars lb-par", root);
  starLayer.dataset.depth = "4";
  var starCount = mobile ? 42 : 96;
  for (var i = 0; i < starCount; i++) {
    var tier = Math.random();
    var s = el("lb-star" + (tier > 0.86 ? " big" : tier > 0.55 ? " mid" : ""), starLayer);
    s.style.left = rnd(0, 100) + "%";
    s.style.top = rnd(0, 62) + "%";
    s.style.animationDuration = rnd(2.2, 5.5).toFixed(2) + "s";
    s.style.animationDelay = (-rnd(0, 6)).toFixed(2) + "s";
  }

  /* ---------- 月亮 + 云层（云飘移遮月） ---------- */
  var moonLayer = el("lb-moonwrap lb-par", root);
  moonLayer.dataset.depth = "7";
  el("lb-moon", moonLayer);
  el("lb-cloud c1", moonLayer);
  el("lb-cloud c2", moonLayer);
  var cloudFar = el("lb-clouds lb-par", root);
  cloudFar.dataset.depth = "5";
  el("lb-cloud c3", cloudFar);
  el("lb-cloud c4", cloudFar);

  /* ---------- 灯笼 SVG：灯身竖纹 + 鎏金盖 + 穗子 + 灯字 ---------- */
  var CHARS = ["谜", "福", "春", "元宵", "灯", "喜"];
  function lanternSVG(ch) {
    var fs = ch.length > 1 ? 15 : 21;
    return '<svg viewBox="0 0 64 96" aria-hidden="true">' +
      '<line x1="32" y1="0" x2="32" y2="14" stroke="#c9a24d" stroke-width="1.6"/>' +
      '<rect x="21" y="13" width="22" height="6" rx="2" fill="#b08a2e"/>' +
      '<ellipse cx="32" cy="42" rx="29" ry="24" fill="#b23324"/>' +
      '<ellipse cx="32" cy="42" rx="29" ry="24" fill="url(#lbGlowGrad)"/>' +
      '<path d="M12 25 Q5 42 12 59 M20 20 Q14 42 20 64 M44 20 Q50 42 44 64 M52 25 Q59 42 52 59 M32 18 L32 66" fill="none" stroke="#e8956d" stroke-width="1.3" opacity=".75"/>' +
      '<ellipse cx="32" cy="42" rx="13" ry="10.5" fill="#f6c453" opacity=".28"/>' +
      '<text x="32" y="' + (42 + fs * 0.36) + '" text-anchor="middle" font-size="' + fs +
        '" fill="#ffe9b8" font-family="Songti SC,SimSun,serif" font-weight="700">' + ch + "</text>" +
      '<rect x="21" y="65" width="22" height="6" rx="2" fill="#b08a2e"/>' +
      '<g class="lb-tassel"><path d="M24 71 L22 90 M28 71 L27 93 M32 71 L32 95 M36 71 L37 93 M40 71 L42 90" stroke="#d9a441" stroke-width="1.7" stroke-linecap="round"/>' +
      '<circle cx="32" cy="72" r="2.4" fill="#c0392b"/></g></svg>';
  }
  /* 共享渐变 defs（灯身中心暖光） */
  var defs = document.createElement("div");
  defs.innerHTML = '<svg width="0" height="0" style="position:absolute"><defs>' +
    '<radialGradient id="lbGlowGrad" cx="50%" cy="46%" r="62%">' +
    '<stop offset="0%" stop-color="#ffd97a" stop-opacity=".55"/>' +
    '<stop offset="55%" stop-color="#f08a4b" stop-opacity=".18"/>' +
    '<stop offset="100%" stop-color="#7c1d12" stop-opacity=".35"/>' +
    "</radialGradient></defs></svg>";
  root.appendChild(defs);

  /* 一串灯笼：线绳为下垂弧线（SVG path），灯笼沿弧线挂，绳长随弧度 */
  function lanternString(layerCls, depth, count, size, topBase, sag, swayDeg, blur, opacity, chars) {
    var layer = el("lb-string " + layerCls + " lb-par", root);
    layer.dataset.depth = depth;
    layer.style.opacity = opacity;
    if (blur) layer.style.filter = "blur(" + blur + "px)";
    /* 线绳弧线：两端高、中间垂 */
    var rope = document.createElement("div");
    rope.className = "lb-rope";
    rope.innerHTML = '<svg viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">' +
      '<path d="M-10 ' + (topBase * 2) + " Q 500 " + (topBase * 2 + sag * 2.4) + " 1010 " + (topBase * 2) +
      '" fill="none" stroke="rgba(201,162,77,.55)" stroke-width="1.6"/></svg>';
    layer.appendChild(rope);
    var lanterns = [];
    for (var k = 0; k < count; k++) {
      var t = count === 1 ? 0.5 : k / (count - 1);
      var x = 3 + t * 94;
      /* 二次贝塞尔弧线 y：中间最垂 */
      var sagY = sag * (1 - Math.pow(2 * t - 1, 2));
      var item = el("lb-lantern", layer);
      var sz = size * rnd(0.88, 1.12);
      item.style.left = x + "%";
      item.style.top = (topBase + sagY) + "px";
      item.style.width = sz + "px";
      item.style.setProperty("--sway", (swayDeg * rnd(0.8, 1.2)).toFixed(2) + "deg");
      item.style.animationDuration = rnd(4.6, 7.2).toFixed(2) + "s";
      item.style.animationDelay = (-rnd(0, 7)).toFixed(2) + "s";
      el("lb-halo", item).style.animationDelay = (-rnd(0, 4)).toFixed(2) + "s";
      var body = el("lb-lantern-body", item);
      body.innerHTML = lanternSVG(chars[k % chars.length]);
      lanterns.push(body);
    }
    return lanterns;
  }

  /* 三层：远（小、虚、摆幅小）/ 中 / 近（大、实、摆幅大，两侧为主避开内容区） */
  var allBodies = [];
  allBodies = allBodies.concat(lanternString("far", 5, mobile ? 5 : 9, mobile ? 30 : 38, 6, 26, 1.4, 0.7, 0.55,
    ["谜", "福", "春", "灯", "喜", "谜", "福", "春", "灯"]));
  allBodies = allBodies.concat(lanternString("mid", 10, mobile ? 4 : 7, mobile ? 44 : 58, 26, 40, 2.4, 0.25, 0.85,
    ["福", "谜", "元宵", "春", "谜", "福", "灯"]));
  /* 近层只挂两侧大灯笼，不挡中间内容 */
  (function nearLayer() {
    var layer = el("lb-string near lb-par", root);
    layer.dataset.depth = "18";
    var spots = mobile
      ? [{ x: 1.5, top: 64, size: 62 }, { x: 90, top: 58, size: 56 }]
      : [{ x: 1.2, top: 92, size: 104 }, { x: 7.5, top: 150, size: 76 },
         { x: 91.5, top: 84, size: 98 }, { x: 85.5, top: 158, size: 70 }];
    var chars = ["谜", "元宵", "福", "春"];
    spots.forEach(function (sp, idx) {
      var item = el("lb-lantern", layer);
      item.style.left = sp.x + "%";
      item.style.top = sp.top + "px";
      item.style.width = sp.size + "px";
      item.style.setProperty("--sway", "3.4deg");
      item.style.animationDuration = rnd(5.4, 7.6).toFixed(2) + "s";
      item.style.animationDelay = (-rnd(0, 7)).toFixed(2) + "s";
      el("lb-halo", item);
      var body = el("lb-lantern-body", item);
      body.innerHTML = lanternSVG(chars[idx % chars.length]);
      allBodies.push(body);
    });
  })();

  /* 灯字轮换：每盏错峰淡换 谜/福/春/元宵… */
  if (!reduced) {
    allBodies.forEach(function (body, idx) {
      var text = body.querySelector("text");
      if (!text) return;
      var cur = CHARS.indexOf(text.textContent);
      setInterval(function () {
        if (document.hidden) return;
        cur = (cur + 1) % CHARS.length;
        text.style.transition = "opacity .6s";
        text.style.opacity = "0";
        setTimeout(function () {
          text.textContent = CHARS[cur];
          text.setAttribute("font-size", CHARS[cur].length > 1 ? 15 : 21);
          text.style.opacity = "1";
        }, 620);
      }, 9000 + idx * 1700);
    });
  }

  /* ---------- 屋檐剪影 + 暖光投檐 + 窗光 ---------- */
  var eaves = el("lb-eaves lb-par", root);
  eaves.dataset.depth = "6";
  eaves.innerHTML =
    '<div class="lb-eave-glow g1"></div><div class="lb-eave-glow g2"></div><div class="lb-eave-glow g3"></div>' +
    '<svg viewBox="0 0 1440 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
    /* 远山 */
    '<path d="M0 150 L180 96 L340 138 L520 84 L720 132 L920 78 L1120 126 L1290 92 L1440 140 L1440 190 L0 190 Z" fill="#141c33" opacity=".8"/>' +
    /* 主屋檐：飞檐翘角 + 瓦垄 */
    '<path d="M60 190 L60 150 L150 150 Q120 128 84 122 Q150 118 210 104 L470 78 Q720 60 970 78 L1230 104 Q1290 118 1356 122 Q1320 128 1290 150 L1380 150 L1380 190 Z" fill="#0d1326"/>' +
    '<path d="M210 104 L470 78 Q720 60 970 78 L1230 104" fill="none" stroke="#2c3a5e" stroke-width="3"/>' +
    '<path d="M300 96 L300 150 M420 84 L420 150 M540 76 L540 150 M660 70 L660 150 M780 70 L780 150 M900 76 L900 150 M1020 84 L1020 150 M1140 96 L1140 150" stroke="#1a2440" stroke-width="5"/>' +
    /* 脊兽与正脊 */
    '<rect x="560" y="52" width="320" height="12" rx="5" fill="#0d1326"/>' +
    '<circle cx="560" cy="52" r="9" fill="#0d1326"/><circle cx="880" cy="52" r="9" fill="#0d1326"/>' +
    /* 两侧小亭 */
    '<path d="M0 190 L0 158 L96 158 Q70 140 40 136 Q96 130 140 118 L236 118 Q280 130 336 136 Q306 140 280 158 L360 158 L360 190 Z" fill="#0a0f20" opacity=".92" transform="translate(-70,26) scale(.82)"/>' +
    '<path d="M0 190 L0 158 L96 158 Q70 140 40 136 Q96 130 140 118 L236 118 Q280 130 336 136 Q306 140 280 158 L360 158 L360 190 Z" fill="#0a0f20" opacity=".92" transform="translate(1130,26) scale(.82)"/>' +
    "</svg>" +
    /* 窗光：暖黄小窗，呼吸明暗 */
    '<div class="lb-window" style="left:16%"></div><div class="lb-window" style="left:27%;animation-delay:-1.6s"></div>' +
    '<div class="lb-window" style="left:70%;animation-delay:-.8s"></div><div class="lb-window" style="left:81%;animation-delay:-2.4s"></div>';

  /* ---------- 水面倒影微光 ---------- */
  var water = el("lb-water", root);
  var streakCount = mobile ? 10 : 20;
  for (var w = 0; w < streakCount; w++) {
    var st = el("lb-streak", water);
    st.style.left = rnd(1, 98) + "%";
    st.style.width = rnd(14, 46).toFixed(0) + "px";
    st.style.top = rnd(2, 20).toFixed(0) + "px";
    st.style.animationDuration = rnd(2.4, 4.6).toFixed(2) + "s";
    st.style.animationDelay = (-rnd(0, 4)).toFixed(2) + "s";
    if (Math.random() > 0.6) st.classList.add("red");
  }

  if (reduced) return; /* 以下动态生成全部关闭，静态灯会保留 */

  /* ---------- 金色光点（带拖尾）上浮 ---------- */
  var sparkLayer = el("lb-sparks", root);
  var sparkCount = mobile ? 12 : 24;
  for (var p = 0; p < sparkCount; p++) {
    var sp2 = el("lb-spark", sparkLayer);
    sp2.style.left = rnd(0, 100) + "%";
    sp2.style.setProperty("--drift", rnd(-46, 46).toFixed(0) + "px");
    sp2.style.animationDuration = rnd(9, 17).toFixed(2) + "s";
    sp2.style.animationDelay = (-rnd(0, 17)).toFixed(2) + "s";
    var szp = rnd(2.4, 4.6);
    sp2.style.width = szp + "px"; sp2.style.height = szp + "px";
  }

  /* ---------- 孔明灯：缓升、摇晃、缩小淡出 ---------- */
  var skyLayer = el("lb-sky", root);
  var kongmingAlive = 0;
  function spawnKongming() {
    if (document.hidden || kongmingAlive >= 3) return;
    kongmingAlive++;
    var k = el("lb-kongming", skyLayer);
    var size = rnd(30, 52);
    k.style.left = rnd(4, 92) + "%";
    k.style.width = size + "px";
    k.style.setProperty("--drift", rnd(-90, 90).toFixed(0) + "px");
    k.style.animationDuration = rnd(26, 40).toFixed(1) + "s";
    k.innerHTML = '<svg viewBox="0 0 60 78" aria-hidden="true">' +
      '<path d="M14 8 Q30 0 46 8 L50 44 Q50 58 38 64 L22 64 Q10 58 10 44 Z" fill="#f3d9a4"/>' +
      '<path d="M14 8 Q30 0 46 8 L50 44 Q50 58 38 64 L22 64 Q10 58 10 44 Z" fill="url(#lbGlowGrad)"/>' +
      '<path d="M20 6 Q16 34 20 62 M40 6 Q44 34 40 62 M30 3 L30 64" fill="none" stroke="#d9a441" stroke-width="1.2" opacity=".7"/>' +
      '<ellipse cx="30" cy="66" rx="9" ry="3.4" fill="#8c5a1e"/>' +
      '<circle cx="30" cy="63" r="4.6" fill="#ffca6a" class="lb-kongming-flame"/></svg>';
    k.addEventListener("animationend", function () { k.remove(); kongmingAlive--; });
  }
  setTimeout(spawnKongming, 2600);
  setInterval(spawnKongming, mobile ? 17000 : 12000);

  /* ---------- 烟花小绽放（克制：小、淡、偶尔） ---------- */
  function spawnFirework() {
    if (document.hidden) return;
    var fw = el("lb-firework", skyLayer);
    fw.style.left = pick([rnd(6, 26), rnd(72, 94)]) + "%";
    fw.style.top = rnd(8, 30) + "%";
    var color = pick(["#f6c453", "#e88a6d", "#a8c8ec", "#f2d5a0"]);
    var n = mobile ? 10 : 16;
    for (var j = 0; j < n; j++) {
      var dot = el("lb-fw-dot", fw);
      var ang = (j / n) * Math.PI * 2 + rnd(-0.12, 0.12);
      var dist = rnd(34, 62);
      dot.style.background = color;
      dot.style.setProperty("--dx", (Math.cos(ang) * dist).toFixed(1) + "px");
      dot.style.setProperty("--dy", (Math.sin(ang) * dist + 16).toFixed(1) + "px");
      dot.style.animationDelay = rnd(0, 0.12).toFixed(2) + "s";
    }
    setTimeout(function () { fw.remove(); }, 2400);
  }
  (function fireworkLoop() {
    setTimeout(function () { spawnFirework(); fireworkLoop(); }, rnd(16000, 30000));
  })();

  /* ---------- 鼠标视差（轻微，rAF 节流；触屏不启用） ---------- */
  if (window.matchMedia("(pointer: fine)").matches) {
    var layers = root.querySelectorAll(".lb-par");
    var tx = 0, ty = 0, raf = null;
    window.addEventListener("mousemove", function (e) {
      tx = e.clientX / window.innerWidth - 0.5;
      ty = e.clientY / window.innerHeight - 0.5;
      if (!raf) raf = requestAnimationFrame(function () {
        raf = null;
        layers.forEach(function (layer) {
          var d = parseFloat(layer.dataset.depth || 0);
          layer.style.transform = "translate3d(" + (-tx * d).toFixed(1) + "px," + (-ty * d * 0.55).toFixed(1) + "px,0)";
        });
      });
    }, { passive: true });
  }

  /* 页面不可见：暂停 CSS 动画省电 */
  document.addEventListener("visibilitychange", function () {
    root.classList.toggle("lb-paused", document.hidden);
  });
})();
