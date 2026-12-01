/* Animated figures for the research section.
   Each figure is a <figure class="anim" id="fig-..."> with a <canvas> inside .anim-stage.
   A figure runs only while it is on screen, starts paused if the reader prefers reduced motion,
   and redraws in the current light or dark colors. */
(function () {
  'use strict';
  var root = document.documentElement;
  var TAU = Math.PI * 2;
  var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

  /* ---------- colors and text ---------- */
  var NAMES = ['ink', 'ink-2', 'muted', 'rule', 'accent', 'accent-ink', 'warm', 'warm-ink', 'surface', 'paper', 'horizon'];
  var C = {};
  function readColors() {
    var cs = getComputedStyle(root);
    NAMES.forEach(function (n) { C[n] = cs.getPropertyValue('--' + n).trim() || '#888888'; });
  }
  readColors();
  function parse(c) {
    c = String(c).trim();
    if (c.charAt(0) === '#') {
      var h = c.slice(1);
      if (h.length === 3) h = h.replace(/./g, function (x) { return x + x; });
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    var m = c.match(/[\d.]+/g);
    return m ? [+m[0], +m[1], +m[2]] : [128, 128, 128];
  }
  function rgba(c, a) { var v = parse(c); return 'rgba(' + v[0] + ',' + v[1] + ',' + v[2] + ',' + a + ')'; }
  function mix(c1, c2, t) {
    var a = parse(c1), b = parse(c2);
    t = Math.max(0, Math.min(1, t));
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')';
  }
  var MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace';
  var SANS = '"IBM Plex Sans", -apple-system, "Segoe UI", Roboto, sans-serif';
  var SERIF = '"STIX Two Text", "Times New Roman", serif';
  var FS = 1.06; /* nudges every canvas label up a little for legibility */
  function fpx(px) { return (px * FS).toFixed(1) + 'px '; }
  function fMono(px) { return fpx(px) + MONO; }
  function fSans(px) { return fpx(px) + SANS; }
  function fIt(px) { return 'italic ' + fpx(px) + SERIF; }
  function fRm(px) { return fpx(px) + SERIF; }
  function label(ctx, s, x, y, font, color, align, base) {
    ctx.font = font; ctx.fillStyle = color;
    ctx.textAlign = align || 'left'; ctx.textBaseline = base || 'alphabetic';
    ctx.fillText(s, x, y);
  }
  /* A row of differently styled pieces, e.g. italic T with an upright subscript: [[text, font, dy], ...] */
  function runs(ctx, parts, x, y, color, align) {
    var total = 0;
    parts.forEach(function (p) { ctx.font = p[1]; total += ctx.measureText(p[0]).width; });
    var cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    parts.forEach(function (p) { ctx.font = p[1]; ctx.fillText(p[0], cx, y + (p[2] || 0)); cx += ctx.measureText(p[0]).width; });
    return total;
  }
  function glow(ctx, x, y, r, color, a) {
    if (a <= 0) return;
    var g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
    g.addColorStop(0, rgba(color, a));
    g.addColorStop(0.35, rgba(color, a * 0.5));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, TAU); ctx.fill();
  }
  function frame(ctx, b) {
    ctx.strokeStyle = C.muted; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(b.x0) + 0.5, b.y0);
    ctx.lineTo(Math.round(b.x0) + 0.5, Math.round(b.y1) + 0.5);
    ctx.lineTo(b.x1, Math.round(b.y1) + 0.5);
    ctx.stroke();
  }
  function hline(ctx, x0, x1, y, color) {
    ctx.strokeStyle = color; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(x1, Math.round(y) + 0.5); ctx.stroke();
  }
  function curve(ctx, fn, X, Y, a, b, n, color, dash, width) {
    ctx.save();
    ctx.beginPath();
    for (var i = 0; i <= n; i++) {
      var x = a + (b - a) * i / n, px = X(x), py = Y(fn(x));
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.setLineDash(dash || []);
    ctx.lineWidth = width || 1.5; ctx.strokeStyle = color; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
  function yTitle(ctx, s, x, y) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-Math.PI / 2);
    label(ctx, s, 0, 0, fSans(12), C['ink-2'], 'center', 'middle');
    ctx.restore();
  }

  /* ---------- the figure frame: size, theme, play/pause, visibility ---------- */
  var figures = [];
  function Figure(el, spec) {
    var canvas = el.querySelector('canvas');
    var stage = canvas.parentElement;
    var ctx = canvas.getContext('2d');
    var btn = el.querySelector('.play');
    var f = { el: el, canvas: canvas, w: 0, h: 0, dpr: 1, t: spec.t0 || 0, playing: false, visible: false, raf: 0, last: 0 };
    function draw() {
      if (!f.w) return;
      ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
      ctx.clearRect(0, 0, f.w, f.h);
      spec.draw(f, ctx);
    }
    function tick(now) {
      f.raf = 0;
      if (!f.visible || !f.playing) return;
      var dt = f.last ? Math.min(0.06, (now - f.last) / 1000) : 0;
      f.last = now;
      if (spec.step) spec.step(f, dt);
      f.t += dt;
      draw();
      f.raf = requestAnimationFrame(tick);
    }
    function kick() { if (!f.raf && f.visible && f.playing) { f.last = 0; f.raf = requestAnimationFrame(tick); } }
    function resize() {
      var r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      f.w = Math.round(r.width); f.h = Math.round(r.height);
      f.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(f.w * f.dpr); canvas.height = Math.round(f.h * f.dpr);
      if (spec.resize) spec.resize(f);
      draw();
    }
    f.redraw = draw;
    f.setPlaying = function (p) {
      f.playing = !!p;
      if (btn) {
        btn.textContent = f.playing ? 'Pause' : 'Play';
        btn.setAttribute('aria-label', (f.playing ? 'Pause' : 'Play') + ' this animation');
      }
      if (f.playing) kick(); else draw();
    };
    if (btn) btn.addEventListener('click', function () { f.setPlaying(!f.playing); });
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage);
    else window.addEventListener('resize', resize);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { f.visible = es[0].isIntersecting; if (f.visible) kick(); }, { rootMargin: '120px 0px' }).observe(stage);
    } else { f.visible = true; }
    figures.push({ f: f, spec: spec });
    resize();
    f.setPlaying(!motionQuery.matches);
    return f;
  }
  function refreshAll() {
    readColors();
    figures.forEach(function (x) { if (x.spec.colors) x.spec.colors(x.f); x.f.redraw(); });
  }
  new MutationObserver(refreshAll).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  if (darkQuery.addEventListener) darkQuery.addEventListener('change', refreshAll);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { figures.forEach(function (x) { x.f.redraw(); }); });

  /* =====================================================================
     1. The optical-depth law: a wave bounces inside AdS and leaks at the boundary.
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-bounce');
    if (!el) return;
    var slider = el.querySelector('input[type=range]');
    var outT = el.querySelector('[data-out="T"]'), outC = el.querySelector('[data-out="copt"]');
    var T = +slider.value;
    var PER = 1.5, NB = 6, LEAD = 0.6, HOLD = 2.2, CYCLE = LEAD + NB * PER + HOLD;
    /* The orbit: a null geodesic of global AdS, drawn in the disk, is half of an ellipse from a boundary
       point to the opposite one; after the reflection it runs back along the other half. */
    var SQUASH = 0.5, PSI = -0.6;
    var L = {};
    function readout() {
      outT.textContent = T.toFixed(2);
      outC.textContent = (-Math.log(1 - T)).toFixed(2);
    }
    function lay(f) {
      if (f.w >= 600) {
        L.R = Math.min(f.h * 0.46, f.w * 0.21);
        L.cx = L.R + 8; L.cy = f.h / 2;
        L.b = { x0: L.cx + L.R + 76, x1: f.w - 14, y0: 14, y1: f.h - 44 };
      } else {
        L.R = Math.min(f.w * 0.42, f.h * 0.25);
        L.cx = f.w / 2; L.cy = L.R + 4;
        L.b = { x0: 50, x1: f.w - 12, y0: 2 * L.R + 30, y1: f.h - 44 };
      }
      L.r = L.R * 0.62;
    }
    function orbit(u) {
      var a = Math.PI * u, x = Math.cos(a), y = Math.sin(a) * SQUASH;
      var c = Math.cos(PSI), s = Math.sin(PSI);
      return [L.cx + L.r * (c * x - s * y), L.cy + L.r * (s * x + c * y)];
    }
    function energy(s) { return Math.pow(1 - T, Math.floor(s + 1e-9)); }
    function draw(f, ctx) {
      lay(f);
      var tc = f.t % CYCLE, s = Math.max(0, Math.min(NB, (tc - LEAD) / PER)), e = energy(s), amp = Math.sqrt(e);
      var i, p;

      /* the bath: a black hole whose horizon is the dark outer edge */
      ctx.beginPath(); ctx.arc(L.cx, L.cy, L.R, 0, TAU);
      ctx.fillStyle = C.surface; ctx.fill();
      var g = ctx.createRadialGradient(L.cx, L.cy, L.r, L.cx, L.cy, L.R);
      g.addColorStop(0, rgba(C.horizon, 0.03));
      g.addColorStop(0.55, rgba(C.horizon, 0.25));
      g.addColorStop(0.88, rgba(C.horizon, 0.78));
      g.addColorStop(1, rgba(C.horizon, 0.96));
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = C.ink; ctx.stroke();

      /* the system: empty AdS */
      ctx.beginPath(); ctx.arc(L.cx, L.cy, L.r, 0, TAU);
      ctx.fillStyle = C.surface; ctx.fill();
      ctx.save();
      ctx.setLineDash([3, 4]); ctx.lineWidth = 1; ctx.strokeStyle = rgba(C.accent, 0.3);
      ctx.beginPath();
      for (i = 0; i <= 120; i++) { p = orbit(i / 60); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
      ctx.stroke();
      ctx.restore();

      /* the energy that crossed at each bounce falls toward the horizon */
      for (var j = 1; j <= Math.floor(s + 1e-9); j++) {
        var age = (s - j) / 0.9;
        if (age >= 1) continue;
        var hp = orbit(j), dx = hp[0] - L.cx, dy = hp[1] - L.cy, d = Math.hypot(dx, dy) || 1;
        var rr = L.r + (L.R - L.r) * 0.96 * (1 - Math.pow(1 - age, 1.7));
        var a = Math.sqrt(T * Math.pow(1 - T, j - 1));
        glow(ctx, L.cx + dx / d * rr, L.cy + dy / d * rr, 2.5 + 7 * a, C.warm, 0.95 * (1 - age));
        if (age < 0.4) {
          var a0 = Math.atan2(dy, dx);
          ctx.beginPath(); ctx.arc(L.cx, L.cy, L.r, a0 - 0.28, a0 + 0.28);
          ctx.lineWidth = 7; ctx.strokeStyle = rgba(C.warm, 0.55 * (1 - age / 0.4)); ctx.stroke();
        }
      }
      /* the shared boundary: a mirror that lets a fraction T through */
      ctx.beginPath(); ctx.arc(L.cx, L.cy, L.r, 0, TAU);
      ctx.lineWidth = 2.6; ctx.strokeStyle = rgba(C.warm, 0.35 + 0.65 * (1 - T)); ctx.stroke();

      /* the wave, with a short tail */
      ctx.lineCap = 'round';
      for (var q = 0; q < 18; q++) {
        var u1 = s - q * 0.01, u2 = s - (q + 1) * 0.01;
        if (u2 < 0) break;
        var p1 = orbit(u1), p2 = orbit(u2), fade = 1 - q / 18, am = Math.sqrt(energy(u1));
        ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
        ctx.lineWidth = (1.2 + 3.2 * am) * fade; ctx.strokeStyle = rgba(C.accent, am * fade); ctx.stroke();
      }
      p = orbit(s);
      glow(ctx, p[0], p[1], 3 + 6 * amp, C.accent, 0.3 + 0.6 * amp);
      ctx.beginPath(); ctx.arc(p[0], p[1], 2.2 + 2.4 * amp, 0, TAU); ctx.fillStyle = C.accent; ctx.fill();

      /* the plot: energy left in the system */
      var b = L.b;
      var X = function (x) { return b.x0 + (b.x1 - b.x0) * x / NB; };
      var Y = function (y) { return b.y1 - (b.y1 - b.y0) * y; };
      [0.25, 0.5, 0.75, 1].forEach(function (y) { hline(ctx, b.x0, b.x1, Y(y), C.rule); });
      frame(ctx, b);
      ctx.font = fMono(10.5); ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (var k = 0; k <= NB; k++) ctx.fillText(String(k), X(k), b.y1 + 6);
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      [0, 0.5, 1].forEach(function (y) { ctx.fillText(y === 0.5 ? '0.5' : String(y), b.x0 - 7, Y(y)); });
      label(ctx, 'time, in bounces (one bounce takes π)', (b.x0 + b.x1) / 2, b.y1 + 24, fSans(12), C['ink-2'], 'center', 'top');
      yTitle(ctx, 'energy in the system', b.x0 - 36, (b.y0 + b.y1) / 2);

      curve(ctx, function (x) { return Math.exp(-T * x); }, X, Y, 0, NB, 120, C.muted, [1.5, 3.5], 1.7);
      curve(ctx, function (x) { return Math.pow(1 - T, x); }, X, Y, 0, NB, 120, C['ink-2'], [6, 4], 1.5);
      ctx.beginPath(); ctx.moveTo(X(0), Y(1));
      for (var jj = 1; jj <= Math.floor(s + 1e-9); jj++) {
        ctx.lineTo(X(jj), Y(Math.pow(1 - T, jj - 1)));
        ctx.lineTo(X(jj), Y(Math.pow(1 - T, jj)));
      }
      ctx.lineTo(X(s), Y(e));
      ctx.lineWidth = 2.4; ctx.strokeStyle = C.accent; ctx.lineJoin = 'round'; ctx.stroke();
      for (jj = 1; jj <= Math.floor(s + 1e-9); jj++) {
        ctx.beginPath(); ctx.arc(X(jj), Y(Math.pow(1 - T, jj)), 2.6, 0, TAU); ctx.fillStyle = C['ink-2']; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(X(s), Y(e), 4, 0, TAU); ctx.fillStyle = C.accent; ctx.fill();
    }
    var fig = Figure(el, { draw: draw, t0: LEAD + 2.35 * PER });
    slider.addEventListener('input', function () { T = +slider.value; readout(); fig.redraw(); });
    readout();
  })();

  /* =====================================================================
     2. Quasinormal modes as the coupling is dialed (exact high-frequency formula of the paper).
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-poles');
    if (!el) return;
    var slider = el.querySelector('input[type=range]');
    var outG = el.querySelector('[data-out="g"]'), outGam = el.querySelector('[data-out="gamma"]'), outD = el.querySelector('[data-out="delta"]');
    var DEL = 1.4, A = Math.PI * (DEL - 1), NM = 6, SWEEP = 1.6, OM = 0.38;
    var XR = [-0.4, 2 * NM - 0.2], YR = [-0.43, 0.1];
    var lg = +slider.value, L = {};
    /* e^{i pi s} = (1 + g^2)/(1 + g^2 e^{-2iA}),  s = delta - i Gamma/2 */
    function shift(v) {
      var g2 = Math.pow(10, 2 * v);
      var zr = 1 + g2 * Math.cos(2 * A), zi = -g2 * Math.sin(2 * A);
      return [-Math.atan2(zi, zr) / Math.PI, -Math.log((1 + g2) / Math.hypot(zr, zi)) / Math.PI];
    }
    var path = [];
    for (var v = -3; v <= 3.0001; v += 0.02) path.push(shift(v));
    function readout() {
      var s = shift(lg);
      outG.textContent = (lg >= 0 ? '+' : '−') + Math.abs(lg).toFixed(2);
      outGam.textContent = (-2 * s[1]).toFixed(2);
      outD.textContent = s[0].toFixed(2);
    }
    function lay(f) {
      if (f.w >= 640) {
        var mid = Math.round(f.w * 0.55);
        L.p = { x0: 58, x1: mid - 18, y0: 16, y1: f.h - 46 };
        L.q = { x0: mid + 40, x1: f.w - 12, y0: 16, y1: f.h - 46 };
      } else {
        var hh = Math.round(f.h * 0.52);
        L.p = { x0: 54, x1: f.w - 12, y0: 10, y1: hh - 40 };
        L.q = { x0: 54, x1: f.w - 12, y0: hh + 16, y1: f.h - 42 };
      }
    }
    function draw(f, ctx) {
      lay(f);
      var p = L.p, s = shift(lg), n, i;
      var X = function (x) { return p.x0 + (p.x1 - p.x0) * (x - XR[0]) / (XR[1] - XR[0]); };
      var Y = function (y) { return p.y0 + (p.y1 - p.y0) * (YR[1] - y) / (YR[1] - YR[0]); };
      ctx.fillStyle = rgba(C.accent, 0.04);
      ctx.fillRect(p.x0, Y(0), p.x1 - p.x0, p.y1 - Y(0));
      [-0.1, -0.2, -0.3, -0.4].forEach(function (y) { hline(ctx, p.x0, p.x1, Y(y), C.rule); });
      frame(ctx, p);
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(p.x0, Math.round(Y(0)) + 0.5); ctx.lineTo(p.x1, Math.round(Y(0)) + 0.5); ctx.stroke();
      ctx.font = fMono(10.5); ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (i = 0; i <= 10; i += 2) ctx.fillText(String(i), X(i), p.y1 + 6);
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      [0, -0.2, -0.4].forEach(function (y) { ctx.fillText(y === 0 ? '0' : '−' + Math.abs(y).toFixed(1), p.x0 - 7, Y(y)); });
      runs(ctx, [['Re ', fRm(14)], ['ω', fIt(14)]], (p.x0 + p.x1) / 2, p.y1 + 36, C['ink-2'], 'center');
      ctx.save(); ctx.translate(p.x0 - 38, (p.y0 + p.y1) / 2); ctx.rotate(-Math.PI / 2);
      runs(ctx, [['Im ', fRm(14)], ['ω', fIt(14)]], 0, 4, C['ink-2'], 'center');
      ctx.restore();

      /* paths, towers, poles */
      for (n = 0; n < NM; n++) {
        var base = 2 - DEL + 2 * n;
        ctx.beginPath();
        for (i = 0; i < path.length; i++) {
          var px = X(base + path[i][0]), py = Y(path[i][1]);
          if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
        ctx.lineWidth = 1; ctx.strokeStyle = rgba(C.accent, 0.22); ctx.stroke();
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(X(base), Y(0), 5, 0, TAU); ctx.strokeStyle = C.accent; ctx.fillStyle = C.surface; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(X(DEL + 2 * n), Y(0), 5, 0, TAU); ctx.strokeStyle = C.warm; ctx.fill(); ctx.stroke();
      }
      var mark = 2;
      var mx = X(2 - DEL + 2 * mark + s[0]), my = Y(s[1]);
      if (my - Y(0) > 18) {
        ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = C['ink-2']; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(mx, Y(0) + 6); ctx.lineTo(mx, my - 7); ctx.stroke(); ctx.restore();
        runs(ctx, [['Γ', fRm(14)], ['/2', fRm(13)]], mx + 7, (Y(0) + my) / 2 + 5, C['ink-2'], 'left');
      }
      for (n = 0; n < NM; n++) {
        var x = X(2 - DEL + 2 * n + s[0]), y = Y(s[1]);
        glow(ctx, x, y, 5, C.accent, 0.35);
        ctx.beginPath(); ctx.arc(x, y, 4.6, 0, TAU); ctx.fillStyle = C.accent; ctx.fill();
      }

      /* the same modes in time: an echo every pi, each smaller */
      var q = L.q, TM = 3 * Math.PI, M = 12, norm = 0, w = [];
      for (n = 0; n < M; n++) { w.push(Math.exp(-Math.pow(n - 5.5, 2) / 9)); norm += w[n]; }
      var Xq = function (t) { return q.x0 + (q.x1 - q.x0) * t / TM; };
      var Yq = function (y) { return (q.y0 + q.y1) / 2 - (q.y1 - q.y0) / 2 * y / 1.12; };
      hline(ctx, q.x0, q.x1, Yq(0), C.rule);
      frame(ctx, q);
      ctx.font = fRm(13); ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ['0', 'π', '2π', '3π'].forEach(function (t, k) { ctx.fillText(t, Xq(k * Math.PI), q.y1 + 6); });
      label(ctx, 'time', (q.x0 + q.x1) / 2, q.y1 + 26, fSans(12), C['ink-2'], 'center', 'top');
      yTitle(ctx, 'ringdown signal', q.x0 - 22, (q.y0 + q.y1) / 2);
      curve(ctx, function (t) { return Math.exp(s[1] * t); }, Xq, Yq, 0, TM, 80, C.muted, [5, 4], 1.3);
      curve(ctx, function (t) { return -Math.exp(s[1] * t); }, Xq, Yq, 0, TM, 80, C.muted, [5, 4], 1.3);
      var NS = Math.max(300, Math.round((q.x1 - q.x0) * 1.6));
      curve(ctx, function (t) {
        var re = 0;
        for (var k = 0; k < M; k++) re += w[k] * Math.cos((2 - DEL + 2 * k) * (t - Math.PI / 2) + s[0] * t);
        return re / norm * Math.exp(s[1] * t);
      }, Xq, Yq, 0, TM, NS, C.accent, null, 1.3);
    }
    var fig = Figure(el, {
      draw: draw,
      t0: Math.asin(lg / SWEEP) / OM,
      step: function (f) {
        lg = SWEEP * Math.sin(OM * f.t);
        slider.value = lg.toFixed(2);
        readout();
      }
    });
    slider.addEventListener('input', function () {
      if (fig.playing) fig.setPlaying(false);
      lg = +slider.value;
      fig.t = Math.asin(Math.max(-1, Math.min(1, lg / SWEEP))) / OM;
      readout(); fig.redraw();
    });
    readout();
  })();

  /* =====================================================================
     3. Two black holes at different temperatures reach one temperature.
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-twobh');
    if (!el) return;
    var slider = el.querySelector('input[type=range]');
    var resetBtn = el.querySelector('[data-act="reset"]');
    var outH = el.querySelector('[data-out="h2"]');
    var h = +slider.value, K = 0.6, DT0 = 0.5;
    var hist, dT, tsim, W, packets, done, L = {};
    var sparks = [];
    for (var i = 0; i < 14; i++) sparks.push({ a: Math.random() * TAU, r: 1.2 + Math.random() * 0.6, w: 0.6 + Math.random() * 0.8 });
    function rate() { return K * h * h; }
    function restart() {
      hist = [[0, DT0]]; dT = DT0; tsim = 0; packets = []; done = 0;
      W = Math.max(10, Math.min(24, 4.6 / rate()));
    }
    function advance(dt, withPackets) {
      if (tsim >= W) return;
      tsim = Math.min(W, tsim + dt);
      dT *= Math.exp(-rate() * dt);
      if (tsim - hist[hist.length - 1][0] >= 0.04) hist.push([tsim, dT]);
      if (!withPackets) return;
      var base = 1.4 * h * h, net = 16 * h * h * dT;
      if (Math.random() < (base + net) * dt) packets.push({ dir: 1, t: 0, y: Math.random() - 0.5 });
      if (Math.random() < base * dt) packets.push({ dir: -1, t: 0, y: Math.random() - 0.5 });
    }
    function readout() { outH.textContent = (h * h).toFixed(2); }
    function lay(f) {
      if (f.w >= 640) {
        var half = f.w * 0.5;
        L.R = Math.min(f.h * 0.33, (half / 2 - 12) / 2.45);
        L.cy = f.h * 0.44;
        L.c1 = half / 2 - L.R * 1.45; L.c2 = half / 2 + L.R * 1.45;
        L.b = { x0: half + 44, x1: f.w - 14, y0: 14, y1: f.h - 44 };
      } else {
        L.R = Math.min((f.w / 2 - 12) / 2.5, f.h * 0.15);
        L.cy = L.R + 10;
        L.c1 = f.w / 2 - L.R * 1.5; L.c2 = f.w / 2 + L.R * 1.5;
        L.b = { x0: 50, x1: f.w - 12, y0: 2 * L.R + 64, y1: f.h - 44 };
      }
    }
    function blackHole(ctx, cx, temp, t, name) {
      var R = L.R, cy = L.cy;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
      ctx.fillStyle = C.surface; ctx.fill();
      ctx.lineWidth = 1.4; ctx.strokeStyle = C.ink; ctx.stroke();
      var heat = (temp - (1 - DT0 / 2)) / DT0;
      var col = mix(C.accent, C.warm, heat), rh = R * 0.36 * temp;
      var g = ctx.createRadialGradient(cx, cy, rh * 0.9, cx, cy, rh * 2.2);
      g.addColorStop(0, rgba(col, 0.55)); g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rh * 2.2, 0, TAU); ctx.fill();
      sparks.forEach(function (sp, k) {
        var a = sp.a + t * sp.w * temp * temp * (k % 2 ? 1 : -1), r = rh * sp.r;
        ctx.beginPath(); ctx.arc(cx + r * Math.cos(a), cy + r * Math.sin(a), 1.3, 0, TAU);
        ctx.fillStyle = rgba(col, 0.75); ctx.fill();
      });
      ctx.beginPath(); ctx.arc(cx, cy, rh, 0, TAU);
      ctx.fillStyle = C.horizon; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = col; ctx.stroke();
      runs(ctx, [['T', fIt(16)], [name, fRm(11), 4], ['  ' + temp.toFixed(2), fMono(11.5)]], cx, cy + R + 22, C['ink-2'], 'center');
    }
    function draw(f, ctx) {
      lay(f);
      var TL = 1 + dT / 2, TR = 1 - dT / 2, R = L.R, cy = L.cy;
      /* the link between the two boundaries */
      var xa = L.c1 + R, xb = L.c2 - R;
      ctx.beginPath();
      for (var i = 0; i <= 40; i++) {
        var x = xa + (xb - xa) * i / 40, y = cy + Math.sin(i / 40 * TAU * 2.5) * 3;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.lineWidth = 1.3; ctx.strokeStyle = C.muted; ctx.stroke();
      runs(ctx, [['h', fIt(15)]], (xa + xb) / 2, cy - 12, C['ink-2'], 'center');
      blackHole(ctx, L.c1, TL, f.t, 'L');
      blackHole(ctx, L.c2, TR, f.t, 'R');
      packets.forEach(function (p) {
        var u = p.dir > 0 ? p.t : 1 - p.t;
        var x = xa - 6 + (xb - xa + 12) * u, y = cy + p.y * 10 * Math.sin(Math.PI * u);
        var fade = Math.sin(Math.PI * Math.min(1, p.t * 1.05));
        glow(ctx, x, y, 2.6, p.dir > 0 ? C.warm : C.accent, 0.9 * fade);
      });

      /* temperatures against time */
      var b = L.b;
      var X = function (t) { return b.x0 + (b.x1 - b.x0) * t / W; };
      var Y = function (T) { return b.y1 - (b.y1 - b.y0) * (T - 0.7) / 0.6; };
      [0.8, 0.9, 1.1, 1.2, 1.3].forEach(function (T) { hline(ctx, b.x0, b.x1, Y(T), C.rule); });
      frame(ctx, b);
      ctx.save(); ctx.setLineDash([5, 4]); hline(ctx, b.x0, b.x1, Y(1), C.muted); ctx.restore();
      ctx.font = fMono(10.5); ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      [0.8, 1, 1.2].forEach(function (T) { ctx.fillText(T.toFixed(1), b.x0 - 7, Y(T)); });
      label(ctx, 'time', (b.x0 + b.x1) / 2, b.y1 + 22, fSans(12), C['ink-2'], 'center', 'top');
      yTitle(ctx, 'temperature', b.x0 - 38, (b.y0 + b.y1) / 2);
      function line(sign, col) {
        ctx.beginPath();
        hist.forEach(function (pt, k) { var x = X(pt[0]), y = Y(1 + sign * pt[1] / 2); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.lineTo(X(tsim), Y(1 + sign * dT / 2));
        ctx.lineWidth = 2.2; ctx.strokeStyle = col; ctx.lineJoin = 'round'; ctx.stroke();
        ctx.beginPath(); ctx.arc(X(tsim), Y(1 + sign * dT / 2), 3.6, 0, TAU); ctx.fillStyle = col; ctx.fill();
      }
      line(1, C.warm); line(-1, C.accent);
      runs(ctx, [['T', fIt(14)], ['L', fRm(10), 4]], b.x0 + 8, Y(1 + DT0 / 2) - 8, C['warm-ink'], 'left');
      runs(ctx, [['T', fIt(14)], ['R', fRm(10), 4]], b.x0 + 8, Y(1 - DT0 / 2) + 18, C['accent-ink'], 'left');
    }
    function step(f, dt) {
      if (tsim >= W) { done += dt; if (done > 2.4) restart(); }
      else advance(dt, true);
      packets.forEach(function (p) { p.t += dt / 1.1; });
      packets = packets.filter(function (p) { return p.t < 1; });
    }
    restart();
    for (var k = 0; k < 0.42 * W / 0.05; k++) advance(0.05, false);
    var fig = Figure(el, { draw: draw, step: step });
    slider.addEventListener('input', function () { h = +slider.value; readout(); fig.redraw(); });
    resetBtn.addEventListener('click', function () { restart(); if (!fig.playing) { for (var k = 0; k < 0.42 * W / 0.05; k++) advance(0.05, false); } fig.redraw(); });
    readout();
  })();


  /* =====================================================================
     Shared bits for the figures below.
     ===================================================================== */
  /* Segmented buttons: <div class="seg"><button data-k="size" data-v="ring" aria-pressed="false">. */
  function segs(el, state, onChange) {
    var btns = el.querySelectorAll('.seg button');
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-k'), v = b.getAttribute('data-v');
        setSeg(el, k, v);
        if (state[k] === v) return;
        state[k] = v;
        onChange(k, v, true);
      });
    });
  }
  function setSeg(el, k, v) {
    el.querySelectorAll('.seg button[data-k="' + k + '"]').forEach(function (o) {
      o.setAttribute('aria-pressed', String(o.getAttribute('data-v') === v));
    });
  }
  /* Pre-rendered text that swaps: data-when="ring-cold-point line-*-all" ('*' matches any part). */
  function swap(el, key) {
    var ks = key.split('-');
    el.querySelectorAll('[data-when]').forEach(function (n) {
      var ok = n.getAttribute('data-when').split(/\s+/).some(function (tok) {
        var ts = tok.split('-');
        return ts.length === ks.length && ts.every(function (t, i) { return t === '*' || t === ks[i]; });
      });
      n.hidden = !ok;
    });
  }
  function clamp01(u) { return Math.max(0, Math.min(1, u)); }
  function smooth(u) { u = clamp01(u); return u * u * (3 - 2 * u); }
  function easeOut(u) { u = clamp01(u); return 1 - Math.pow(1 - u, 3); }
  function rrect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  /* Re log Gamma(x + iy), by recurrence up to x >= 10 and then Stirling. */
  function lgRe(x, y) {
    var acc = 0;
    while (x < 10) { acc -= 0.5 * Math.log(x * x + y * y); x += 1; }
    var r2 = x * x + y * y, th = Math.atan2(y, x);
    var re = (x - 0.5) * 0.5 * Math.log(r2) - y * th - x + 0.5 * Math.log(TAU) + x / (12 * r2);
    re -= (x * x * x - 3 * x * y * y) / (360 * r2 * r2 * r2);
    return acc + re;
  }
  function blackHoleDisk(ctx, x, y, r) {
    var g = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.9);
    g.addColorStop(0, rgba(C.warm, 0.45)); g.addColorStop(1, rgba(C.warm, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = C.horizon; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = C.warm; ctx.stroke();
  }
  function sup(ctx, base, exp, x, y, color, align, size) {
    size = size || 11;
    return runs(ctx, [[base, fMono(size)], [exp, fMono(size * 0.78), -size * 0.45]], x, y, color, align);
  }

  /* =====================================================================
     4. Pick a bath: ping a conformal bath where the system touches it and listen for the echo.
        Bulk pictures are the holographic duals: the ping is a light front falling into AdS.
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-baths');
    if (!el) return;
    var S = { size: 'line', temp: 'cold', contact: 'point' };
    /* units: the ring has length L = 2 pi, so the bulk light-crossing time is pi; hot means TL = 2 (above Hawking-Page) */
    var DEL = 1.25, LL = TAU, TH = 2 / LL, EPS = 0.03 * LL;
    var TMAX = 2.25 * LL, SPEED = LL / 3.8, HOLD = 1.6, OMAX = 9, NT = 520, FLOOR = 6;
    var G2D = Math.exp(lgRe(2 * DEL, 0)), GD = Math.exp(lgRe(DEL, 0));
    var cache = {}, cur = null, tp = 0, hold = 0, L = {};
    function key() { return S.size + '-' + S.temp + '-' + S.contact; }

    /* |G(t)| at the contact (point) or at zero momentum (everywhere), with t -> t - i eps */
    function lineCold(t, pt) { return Math.pow(EPS * EPS + t * t, -(pt ? DEL : DEL - 0.5)); }
    function ringPoint(t) { var a = Math.sinh(Math.PI * EPS / LL), b = Math.sin(Math.PI * t / LL); return Math.pow(a * a + b * b, -DEL); }
    function ringAll(t) {
      var re = 0, im = 0, w = 1, k = TAU / LL;
      for (var r = 0; r < 300; r++) {
        if (r) w *= Math.pow((DEL + r - 1) / r, 2);
        var om = k * (DEL + 2 * r), amp = w * Math.exp(-om * EPS);
        re += amp * Math.cos(om * t); im -= amp * Math.sin(om * t);
        if (amp < 1e-12 && r > 8) break;
      }
      return Math.hypot(re, im);
    }
    function hotPoint(t) { var a = Math.sin(Math.PI * TH * EPS), b = Math.sinh(Math.PI * TH * t); return Math.pow(a * a + b * b, -DEL); }
    function hotAll(t) {
      /* integrate [sinh(a(x - t~)) sinh(a(x + t~))]^(-DEL) over x, t~ = t - i eps */
      var a = Math.PI * TH, c2 = Math.cosh(2 * a * t) * Math.cos(2 * a * EPS), s2 = Math.sinh(2 * a * t) * Math.sin(2 * a * EPS) / 2;
      var re = 0, im = 0, X = t + 9, n = 1400, dx = 2 * X / n;
      for (var i = 0; i <= n; i++) {
        var x = -X + i * dx, pr = (Math.cosh(2 * a * x) - c2) / 2;
        var mod = Math.pow(pr * pr + s2 * s2, -DEL / 2), th = -DEL * Math.atan2(s2, pr);
        re += mod * Math.cos(th); im += mod * Math.sin(th);
      }
      return Math.hypot(re, im) * dx;
    }
    function echoAt(t) {
      var pt = S.contact === 'point';
      if (S.temp === 'hot') return pt ? hotPoint(t) : hotAll(t); /* a hot ring holds a black hole: its echoes are ~1e-8, invisible */
      if (S.size === 'ring') return pt ? ringPoint(t) : ringAll(t);
      return lineCold(t, pt);
    }
    function build() {
      var k = (S.temp === 'hot' ? 'any' : S.size) + S.temp + S.contact;
      if (!cache[k]) {
        var e = new Float64Array(NT + 1), i;
        for (i = 0; i <= NT; i++) e[i] = echoAt(TMAX * i / NT);
        var e0 = e[0];
        for (i = 0; i <= NT; i++) e[i] = Math.max(1e-9, e[i] / e0);
        cache[k] = e;
      }
      cur = cache[k];
    }
    function echo(t) {
      var x = clamp01(t / TMAX) * NT, i = Math.min(NT - 1, Math.floor(x)), u = x - i;
      return cur[i] * (1 - u) + cur[i + 1] * u;
    }
    function loud(v) { return clamp01((Math.log(v) / Math.LN10 + FLOOR) / FLOOR); }

    /* spectral density, normalized so that every bath has the same high-frequency law */
    function refJ(w) { return S.contact === 'point' ? Math.pow(w, 2 * DEL - 1) / G2D : Math.pow(w / 2, 2 * DEL - 2) / (2 * GD * GD); }
    function hotJ(w) {
      if (w <= 0) return 0;
      var ls = w / (2 * TH) + Math.log(1 - Math.exp(-w / TH)) - Math.LN2;
      if (S.contact === 'point') return Math.exp(ls + 2 * lgRe(DEL, w / (TAU * TH))) * Math.pow(TAU * TH, 2 * DEL - 1) / (Math.PI * G2D);
      return Math.exp(ls + 4 * lgRe(DEL / 2, w / (2 * TAU * TH))) * Math.pow(TAU * TH, 2 * DEL - 2) / (4 * Math.PI * Math.PI * GD * GD);
    }
    function comb() {
      var out = [], w = 1, r;
      if (S.contact === 'point') {
        for (r = 0; DEL + r <= OMAX; r++) { if (r) w *= (2 * DEL + r - 1) / r; out.push([DEL + r, w]); }
      } else {
        for (r = 0; DEL + 2 * r <= OMAX; r++) { if (r) w *= Math.pow((DEL + r - 1) / r, 2); out.push([DEL + 2 * r, w / 2]); }
      }
      return out;
    }

    function lay(f) {
      if (f.w >= 640) {
        var pw = Math.min(f.w * 0.4, f.h * 1.12);
        L.pic = { x0: 0, x1: pw, y0: 0, y1: f.h };
        var x0 = pw + 66;
        L.e = { x0: x0, x1: f.w - 14, y0: 26, y1: f.h * 0.5 - 26 };
        L.j = { x0: x0, x1: f.w - 14, y0: f.h * 0.5 + 30, y1: f.h - 30 };
      } else {
        var ph = f.h * 0.42;
        L.pic = { x0: 0, x1: f.w, y0: 0, y1: ph };
        var mid = ph + (f.h - ph) / 2;
        L.e = { x0: 52, x1: f.w - 10, y0: ph + 40, y1: mid - 20 };
        L.j = { x0: 52, x1: f.w - 10, y0: mid + 30, y1: f.h - 30 };
      }
    }
    /* a geodesic of the Poincare disk between boundary angles bis +- h */
    function geodesic(ctx, cx, cy, R, bis, h, color, width) {
      ctx.beginPath();
      if (h > Math.PI / 2 - 0.004) {
        var px = -Math.sin(bis), py = Math.cos(bis);
        ctx.moveTo(cx + R * px, cy + R * py); ctx.lineTo(cx - R * px, cy - R * py);
      } else {
        var d = R / Math.cos(h), r = R * Math.tan(h), ox = cx + d * Math.cos(bis), oy = cy + d * Math.sin(bis);
        var span = Math.PI / 2 - h;
        ctx.arc(ox, oy, r, bis + Math.PI - span, bis + Math.PI + span);
      }
      ctx.lineWidth = width; ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
    }
    function systemDot(ctx, x, y, e) {
      glow(ctx, x, y, 9, C.warm, 0.85 * Math.pow(loud(e), 3));
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, TAU); ctx.fillStyle = C.warm; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = C.surface; ctx.stroke();
    }
    function drawRing(ctx, b, hot, pt, e) {
      var R = Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2 - 32, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2 + 4;
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      g.addColorStop(0, rgba(C.accent, 0.02)); g.addColorStop(1, rgba(C.accent, 0.11));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      var th0 = -Math.PI / 2, tHit = Math.PI / 2 - 2 * Math.atan(0.3);
      var a = hot ? (tp < tHit ? 1 : Math.exp(-1.6 * (tp - tHit))) : 0.95;
      if (pt) {
        var sep = (2 * tp) % TAU, h = sep <= Math.PI ? sep / 2 : (TAU - sep) / 2, bis = sep <= Math.PI ? th0 : th0 + Math.PI;
        if (a > 0.02 && h > 0.03) geodesic(ctx, cx, cy, R, bis, h, rgba(C.accent, a), 2.6);
      } else if (a > 0.02) {
        var u = tp % Math.PI, rr = R * Math.tan(Math.abs(Math.PI / 2 - u) / 2);
        if (!hot || u < Math.PI / 2) { ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, rr), 0, TAU); ctx.lineWidth = 2.6; ctx.strokeStyle = rgba(C.accent, a); ctx.stroke(); }
      }
      if (hot) blackHoleDisk(ctx, cx, cy, R * 0.3);
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
      ctx.lineWidth = pt ? 2 : 4; ctx.strokeStyle = pt ? C['ink-2'] : rgba(C.warm, 0.35 + 0.65 * Math.pow(loud(e), 2)); ctx.stroke();
      if (pt) {
        [1, -1].forEach(function (sg) { var q = th0 + sg * tp; glow(ctx, cx + R * Math.cos(q), cy + R * Math.sin(q), 3.6, C.accent, a); });
        systemDot(ctx, cx, cy - R, e);
      }
      if (hot) label(ctx, 'a hot ring: black hole inside', cx, cy + R + 22, fSans(13), C['ink-2'], 'center', 'middle');
      else runs(ctx, [['a ring of length ', fSans(13)], ['L', fIt(15)]], cx, cy + R + 27, C['ink-2'], 'center');
    }
    function drawHalf(ctx, b, hot, pt, e) {
      var top = b.y0 + 34, bottom = b.y1 - 30, cx = (b.x0 + b.x1) / 2, x0 = b.x0 + 8, x1 = b.x1 - 8;
      var sc = (x1 - x0) / 2 / Math.PI, zh = hot ? top + (bottom - top) * 0.58 : bottom + 40;
      var g = ctx.createLinearGradient(0, top, 0, bottom);
      g.addColorStop(0, rgba(C.accent, 0.12)); g.addColorStop(1, rgba(C.accent, 0.02));
      ctx.fillStyle = g; ctx.fillRect(x0, top, x1 - x0, bottom - top);
      var tHit = (zh - top) / sc, a = hot ? (tp < tHit ? 1 : Math.exp(-1.6 * (tp - tHit))) : 1 / (1 + 0.22 * tp);
      ctx.save(); ctx.beginPath(); ctx.rect(x0, top, x1 - x0, bottom - top); ctx.clip();
      if (a > 0.02) {
        ctx.lineWidth = 2.6; ctx.strokeStyle = rgba(C.accent, a); ctx.beginPath();
        if (pt) ctx.arc(cx, top, Math.max(1, tp * sc), 0, Math.PI);
        else { ctx.moveTo(x0, top + tp * sc); ctx.lineTo(x1, top + tp * sc); }
        ctx.stroke();
      }
      if (hot) {
        var hg = ctx.createLinearGradient(0, zh - 26, 0, zh + 10);
        hg.addColorStop(0, rgba(C.warm, 0)); hg.addColorStop(1, rgba(C.warm, 0.35));
        ctx.fillStyle = hg; ctx.fillRect(x0, zh - 26, x1 - x0, 36);
        ctx.fillStyle = C.horizon; ctx.fillRect(x0, zh, x1 - x0, bottom - zh + 2);
        hline(ctx, x0, x1, zh, C.warm);
      }
      ctx.restore();
      ctx.lineWidth = pt ? 2 : 4; ctx.strokeStyle = pt ? C['ink-2'] : rgba(C.warm, 0.35 + 0.65 * Math.pow(loud(e), 2));
      ctx.beginPath(); ctx.moveTo(x0, top); ctx.lineTo(x1, top); ctx.stroke();
      if (pt) {
        [1, -1].forEach(function (sg) { var x = cx + sg * tp * sc; if (x > x0 && x < x1) glow(ctx, x, top, 3.6, C.accent, a); });
        systemDot(ctx, cx, top, e);
      }
      label(ctx, hot ? 'a hot line: horizon below' : 'an infinite line', cx, bottom + 18, fSans(13), C['ink-2'], 'center', 'middle');
      if (hot) label(ctx, 'horizon', x1 - 6, zh - 8, fSans(12), C['warm-ink'], 'right', 'bottom');
    }
    function drawEcho(ctx) {
      var b = L.e;
      var X = function (t) { return b.x0 + (b.x1 - b.x0) * t / TMAX; };
      var Y = function (v) { return b.y0 + (b.y1 - b.y0) * (1 - loud(v)); };
      [1, 1e-3, 1e-6].forEach(function (v) { hline(ctx, b.x0, b.x1, Y(v), C.rule); });
      frame(ctx, b);
      label(ctx, '1', b.x0 - 8, Y(1), fMono(11), C.muted, 'right', 'middle');
      ctx.textBaseline = 'middle';
      sup(ctx, '10', '−3', b.x0 - 8, Y(1e-3) + 4, C.muted, 'right');
      sup(ctx, '10', '−6', b.x0 - 8, Y(1e-6) + 4, C.muted, 'right');
      [1, 2].forEach(function (k) {
        ctx.strokeStyle = C.muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(k * LL) + 0.5, b.y1); ctx.lineTo(X(k * LL) + 0.5, b.y1 + 4); ctx.stroke();
        runs(ctx, [[k === 1 ? '' : '2', fRm(14)], ['L', fIt(14)]], X(k * LL), b.y1 + 19, C['ink-2'], 'center');
      });
      label(ctx, 'echo at the contact', b.x0 + 2, b.y0 - 10, fSans(13), C.ink, 'left', 'bottom');
      label(ctx, 'time \u2192', X(0.5 * LL), b.y1 + 19, fSans(12.5), C['ink-2'], 'center', 'alphabetic');
      ctx.save(); ctx.beginPath(); ctx.rect(b.x0, b.y0 - 3, b.x1 - b.x0, b.y1 - b.y0 + 1); ctx.clip();
      var n = 420, i, t;
      ctx.beginPath();
      for (i = 0; i <= n; i++) { t = TMAX * i / n; if (i) ctx.lineTo(X(t), Y(echo(t))); else ctx.moveTo(X(t), Y(echo(t))); }
      ctx.lineWidth = 1.4; ctx.strokeStyle = rgba(C.accent, 0.25); ctx.stroke();
      ctx.beginPath();
      var nn = Math.max(1, Math.round(n * tp / TMAX));
      for (i = 0; i <= nn; i++) { t = Math.min(tp, TMAX * i / n); if (i) ctx.lineTo(X(t), Y(echo(t))); else ctx.moveTo(X(t), Y(echo(t))); }
      ctx.lineWidth = 2.2; ctx.strokeStyle = C.accent; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.restore();
      if (loud(echo(tp)) > 0.004) { ctx.beginPath(); ctx.arc(X(tp), Y(echo(tp)), 4, 0, TAU); ctx.fillStyle = C.accent; ctx.fill(); }
      else label(ctx, 'silence', X(tp), b.y1 - 6, fSans(12), C.muted, 'center', 'bottom');
    }
    function drawJ(ctx) {
      var b = L.j, ring = S.size === 'ring', hot = S.temp === 'hot', pt = S.contact === 'point';
      var fn = hot ? hotJ : refJ, i, w, n = 240, ymax = refJ(OMAX);
      for (i = 1; i <= n; i++) ymax = Math.max(ymax, fn(OMAX * i / n));
      ymax *= 1.15;
      var X = function (w) { return b.x0 + (b.x1 - b.x0) * w / OMAX; };
      var Y = function (v) { return b.y1 - (b.y1 - b.y0) * v / ymax; };
      frame(ctx, b);
      label(ctx, 'what the bath can absorb, J(ω)', b.x0 + 2, b.y0 - 10, fSans(13), C.ink, 'left', 'bottom');
      runs(ctx, [['frequency ', fSans(12.5)], ['ω', fIt(15)]], b.x1, b.y1 + 19, C['ink-2'], 'right');
      if (ring && !hot) {
        curve(ctx, refJ, X, Y, 0.02, OMAX, 120, C.muted, [5, 4], 1.3);
        comb().forEach(function (c) {
          var x = Math.round(X(c[0])) + 0.5;
          ctx.strokeStyle = C.accent; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(x, b.y1); ctx.lineTo(x, Y(c[1])); ctx.stroke();
          ctx.beginPath(); ctx.arc(x, Y(c[1]), 3.4, 0, TAU); ctx.fillStyle = C.accent; ctx.fill();
        });
        var gy = b.y1 - 12, gx1 = X(DEL) - 5;
        ctx.strokeStyle = C['warm-ink']; ctx.lineWidth = 1.3; ctx.beginPath();
        ctx.moveTo(X(0) + 3, gy - 4); ctx.lineTo(X(0) + 3, gy + 4); ctx.moveTo(X(0) + 3, gy); ctx.lineTo(gx1, gy); ctx.moveTo(gx1, gy - 4); ctx.lineTo(gx1, gy + 4); ctx.stroke();
        label(ctx, 'gap', (X(0) + gx1) / 2, gy - 6, fSans(12), C['warm-ink'], 'center', 'bottom');
      } else {
        ctx.beginPath(); ctx.moveTo(X(0), Y(0));
        for (i = 1; i <= n; i++) { w = OMAX * i / n; ctx.lineTo(X(w), Y(fn(w))); }
        ctx.lineTo(X(OMAX), Y(0)); ctx.closePath(); ctx.fillStyle = rgba(C.accent, 0.13); ctx.fill();
        if (hot) curve(ctx, refJ, X, Y, 0.02, OMAX, 120, C.muted, [5, 4], 1.3);
        curve(ctx, fn, X, Y, 0.0001, OMAX, n, C.accent, null, 2.2);
        if (hot) label(ctx, 'hot: starts out \u221d \u03c9', X(0) + 10, b.y0 + 2, fSans(12), C['warm-ink'], 'left', 'top');
      }
      var wa = OMAX * 0.6, ex = X(wa) - 10, ey = Y(refJ(wa)) - 14;
      runs(ctx, [['∝ ω', fIt(15)], [pt ? '2Δ−1' : '2Δ−2', fIt(11), -7]], ex, ey, C['accent-ink'], 'right');
    }
    function draw(f, ctx) {
      lay(f);
      var hot = S.temp === 'hot', pt = S.contact === 'point', e = echo(tp);
      if (S.size === 'ring') drawRing(ctx, L.pic, hot, pt, e); else drawHalf(ctx, L.pic, hot, pt, e);
      drawEcho(ctx); drawJ(ctx);
    }
    function step(f, dt) {
      if (tp >= TMAX) { hold += dt; if (hold > HOLD) { hold = 0; tp = 0; } }
      else tp = Math.min(TMAX, tp + dt * SPEED);
    }
    build();
    tp = 0.32 * LL;
    var fig = Figure(el, { draw: draw, step: step });
    swap(el, key());
    segs(el, S, function () { build(); tp = 0; hold = 0; swap(el, key()); fig.redraw(); });
  })();

  /* =====================================================================
     5. Closed, flat or open: how curvature changes particle production.
        Curvature factor E = (particles made)_curved / (particles made)_flat at equal comoving k, from the
        CGPP closed/open draft (Starobinsky inflation, minimally coupled spectator). E depends only on kR
        (closed: kR = n + 1, open: kR = p), so |Omega_K| just slides it: x = k/(a0 H0) = kR sqrt|Omega_K|.
        Table: 9 masses m/H_inf; closed E - 1 for n = 1..20, open E (Euclidean 'oe', conformal 'oc') on a
        log grid of p; beyond the table E - 1 = +-a/(kR)^2. 'e0' is the n = 0 (homogeneous) mode.
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-curv');
    if (!el) return;
    var CD = {"m":[0.00489,0.0489,0.147,0.245,0.342,0.489,0.587,0.734,0.978],"pl0":-4.605170185988091,"pl1":4.605170185988092,"np":41,"nn":20,"M":[{"c":[0.3335,0.125,0.06669,0.04168,0.02858,0.02084,0.01588,0.0125,0.0101,0.008336,0.006995,0.005954,0.00513,0.004466,0.003923,0.003473,0.003097,0.002779,0.002507,0.002274],"oe":[0.003178,0.004002,0.00504,0.006347,0.007996,0.01007,0.0127,0.01602,0.02024,0.02562,0.03251,0.04145,0.05317,0.06883,0.09015,0.1197,0.1612,0.2187,0.2957,0.3921,0.5018,0.6135,0.7152,0.7992,0.8632,0.9091,0.9406,0.9617,0.9755,0.9844,0.9901,0.9937,0.996,0.9975,0.9984,0.999,0.9994,0.9996,0.9997,0.9998,0.9999],"oc":[9.982e-05,0.0001582,0.0002507,0.0003974,0.0006297,0.0009977,0.00158,0.002503,0.003961,0.006263,0.009891,0.01559,0.02448,0.03826,0.05931,0.09086,0.1367,0.2007,0.2846,0.3868,0.4999,0.613,0.7152,0.7992,0.8632,0.9091,0.9406,0.9617,0.9755,0.9844,0.9901,0.9937,0.996,0.9975,0.9984,0.999,0.9994,0.9996,0.9997,0.9998,0.9999],"a":1.0,"e0":62800.0},{"c":[0.3326,0.1248,0.06654,0.04159,0.02852,0.0208,0.01585,0.01248,0.01008,0.008319,0.006981,0.005942,0.005119,0.004457,0.003915,0.003466,0.003091,0.002773,0.002502,0.002269],"oe":[0.003189,0.004023,0.005072,0.006391,0.008052,0.01014,0.01279,0.01613,0.02037,0.02576,0.03269,0.04165,0.05341,0.0691,0.09047,0.1201,0.1616,0.2192,0.2962,0.3926,0.5023,0.614,0.7157,0.7995,0.8634,0.9092,0.9407,0.9618,0.9755,0.9844,0.9901,0.9937,0.996,0.9975,0.9984,0.999,0.9994,0.9996,0.9997,0.9998,0.9999],"oc":[0.0001008,0.0001597,0.000253,0.0004007,0.0006347,0.001005,0.001592,0.002519,0.003985,0.0063,0.009944,0.01566,0.02459,0.03841,0.05952,0.09114,0.1371,0.2011,0.2852,0.3873,0.5005,0.6136,0.7156,0.7995,0.8634,0.9092,0.9407,0.9618,0.9755,0.9844,0.9901,0.9937,0.996,0.9975,0.9984,0.999,0.9994,0.9996,0.9997,0.9998,0.9999],"a":0.9983,"e0":627.0},{"c":[0.3268,0.1229,0.06559,0.04101,0.02813,0.02051,0.01563,0.01231,0.009946,0.008206,0.006886,0.005862,0.00505,0.004396,0.003862,0.003419,0.003049,0.002736,0.002468,0.002238],"oe":[0.002251,0.003232,0.004463,0.005979,0.007839,0.01013,0.01296,0.01649,0.02092,0.02652,0.03364,0.04283,0.05483,0.07079,0.09247,0.1225,0.1643,0.2223,0.2997,0.3964,0.5061,0.6174,0.7185,0.8017,0.865,0.9104,0.9415,0.9623,0.9759,0.9846,0.9902,0.9938,0.9961,0.9975,0.9984,0.999,0.9994,0.9996,0.9998,0.9998,0.9999],"oc":[0.0001073,0.0001695,0.0002677,0.0004229,0.0006679,0.001055,0.001665,0.002628,0.004146,0.006535,0.01029,0.01616,0.02529,0.0394,0.06088,0.09296,0.1395,0.204,0.2886,0.391,0.5042,0.617,0.7185,0.8017,0.865,0.9104,0.9415,0.9623,0.9759,0.9846,0.9902,0.9938,0.9961,0.9975,0.9984,0.999,0.9994,0.9996,0.9998,0.9998,0.9999],"a":0.9845,"e0":69.7},{"c":[0.3149,0.1191,0.06364,0.03982,0.02732,0.01992,0.01518,0.01196,0.009664,0.007973,0.006691,0.005696,0.004907,0.004272,0.003753,0.003323,0.002963,0.002658,0.002399,0.002175],"oe":[0.0007755,0.001373,0.002331,0.003764,0.005769,0.008411,0.01175,0.01588,0.02094,0.02717,0.03494,0.04477,0.05743,0.07409,0.09651,0.1273,0.1701,0.229,0.3072,0.4043,0.5139,0.6245,0.7245,0.8063,0.8684,0.9127,0.9431,0.9633,0.9765,0.9851,0.9905,0.994,0.9962,0.9976,0.9985,0.999,0.9994,0.9996,0.9998,0.9998,0.9999],"oc":[0.0001223,0.0001921,0.0003016,0.0004735,0.0007434,0.001167,0.001831,0.002873,0.004505,0.007058,0.01104,0.01724,0.02683,0.04155,0.06383,0.09689,0.1445,0.2103,0.2958,0.3989,0.512,0.6241,0.7244,0.8063,0.8684,0.9127,0.9431,0.9633,0.9765,0.9851,0.9905,0.994,0.9962,0.9976,0.9985,0.999,0.9994,0.9996,0.9998,0.9998,0.9999],"a":0.9571,"e0":25.1},{"c":[0.2979,0.1135,0.06079,0.03807,0.02613,0.01906,0.01453,0.01145,0.009251,0.007633,0.006406,0.005453,0.004698,0.00409,0.003593,0.003182,0.002837,0.002545,0.002297,0.002083],"oe":[0.0002854,0.0005402,0.001005,0.001822,0.003193,0.005362,0.008568,0.013,0.01879,0.02607,0.03506,0.04619,0.06019,0.0782,0.102,0.1343,0.1785,0.2389,0.3184,0.4162,0.5256,0.6351,0.7333,0.8131,0.8733,0.9161,0.9454,0.9648,0.9775,0.9857,0.9909,0.9943,0.9964,0.9977,0.9986,0.9991,0.9994,0.9996,0.9998,0.9999,0.9999],"oc":[0.0001488,0.0002315,0.0003602,0.0005605,0.0008721,0.001357,0.00211,0.003281,0.005099,0.007917,0.01228,0.019,0.0293,0.04497,0.06847,0.103,0.1524,0.2199,0.3069,0.4108,0.5237,0.6347,0.7332,0.8131,0.8733,0.9161,0.9454,0.9648,0.9775,0.9857,0.9909,0.9943,0.9964,0.9977,0.9986,0.9991,0.9994,0.9996,0.9998,0.9999,0.9999],"a":0.9166,"e0":12.8},{"c":[0.2638,0.1021,0.05493,0.03446,0.02368,0.01729,0.01318,0.01039,0.008396,0.006928,0.005815,0.004951,0.004266,0.003714,0.003263,0.002889,0.002576,0.002311,0.002086,0.001891],"oe":[0.000108,0.0002059,0.0003904,0.0007351,0.001368,0.002506,0.004483,0.007765,0.01292,0.02049,0.03093,0.04458,0.06187,0.08364,0.1114,0.1478,0.1961,0.2603,0.3429,0.4423,0.5512,0.658,0.7521,0.8275,0.8836,0.9232,0.9501,0.9679,0.9795,0.987,0.9917,0.9948,0.9967,0.9979,0.9987,0.9992,0.9995,0.9997,0.9998,0.9999,0.9999],"oc":[0.0002264,0.0003456,0.0005275,0.0008051,0.001229,0.001875,0.00286,0.004361,0.006647,0.01012,0.0154,0.02337,0.03536,0.05324,0.07954,0.1175,0.1706,0.2418,0.3318,0.4371,0.5494,0.6576,0.752,0.8275,0.8836,0.9232,0.9501,0.9679,0.9795,0.987,0.9917,0.9948,0.9967,0.9979,0.9987,0.9992,0.9995,0.9997,0.9998,0.9999,0.9999],"a":0.8323,"e0":6.3},{"c":[0.2364,0.09265,0.05005,0.03145,0.02163,0.0158,0.01205,0.009496,0.007678,0.006337,0.005319,0.004529,0.003902,0.003398,0.002985,0.002643,0.002357,0.002115,0.001908,0.001731],"oe":[7.641e-05,0.0001437,0.0002697,0.0005044,0.0009381,0.00173,0.003151,0.005634,0.009816,0.01653,0.02668,0.0411,0.06047,0.08549,0.1173,0.1581,0.211,0.2793,0.3651,0.4659,0.5742,0.6784,0.7686,0.84,0.8925,0.9293,0.9542,0.9706,0.9812,0.9881,0.9924,0.9952,0.997,0.9981,0.9988,0.9992,0.9995,0.9997,0.9998,0.9999,0.9999],"oc":[0.0003298,0.0004946,0.0007419,0.001113,0.001668,0.002502,0.003751,0.005621,0.008419,0.0126,0.01883,0.0281,0.04178,0.06183,0.09082,0.1319,0.1884,0.2628,0.3552,0.4614,0.5726,0.678,0.7686,0.84,0.8925,0.9293,0.9542,0.9706,0.9812,0.9881,0.9924,0.9952,0.997,0.9981,0.9988,0.9992,0.9995,0.9997,0.9998,0.9999,0.9999],"a":0.7618,"e0":4.39},{"c":[0.1907,0.07642,0.04156,0.02619,0.01804,0.01319,0.01007,0.007936,0.006418,0.005298,0.004448,0.003787,0.003264,0.002842,0.002497,0.002211,0.001972,0.001769,0.001597,0.001448],"oe":[6.549e-05,0.0001194,0.0002177,0.0003962,0.0007196,0.001303,0.002346,0.004192,0.007404,0.01285,0.02179,0.03578,0.05655,0.08564,0.1244,0.1743,0.2373,0.3151,0.4078,0.5117,0.6181,0.7166,0.7991,0.8626,0.9085,0.9402,0.9614,0.9753,0.9842,0.99,0.9937,0.996,0.9975,0.9984,0.999,0.9994,0.9996,0.9997,0.9998,0.9999,0.9999],"oc":[0.0006705,0.0009729,0.001412,0.002048,0.002971,0.004309,0.006249,0.009059,0.01313,0.01901,0.02749,0.03967,0.05709,0.08177,0.1163,0.1636,0.2265,0.3065,0.4026,0.5092,0.6173,0.7164,0.799,0.8626,0.9085,0.9402,0.9614,0.9753,0.9842,0.99,0.9937,0.996,0.9975,0.9984,0.999,0.9994,0.9996,0.9997,0.9998,0.9999,0.9999],"a":0.6376,"e0":2.85},{"c":[0.1102,0.04605,0.02537,0.01609,0.01111,0.00814,0.00622,0.004908,0.003972,0.00328,0.002755,0.002346,0.002022,0.001761,0.001548,0.001371,0.001222,0.001097,0.0009898,0.0008977],"oe":[0.0001333,0.000225,0.0003797,0.0006404,0.00108,0.001818,0.003058,0.005134,0.008591,0.0143,0.02363,0.03861,0.06202,0.09734,0.1481,0.2169,0.3038,0.4054,0.5149,0.6232,0.7211,0.8024,0.8649,0.91,0.9412,0.962,0.9757,0.9845,0.9902,0.9938,0.9961,0.9975,0.9984,0.999,0.9994,0.9996,0.9998,0.9998,0.9999,0.9999,1.0],"oc":[0.003507,0.004702,0.006305,0.008454,0.01133,0.01519,0.02036,0.02729,0.03655,0.04892,0.0654,0.08729,0.1162,0.154,0.2029,0.2647,0.3405,0.4296,0.5281,0.6288,0.7229,0.8028,0.8649,0.91,0.9412,0.962,0.9757,0.9845,0.9902,0.9938,0.9961,0.9975,0.9984,0.999,0.9994,0.9996,0.9998,0.9998,0.9999,0.9999,1.0],"a":0.3955,"e0":1.67}]};
    var sK = el.querySelector('#curv-K'), sM = el.querySelector('#curv-m');
    var out = {};
    el.querySelectorAll('[data-out]').forEach(function (n) { out[n.getAttribute('data-out')] = n; });
    var S = { shape: 'closed' }, VAL = { closed: -1, flat: 0, open: 1 }, ORDER = ['closed', 'flat', 'open', 'flat'];
    var s = -1, auto = true, clock = 0, oi = 0, L = {};
    var lok = +sK.value, lm = +sM.value, aC = 1, aO = 0.25;
    var XL = -2.3, XR = 1.7, YT = 1.75;
    var LM = CD.m.map(function (v) { return Math.log10(v); });
    function mw() {
      var i = 0;
      while (i < LM.length - 2 && lm > LM[i + 1]) i++;
      return [i, clamp01((lm - LM[i]) / (LM[i + 1] - LM[i]))];
    }
    function byMass(fn) { var w = mw(); return fn(CD.M[w[0]]) * (1 - w[1]) + fn(CD.M[w[0] + 1]) * w[1]; }
    function Ec(n) { return byMass(function (t) { return n <= CD.nn ? 1 + t.c[n - 1] : 1 + t.a / ((n + 1) * (n + 1)); }); }
    function Eo(p, key) {
      return byMass(function (t) {
        var lp = Math.log(p);
        if (lp >= CD.pl1) return 1 - t.a / (p * p);
        var u = Math.max(0, (lp - CD.pl0) / (CD.pl1 - CD.pl0) * (CD.np - 1)), k = Math.min(CD.np - 2, Math.floor(u)), f = u - k;
        var a = Math.log(t[key][k]), b = Math.log(t[key][k + 1]);
        return Math.exp(a + (b - a) * f);
      });
    }
    function E0() { var w = mw(); return Math.exp(Math.log(CD.M[w[0]].e0) * (1 - w[1]) + Math.log(CD.M[w[0] + 1].e0) * w[1]); }
    function rootK() { return Math.pow(10, lok / 2); }
    function fmtE0(v) { return v >= 1000 ? Math.round(v / 1000).toLocaleString('en-US') + ',000' : v >= 10 ? String(Math.round(v)) : v.toFixed(1); }
    function readout() {
      var ok = Math.pow(10, lok), m = Math.pow(10, lm);
      out.ok.textContent = String(+ok.toPrecision(2));
      out.R.textContent = String(Math.round(1 / rootK()));
      out.m.textContent = m < 0.1 ? m.toFixed(3) : m.toFixed(2);
      var p = 1 / rootK(), vis = S.shape === 'closed' ? Ec(Math.max(1, Math.round(p) - 1)) - 1 : S.shape === 'open' ? Eo(p, 'oe') - 1 : 0;
      out.vis.textContent = (vis >= 0 ? '+' : '−') + Math.abs(vis * 100).toFixed(vis === 0 ? 0 : Math.abs(vis) < 0.001 ? 3 : 2) + '%';
      out.big.textContent = S.shape === 'closed' ? '×' + Ec(1).toFixed(2) + ' at n = 1' : S.shape === 'open' ? '×' + Eo(1, 'oe').toFixed(2) + ' at kR = 1' : 'none';
    }
    function lay(f) {
      if (f.w >= 640) {
        var pw = Math.min(f.w * 0.33, f.h * 1.0);
        L.cx = pw / 2; L.cy = f.h / 2 - 6; L.R = Math.min(pw * 0.4, f.h * 0.37);
        L.b = { x0: pw + 62, x1: f.w - 16, y0: 34, y1: f.h - 44 };
        L.wide = true;
      } else {
        L.cx = f.w / 2; L.cy = f.h * 0.18; L.R = Math.min(f.w * 0.27, f.h * 0.13);
        L.b = { x0: 40, x1: f.w - 12, y0: f.h * 0.47, y1: f.h - 42 };
        L.wide = false;
      }
    }
    function shapePoint(r, ph) {
      var x = r * Math.cos(ph), y = r * Math.sin(ph), z = 0;
      if (s < -0.002) {
        var k = Math.PI * 0.985 * (-s), rr = Math.sin(k * r) / k;
        x = rr * Math.cos(ph); y = rr * Math.sin(ph); z = -(1 - Math.cos(k * r)) / k;
      } else if (s > 0.002) z = 0.62 * s * (x * x - y * y);
      return [x, y, z];
    }
    function drawShape(f, ctx) {
      var ext = 1, zc = 0;
      if (s < -0.002) {
        var k = Math.PI * 0.985 * (-s), hor = k >= Math.PI / 2 ? 1 / k : Math.sin(k) / k, ver = (1 - Math.cos(k)) / k;
        ext = Math.max(hor, ver / 2); zc = -ver / 2;
      }
      var sc = L.R / ext, yaw = f.t * 0.22, el2 = 0.5, se = Math.sin(el2), ce = Math.cos(el2);
      function proj(p) {
        var x = p[0] * Math.cos(yaw) - p[1] * Math.sin(yaw), y = p[0] * Math.sin(yaw) + p[1] * Math.cos(yaw), z = p[2] - zc;
        return [L.cx + sc * x, L.cy - sc * (y * se + z * ce), (y * ce - z * se) / ext];
      }
      function poly(pts) {
        for (var i = 1; i < pts.length; i++) {
          var a = pts[i - 1], b = pts[i], d = (a[2] + b[2]) / 2;
          ctx.strokeStyle = rgba(C.accent, 0.2 + 0.7 * clamp01(0.5 - d * 0.5));
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
      }
      ctx.lineWidth = 1.3;
      var i, j, pts;
      for (j = 1; j <= 7; j++) {
        pts = [];
        for (i = 0; i <= 64; i++) pts.push(proj(shapePoint(j / 7, TAU * i / 64)));
        poly(pts);
      }
      for (i = 0; i < 16; i++) {
        pts = [];
        for (j = 0; j <= 28; j++) pts.push(proj(shapePoint(j / 28, TAU * i / 16)));
        poly(pts);
      }
      /* what we can see: a patch one Hubble radius across, to scale (angle sqrt|Omega_K| on the curvature radius) */
      var o = proj(shapePoint(0, 0)), rx = Math.max(1.8, L.R * rootK()), ry = rx * se;
      glow(ctx, o[0], o[1], rx + 3, C.warm, 0.55);
      ctx.beginPath(); ctx.ellipse(o[0], o[1], rx, ry, 0, 0, TAU); ctx.fillStyle = C.warm; ctx.fill();
      var lx = o[0] + (L.wide ? 34 : 40), ly = o[1] - (L.wide ? 26 : 18);
      ctx.strokeStyle = C['warm-ink']; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(o[0] + rx + 2, o[1] - 2); ctx.lineTo(lx - 3, ly + 3); ctx.stroke();
      ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = C.surface; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      ctx.font = fSans(12); ctx.strokeText('all we can see', lx, ly);
      ctx.font = fSans(11); ctx.strokeText('(to scale)', lx, ly + 14);
      label(ctx, 'all we can see', lx, ly, fSans(12), C['warm-ink'], 'left', 'bottom');
      label(ctx, '(to scale)', lx, ly + 14, fSans(11), C.muted, 'left', 'bottom');
      var name = { closed: 'closed (a sphere)', flat: 'flat', open: 'open (a saddle)' }[S.shape];
      label(ctx, name, L.cx, L.cy + L.R + (L.wide ? 30 : 22), fSans(13.5), C.ink, 'center', 'middle');
      if (L.wide) label(ctx, '2D cartoon of 3D space', L.cx, L.cy + L.R + 48, fSans(11.5), C.muted, 'center', 'middle');
    }
    function drawPlot(f, ctx) {
      var b = L.b, rk = rootK();
      var X = function (lx) { return b.x0 + (b.x1 - b.x0) * (lx - XL) / (XR - XL); };
      var Y = function (v) { return b.y1 - (b.y1 - b.y0) * Math.min(v, YT + 0.1) / YT; };
      /* bigger than our Hubble radius */
      var xh = X(0);
      ctx.fillStyle = rgba(C.ink, 0.045); ctx.fillRect(b.x0, b.y0, xh - b.x0, b.y1 - b.y0);
      ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = C.muted; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(xh) + 0.5, b.y0); ctx.lineTo(Math.round(xh) + 0.5, b.y1); ctx.stroke(); ctx.restore();
      label(ctx, L.wide ? 'too big to see' : 'too big', xh - 6, b.y1 - 8, fSans(12), C.muted, 'right', 'bottom');
      label(ctx, L.wide ? 'what we can see →' : 'visible →', xh + 6, b.y1 - 8, fSans(12), C.muted, 'left', 'bottom');
      [0.5, 1, 1.5].forEach(function (v) { label(ctx, v.toFixed(1), b.x0 - 7, Y(v), fMono(11), C.muted, 'right', 'middle'); });
      label(ctx, '0', b.x0 - 7, Y(0), fMono(11), C.muted, 'right', 'middle');
      frame(ctx, b);
      [-2, -1, 0, 1].forEach(function (k) { label(ctx, k === 0 ? '1' : k === 1 ? '10' : k === -1 ? '0.1' : '0.01', X(k), b.y1 + 7, fMono(11), C.muted, 'center', 'top'); });
      runs(ctx, [['← longer waves    ', fSans(12)], ['k', fIt(14)], [' / ', fSans(12.5)], ['a', fIt(14)], ['0', fSans(9.5), 3], ['H', fIt(14)], ['0', fSans(9.5), 3], ['    shorter →', fSans(12)]], (b.x0 + b.x1) / 2, b.y1 + 36, C['ink-2'], 'center');
      label(ctx, L.wide ? 'particles made, compared with a flat universe' : 'particles made vs a flat universe', L.wide ? b.x0 + 2 : 8, b.y0 - 14, fSans(13), C.ink, 'left', 'bottom');
      ctx.save(); ctx.setLineDash([6, 4]); hline(ctx, b.x0, b.x1, Y(1), C['ink-2']); ctx.restore();
      label(ctx, 'flat', b.x1 - 2, Y(1) - 5, fSans(12), C['ink-2'], 'right', 'bottom');
      ctx.save(); ctx.beginPath(); ctx.rect(b.x0 + 1, b.y0 - 2, b.x1 - b.x0, b.y1 - b.y0 + 2); ctx.clip();
      /* open: a smooth curve, Euclidean start (solid) and conformal start (dashed) */
      if (aO > 0.02) {
        ['oc', 'oe'].forEach(function (key) {
          ctx.beginPath();
          for (var i = 0; i <= 200; i++) {
            var lx = XL + (XR - XL) * i / 200, p = Math.pow(10, lx) / rk, y = Y(Eo(p, key));
            if (i) ctx.lineTo(X(lx), y); else ctx.moveTo(X(lx), y);
          }
          ctx.setLineDash(key === 'oc' ? [5, 4] : []);
          ctx.strokeStyle = rgba(C.warm, aO); ctx.lineWidth = key === 'oe' ? 2.6 : 1.6; ctx.stroke();
        });
        ctx.setLineDash([]);
      }
      /* closed: one value per whole number n, drawn as its change from flat */
      if (aC > 0.02) {
        var lastX = -1e9, n, pts = [];
        for (n = 1; n < 4000; n++) {
          var lx2 = Math.log10((n + 1) * rk);
          if (lx2 > XR) break;
          var x = X(lx2), e = Ec(n);
          if (x - lastX > 5) {
            ctx.strokeStyle = rgba(C.accent, aC); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(x, Y(1)); ctx.lineTo(x, Y(e)); ctx.stroke();
            ctx.beginPath(); ctx.arc(x, Y(e), n === 1 ? 4.5 : 3.2, 0, TAU); ctx.fillStyle = rgba(C.accent, aC); ctx.fill();
            lastX = x;
          } else pts.push([x, Y(e)]);
        }
        if (pts.length > 1) {
          ctx.beginPath(); pts.forEach(function (q, k) { if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
          ctx.strokeStyle = rgba(C.accent, aC); ctx.lineWidth = 1.6; ctx.stroke();
        }
      }
      ctx.restore();
      /* the special mode: n = 0 (closed) or the supercurvature mode (open), far off the chart */
      var xs = X(Math.log10(rk)), sel = S.shape !== 'flat' ? S.shape : null, ca = sel === 'open' ? C.warm : C.accent;
      if (sel) {
        var a = sel === 'open' ? aO : aC;
        ctx.globalAlpha = a;
        var e0 = E0(), off = sel === 'open' || e0 > YT, top = off ? b.y0 + 2 : Y(e0);
        ctx.strokeStyle = ca; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(xs, Y(1)); ctx.lineTo(xs, top); ctx.stroke();
        if (off) { ctx.beginPath(); ctx.moveTo(xs - 6, b.y0 + 9); ctx.lineTo(xs, b.y0 + 1); ctx.lineTo(xs + 6, b.y0 + 9); ctx.stroke(); }
        else { ctx.beginPath(); ctx.arc(xs, top, 4.5, 0, TAU); ctx.fillStyle = ca; ctx.fill(); }
        var t1 = sel === 'closed' ? 'n = 0: ×' + fmtE0(e0) + (off ? ', off the chart' : '') : 'the supercurvature mode';
        var t2 = sel === 'closed' ? 'the whole universe moving together' : (L.wide ? 'only if it started the Euclidean way' : 'Euclidean start only');
        var tx = xs + 9, align = 'left';
        label(ctx, t1, tx, b.y0 + 10, fSans(12), sel === 'open' ? C['warm-ink'] : C['accent-ink'], align, 'middle');
        label(ctx, t2, tx, b.y0 + 25, fSans(11.5), C['ink-2'], align, 'middle');
        ctx.globalAlpha = 1;
      }
    }
    function draw(f, ctx) { lay(f); drawShape(f, ctx); drawPlot(f, ctx); }
    function goTo(v) { S.shape = v; setSeg(el, 'shape', v); swap(el, v); readout(); }
    function step(f, dt) {
      if (auto) {
        clock += dt;
        if (clock > 5) { clock = 0; oi = (oi + 1) % ORDER.length; goTo(ORDER[oi]); }
      }
      var k = 1 - Math.exp(-dt * 2.6);
      s += (VAL[S.shape] - s) * k;
      aC += ((S.shape === 'closed' ? 1 : 0.22) - aC) * k;
      aO += ((S.shape === 'open' ? 1 : 0.22) - aO) * k;
    }
    function snap() { s = VAL[S.shape]; aC = S.shape === 'closed' ? 1 : 0.22; aO = S.shape === 'open' ? 1 : 0.22; }
    var fig = Figure(el, { draw: draw, step: step });
    goTo('closed'); snap(); fig.redraw();
    segs(el, S, function (k, v) { auto = false; goTo(v); if (!fig.playing) snap(); fig.redraw(); });
    sK.addEventListener('input', function () { lok = +sK.value; readout(); fig.redraw(); });
    sM.addEventListener('input', function () { lm = +sM.value; readout(); fig.redraw(); });
  })();

  /* =====================================================================
     6. Paraparticle SYK: the labels form a stack, so the bottom label is remembered.
        Reservoir model from my notes: in at rate gamma m (N - q), out at rate gamma q.
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-stack');
    if (!el) return;
    var slider = el.querySelector('input[type=range]');
    var outAge = el.querySelector('[data-out="age"]'), outExp = el.querySelector('[data-out="expected"]');
    var stepEls = {};
    el.querySelectorAll('[data-step]').forEach(function (n) { stepEls[n.getAttribute('data-step')] = n; });
    var M = 2, NMIN = 2, NMAX = 8, RATE = 0.4, HOPDT = 0.8;
    var N, orb, stack, fly, gone, tau, born, nextEv, hopClock, flash, life = {}, timers = {}, L = {};
    var sea = [];
    for (var i = 0; i < 26; i++) sea.push({ x: Math.random(), y: Math.random(), w: 0.15 + Math.random() * 0.3, ph: Math.random() * TAU });
    function col(c) { return c ? C.warm : C.accent; }
    function expected(n) { return (Math.pow(1 + M, n) - 1) / (M * n); }
    function expSample(r) { return -Math.log(1 - Math.random()) / r; }
    function light(name) {
      var n = stepEls[name]; if (!n) return;
      n.classList.add('on'); clearTimeout(timers[name]);
      timers[name] = setTimeout(function () { n.classList.remove('on'); }, name === 'lost' ? 1800 : 900);
    }
    function q() { return stack.length; }
    function reset() {
      N = +slider.value;
      orb = []; stack = []; fly = []; gone = [];
      for (var i = 0; i < N; i++) orb.push({ on: false });
      var p = M / (1 + M);
      for (i = 0; i < N; i++) if (Math.random() < p) { orb[i].on = true; stack.push({ c: (Math.random() * M) | 0, d: 1 }); }
      if (!stack.length) { orb[0].on = true; stack.push({ c: 0, d: 1 }); }
      tau = 0; born = 0; flash = 0; hopClock = 0;
      nextEv = expSample(M * (N - q()) + q());
      readout();
    }
    function readout() {
      outAge.textContent = born === null ? '0.0' : (tau - born).toFixed(1);
      outExp.textContent = expected(N) < 100 ? expected(N).toFixed(1) : String(Math.round(expected(N)));
    }
    function seaPoint() { var s = sea[(Math.random() * sea.length) | 0]; return [L.res.x0 + s.x * (L.res.x1 - L.res.x0), L.res.y0 + s.y * (L.res.y1 - L.res.y0)]; }
    function slot(i) { var a = -Math.PI / 2 + TAU * i / N; return [L.cx + L.rho * Math.cos(a), L.cy + L.rho * Math.sin(a)]; }
    function event() {
      var push = Math.random() * (M * (N - q()) + q()) < M * (N - q()), idx = [], j;
      if (push) {
        orb.forEach(function (o, i) { if (!o.on) idx.push(i); });
        j = idx[(Math.random() * idx.length) | 0];
        orb[j].on = true;
        if (L.rho) fly.push({ a: seaPoint(), b: slot(j), t: 0, i: j });
        if (!stack.length) born = tau;
        stack.push({ c: (Math.random() * M) | 0, d: 0 });
        light('in');
      } else {
        orb.forEach(function (o, i) { if (o.on) idx.push(i); });
        j = idx[(Math.random() * idx.length) | 0];
        orb[j].on = false;
        if (L.rho) fly.push({ a: slot(j), b: seaPoint(), t: 0, i: -1 });
        var top = stack.pop();
        gone.push({ c: top.c, k: stack.length, t: 0 });
        light('out');
        if (!stack.length) {
          (life[N] = life[N] || []).push(tau - born);
          born = null; flash = 1; light('lost');
        }
      }
    }
    function hop() {
      var on = [], off = [];
      orb.forEach(function (o, i) { (o.on ? on : off).push(i); });
      if (!on.length || !off.length || !L.rho) return;
      var a = on[(Math.random() * on.length) | 0], b = off[(Math.random() * off.length) | 0];
      if (fly.some(function (p) { return p.i === a; })) return;
      orb[a].on = false; orb[b].on = true;
      fly.push({ a: slot(a), b: slot(b), t: 0, i: b, hop: true });
      light('hop');
    }
    function step(f, dt) {
      tau += dt * RATE;
      var guard = 0;
      while (tau >= nextEv && guard++ < 6) { event(); nextEv += expSample(M * (N - q()) + q()); }
      hopClock += dt;
      if (hopClock > HOPDT) { hopClock = 0; hop(); }
      fly.forEach(function (p) { p.t += dt / (p.hop ? 0.45 : 0.6); });
      fly = fly.filter(function (p) { return p.t < 1; });
      stack.forEach(function (s) { if (s.d < 1) s.d = Math.min(1, s.d + dt / 0.4); });
      gone.forEach(function (s) { s.t += dt / 0.7; });
      gone = gone.filter(function (s) { return s.t < 1; });
      flash = Math.max(0, flash - dt / 1.6);
      readout();
    }
    function lay(f) {
      if (f.w >= 640) {
        L.res = { x0: 8, x1: f.w * 0.1, y0: 34, y1: f.h - 34 };
        L.rho = Math.min(f.w * 0.105, f.h * 0.3);
        L.cx = L.res.x1 + 30 + L.rho; L.cy = f.h * 0.52;
        L.pw = 62; L.px = L.cx + L.rho + 48;
        L.base = f.h - 44; L.ph = Math.min(36, (L.base - 70) / N);
        L.b = { x0: L.px + L.pw + 128, x1: f.w - 14, y0: 34, y1: f.h - 46 };
      } else {
        var top = f.h * 0.56;
        L.res = { x0: 6, x1: f.w * 0.16, y0: 30, y1: top - 26 };
        L.rho = Math.min(f.w * 0.14, top * 0.28);
        L.cx = L.res.x1 + 18 + L.rho; L.cy = top * 0.52;
        L.pw = 46; L.px = Math.min(f.w - L.pw - 76, L.cx + L.rho + 24);
        L.base = top - 30; L.ph = Math.min(28, (L.base - 44) / N);
        L.b = { x0: 48, x1: f.w - 10, y0: top + 34, y1: f.h - 42 };
      }
    }
    function plate(ctx, x, y, w, h, c, a) {
      ctx.globalAlpha = a;
      rrect(ctx, x, y, w, h, 6);
      var gr = ctx.createLinearGradient(x, y, x, y + h);
      gr.addColorStop(0, mix(col(c), C.surface, 0.12)); gr.addColorStop(1, mix(col(c), C.ink, 0.12));
      ctx.fillStyle = gr; ctx.fill();
      label(ctx, c ? 'b' : 'a', x + w / 2, y + h / 2 + 1, fIt(Math.min(16, h * 0.7)), C.surface, 'center', 'middle');
      ctx.globalAlpha = 1;
    }
    function draw(f, ctx) {
      lay(f);
      var t = f.t, i;
      /* reservoir */
      var r = L.res;
      rrect(ctx, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, 12);
      ctx.fillStyle = rgba(C.accent, 0.06); ctx.fill(); ctx.strokeStyle = C.rule; ctx.lineWidth = 1; ctx.stroke();
      sea.forEach(function (s) {
        var x = r.x0 + 8 + (s.x * (r.x1 - r.x0 - 16) + Math.sin(t * s.w + s.ph) * 4), y = r.y0 + 8 + ((s.y + t * s.w * 0.02) % 1) * (r.y1 - r.y0 - 16);
        ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fillStyle = rgba(C.ink, 0.35); ctx.fill();
      });
      label(ctx, 'reservoir', (r.x0 + r.x1) / 2, r.y0 - 12, fSans(12.5), C['ink-2'], 'center', 'bottom');
      /* the system: N orbitals, all coupled (SYK) */
      ctx.lineWidth = 1; ctx.strokeStyle = rgba(C.muted, 0.28);
      for (i = 0; i < N; i++) for (var j = i + 1; j < N; j++) {
        var a = slot(i), b2 = slot(j); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke();
      }
      for (i = 0; i < N; i++) {
        var p = slot(i);
        ctx.beginPath(); ctx.arc(p[0], p[1], 11, 0, TAU); ctx.fillStyle = C.surface; ctx.fill();
        ctx.lineWidth = 1.4; ctx.strokeStyle = C.muted; ctx.stroke();
        var landing = fly.some(function (q2) { return q2.i === i; });
        if (orb[i].on && !landing) { glow(ctx, p[0], p[1], 6, C.ink, 0.25); ctx.beginPath(); ctx.arc(p[0], p[1], 6.5, 0, TAU); ctx.fillStyle = C.ink; ctx.fill(); }
      }
      fly.forEach(function (q2) {
        var u = smooth(q2.t), x = q2.a[0] + (q2.b[0] - q2.a[0]) * u, y = q2.a[1] + (q2.b[1] - q2.a[1]) * u - Math.sin(Math.PI * u) * (q2.hop ? 10 : 26);
        glow(ctx, x, y, 6, C.ink, 0.25); ctx.beginPath(); ctx.arc(x, y, 6.5, 0, TAU); ctx.fillStyle = C.ink; ctx.fill();
      });
      label(ctx, 'the system: ' + N + ' orbitals', L.cx, L.cy + L.rho + 30, fSans(12.5), C['ink-2'], 'center', 'middle');
      /* the label list, a stack */
      var px = L.px, pw = L.pw, ph = L.ph, gapY = 4;
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px - 8, L.base - ph * N - 10); ctx.lineTo(px - 8, L.base + 2); ctx.lineTo(px + pw + 8, L.base + 2); ctx.lineTo(px + pw + 8, L.base - ph * N - 10); ctx.stroke();
      label(ctx, 'labels', px + pw / 2, L.base - ph * N - 22, fSans(12.5), C['ink-2'], 'center', 'bottom');
      stack.forEach(function (s, k) {
        var y = L.base - (k + 1) * ph + gapY / 2, drop = easeOut(s.d), yy = y - (1 - drop) * (ph * 3);
        plate(ctx, px, yy, pw, ph - gapY, s.c, 0.25 + 0.75 * drop);
      });
      gone.forEach(function (s) {
        var y = L.base - (s.k + 1) * ph + gapY / 2 - easeOut(s.t) * ph * 2.2, x = px - easeOut(s.t) * 40;
        plate(ctx, x, y, pw, ph - gapY, s.c, 1 - s.t);
      });
      if (stack.length) {
        var by = L.base - ph + gapY / 2;
        rrect(ctx, px - 3, by - 3, pw + 6, ph - gapY + 6, 8);
        ctx.lineWidth = 2; ctx.strokeStyle = C.warm; ctx.stroke();
        var ty = L.base - stack.length * ph + gapY / 2 + (ph - gapY) / 2;
        label(ctx, '← top', px + pw + 14, ty, fSans(12), C.muted, 'left', 'middle');
        label(ctx, '← bottom', px + pw + 14, by + (ph - gapY) / 2, fSans(12), C['warm-ink'], 'left', 'middle');
        label(ctx, 'age ' + (tau - born).toFixed(1), px + pw + 14, by + (ph - gapY) / 2 + 16, fMono(11), C['warm-ink'], 'left', 'middle');
      }
      if (flash > 0) {
        ctx.globalAlpha = flash;
        label(ctx, 'empty: bottom label forgotten', px + pw / 2, L.base - ph * 1.5, fSans(12.5), C['warm-ink'], 'center', 'middle');
        ctx.globalAlpha = 1;
      }
      /* how long the memory lasts */
      var b = L.b;
      var X = function (n) { return b.x0 + 8 + (b.x1 - b.x0 - 16) * (n - NMIN) / (NMAX - NMIN); };
      var Y = function (v) { return b.y1 - (b.y1 - b.y0) * (Math.log(v) / Math.LN10 + 1) / 4; };
      [0.1, 1, 10, 100, 1000].forEach(function (v) { hline(ctx, b.x0, b.x1, Y(v), C.rule); });
      frame(ctx, b);
      ['0.1', '1', '10', '100', '1000'].forEach(function (s2, k) { label(ctx, s2, b.x0 - 7, Y(Math.pow(10, k - 1)), fMono(11), C.muted, 'right', 'middle'); });
      for (var n = NMIN; n <= NMAX; n++) label(ctx, String(n), X(n), b.y1 + 8, fMono(11), n === N ? C['accent-ink'] : C.muted, 'center', 'top');
      runs(ctx, [['orbitals ', fSans(12.5)], ['N', fIt(15)]], (b.x0 + b.x1) / 2, b.y1 + 38, C['ink-2'], 'center');
      runs(ctx, [['how long it lasts (units of 1/', fSans(13)], ['γ', fIt(15)], [')', fSans(13)]], b.x0 + 2, b.y0 - 12, C.ink, 'left');
      ctx.save(); ctx.setLineDash([5, 4]); hline(ctx, b.x0, b.x1, Y(1 / (M + 1)), C.muted); ctx.restore();
      label(ctx, 'particle number settles', b.x1 - 4, Y(1 / (M + 1)) - 6, fSans(12), C['ink-2'], 'right', 'bottom');
      ctx.strokeStyle = rgba(C.accent, 0.25); ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(X(N), b.y0); ctx.lineTo(X(N), b.y1); ctx.stroke();
      ctx.beginPath();
      for (n = NMIN; n <= NMAX; n++) { if (n > NMIN) ctx.lineTo(X(n), Y(expected(n))); else ctx.moveTo(X(n), Y(expected(n))); }
      ctx.lineWidth = 2; ctx.strokeStyle = C.accent; ctx.stroke();
      for (n = NMIN; n <= NMAX; n++) {
        ctx.beginPath(); ctx.arc(X(n), Y(expected(n)), n === N ? 5.5 : 3.5, 0, TAU);
        ctx.fillStyle = n === N ? C.accent : C.surface; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = C.accent; ctx.stroke();
        var rs = life[n];
        if (rs && rs.length) {
          var avg = rs.reduce(function (acc, v) { return acc + v; }, 0) / rs.length;
          if (avg > 0.1) { ctx.strokeStyle = C.warm; ctx.lineWidth = 1.8; ctx.strokeRect(X(n) - 5, Y(avg) - 5, 10, 10); }
        }
      }
      label(ctx, 'bottom label', X(6.2), Y(expected(6.2)) + 14, fSans(12), C['accent-ink'], 'left', 'top');
    }
    reset();
    var fig = Figure(el, { draw: draw, step: step });
    slider.addEventListener('input', function () { reset(); fig.redraw(); });
  })();

  /* =====================================================================
     7. Paraparticle dark matter: squeeze a dwarf galaxy.
        A degenerate core of mass M has radius ~ (p g)^(-2/3) m^(-8/3); it must fit inside the galaxy,
        which gives m_min proportional to p^(-1/4).
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-halo');
    if (!el) return;
    var S = { p: '1' }, slider = el.querySelector('input[type=range]');
    var outMin = el.querySelector('[data-out="mmin"]'), outM = el.querySelector('[data-out="m"]');
    var m = +slider.value, p = 1, Rd = 1, fitT = 0, L = {}, PS = [1, 2, 4, 16];
    var stars = [], dm = [], i;
    function plummer(cap) { var u; do { u = 1 / Math.sqrt(Math.pow(Math.random(), -2 / 3) - 1); } while (u > cap); return u; }
    for (i = 0; i < 70; i++) stars.push({ u: plummer(2.2) / 2.2, a: Math.random() * TAU, w: (0.08 + Math.random() * 0.08) * (Math.random() < 0.5 ? 1 : -1), e: 0.7 + Math.random() * 0.3, z: Math.random() * TAU });
    for (i = 0; i < 260; i++) dm.push({ u: plummer(2.6) / 2.6, a: Math.random() * TAU, w: 0.35 + Math.random() * 0.35, e: 0.55 + Math.random() * 0.45, z: Math.random() * TAU });
    function mmin(pp) { return Math.pow(pp, -0.25); }
    function ratio() { return Math.pow(mmin(p) / m, 8 / 3); }
    function target() { var r = ratio(); return r <= 1 ? 0.92 : Math.min(2.5, 0.92 * r); }
    function readout() { outMin.textContent = mmin(p).toFixed(2); outM.textContent = m.toFixed(2); }
    function lay(f) {
      if (f.w >= 640) {
        L.cx = f.w * 0.3; L.cy = f.h * 0.47; L.R = Math.min(f.w * 0.12, f.h * 0.28);
        L.in = { x0: f.w * 0.58, x1: f.w - 16, y0: 30, y1: f.h - 20 };
      } else {
        L.cx = f.w / 2; L.cy = f.h * 0.25; L.R = Math.min(f.w * 0.13, f.h * 0.085);
        L.in = { x0: 10, x1: f.w - 10, y0: f.h * 0.6, y1: f.h - 8 };
      }
    }
    function dots(ctx, list, R, color, rad, t, speed) {
      list.forEach(function (d) {
        var a = d.a + t * d.w * speed / Math.sqrt(d.u + 0.15), r = R * d.u;
        var x = r * Math.cos(a), y = r * Math.sin(a) * d.e, c = Math.cos(d.z), s = Math.sin(d.z);
        ctx.beginPath(); ctx.arc(L.cx + c * x - s * y, L.cy + s * x + c * y, rad, 0, TAU); ctx.fill();
      });
    }
    function drawInset(ctx) {
      var b = L.in, w = b.x1 - b.x0, cols = 3, rows = 2;
      label(ctx, 'phase space, up close', b.x0, b.y0 - 8, fSans(13), C.ink, 'left', 'bottom');
      var cell = Math.min((w - 10) / cols, (b.y1 - b.y0) * 0.42 / rows), gx = b.x0, gy = b.y0 + 6;
      var k = Math.round(Math.sqrt(p)), kx = p === 2 ? 2 : k, ky = p === 2 ? 1 : k;
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var x = gx + c * cell, y = gy + r * cell;
        rrect(ctx, x + 3, y + 3, cell - 6, cell - 6, 6);
        ctx.fillStyle = rgba(C.accent, 0.07); ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = C.rule; ctx.stroke();
        var sx = (cell - 16) / kx, sy = (cell - 16) / ky, rr = Math.min(sx, sy) * 0.36;
        for (var a = 0; a < kx; a++) for (var bb = 0; bb < ky; bb++) {
          var px = x + 8 + sx * (a + 0.5), py = y + 8 + sy * (bb + 0.5);
          ctx.beginPath(); ctx.arc(px, py, rr, 0, TAU); ctx.fillStyle = C.accent; ctx.fill();
        }
      }
      var cy = gy + rows * cell + 16;
      if (p === 1) runs(ctx, [['fermions: one particle per state', fSans(13)]], b.x0, cy + 4, C['ink-2'], 'left');
      else runs(ctx, [['paraparticles: up to ', fSans(13)], ['p', fIt(15)], [' = ' + p + ' per state', fSans(13)]], b.x0, cy + 4, C['ink-2'], 'left');
      /* the mass line: lightest particle that fits, for each p */
      var lx0 = b.x0 + 4, lx1 = b.x1 - 10, ly = Math.min(b.y1 - 26, cy + 58), m0 = 0.4, m1 = 1.4;
      var MX = function (v) { return lx0 + (lx1 - lx0) * (v - m0) / (m1 - m0); };
      label(ctx, 'lightest particle that fits', b.x0, ly - 26, fSans(12.5), C['ink-2'], 'left', 'bottom');
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(lx0, ly); ctx.lineTo(lx1, ly); ctx.stroke();
      PS.forEach(function (pp) {
        var x = MX(mmin(pp)), on = pp === p;
        ctx.strokeStyle = on ? C.accent : C.muted; ctx.lineWidth = on ? 2.4 : 1.2;
        ctx.beginPath(); ctx.moveTo(x, ly - 7); ctx.lineTo(x, ly + 7); ctx.stroke();
        runs(ctx, [['p', fIt(12.5)], ['=' + pp, fMono(10.5)]], x, ly - 11, on ? C['accent-ink'] : C.muted, 'center');
      });
      var mx = MX(m);
      ctx.beginPath(); ctx.moveTo(mx, ly + 4); ctx.lineTo(mx - 6, ly + 14); ctx.lineTo(mx + 6, ly + 14); ctx.closePath();
      ctx.fillStyle = C.warm; ctx.fill();
      runs(ctx, [['your ', fSans(12)], ['m', fIt(14)]], mx, ly + 28, C['warm-ink'], 'center');
      label(ctx, 'lighter', lx0, ly + 28, fSans(11.5), C.muted, 'left', 'alphabetic');
      label(ctx, 'heavier', lx1, ly + 28, fSans(11.5), C.muted, 'right', 'alphabetic');
    }
    function draw(f, ctx) {
      lay(f);
      var R = L.R, t = f.t, fit = ratio() <= 1, col = mix(C.accent, C.warm, fitT);
      var hg = ctx.createRadialGradient(L.cx, L.cy, 0, L.cx, L.cy, R * Rd * 1.15);
      hg.addColorStop(0, rgba(col, 0.3)); hg.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(L.cx, L.cy, R * Rd * 1.15, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(col, 0.75); dots(ctx, dm, R * Rd, col, 1.9, t, 0.6);
      ctx.fillStyle = C.ink; dots(ctx, stars, R, C.ink, 1.5, t, 0.35);
      ctx.save(); ctx.setLineDash([5, 5]); ctx.lineWidth = 1.4; ctx.strokeStyle = C['ink-2'];
      ctx.beginPath(); ctx.arc(L.cx, L.cy, R, 0, TAU); ctx.stroke(); ctx.restore();
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = C.surface; ctx.font = fSans(12.5); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.strokeText('the galaxy we see', L.cx, L.cy - R - 10); ctx.restore();
      label(ctx, 'the galaxy we see', L.cx, L.cy - R - 10, fSans(12.5), C['ink-2'], 'center', 'bottom');
      var vy = L.cy + Math.max(R * Math.min(Rd, 2.5), R) + 26;
      label(ctx, fit ? 'the dark matter fits ✓' : 'too puffy: can’t pack it in ✗', L.cx, Math.min(vy, f.h - 12), fSans(14), fit ? C['accent-ink'] : C['warm-ink'], 'center', 'middle');
      drawInset(ctx);
    }
    function step(f, dt) {
      Rd += (target() - Rd) * (1 - Math.exp(-dt * 2.4));
      fitT += ((ratio() <= 1 ? 0 : 1) - fitT) * (1 - Math.exp(-dt * 3));
    }
    function settle() { Rd = target(); fitT = ratio() <= 1 ? 0 : 1; }
    settle();
    var fig = Figure(el, { draw: draw, step: step });
    segs(el, S, function (k, v) { p = +v; readout(); if (!fig.playing) settle(); fig.redraw(); });
    slider.addEventListener('input', function () { m = +slider.value; readout(); if (!fig.playing) settle(); fig.redraw(); });
    readout();
  })();

  /* =====================================================================
     8. Why black holes glow (the sophomore Hawking-radiation project).
        Units G = c = hbar = k_B = 1, so the horizon glows at T = 1/(8 pi M).
        Left: the tortoise coordinate r_*, where the round-wave (l = 0) equation is a 1D Schrodinger
        problem with the hill V_0 = (1 - 2M/r) 2M/r^3. Each wave sits at the height of its frequency,
        is drawn from the thermal distribution, and gets past the hill with probability GB[0].
        GB[l][i] = chance to get out for angular momentum l at w M = i/200 (from tools/greybody.mjs).
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-hawking');
    if (!el) return;
    var GB = [[0,0.0004135,0.001714,0.004005,0.007405,0.01205,0.01807,0.02565,0.03493,0.0461,0.05932,0.07475,0.09254,0.1128,0.1357,0.1611,0.1892,0.2197,0.2526,0.2876,0.3245,0.3628,0.4021,0.4421,0.4821,0.5218,0.5607,0.5985,0.6346,0.669,0.7014,0.7317,0.7597,0.7854,0.809,0.8303,0.8497,0.8671,0.8826,0.8966,0.9089,0.9199,0.9297,0.9383,0.9458,0.9525,0.9584,0.9635,0.9681,0.9721,0.9755,0.9786,0.9813,0.9836,0.9857,0.9874,0.989,0.9904,0.9916,0.9926,0.9936,0.9944,0.9951,0.9957,0.9962,0.9967,0.9971,0.9975,0.9978,0.998,0.9983,0.9985,0.9987,0.9989,0.999,0.9991,0.9992,0.9993,0.9994,0.9995,0.9995,0.9996,0.9996,0.9997,0.9997,0.9998,0.9998,0.9998,0.9998,0.9999,0.9999,0.9999,0.9999,0.9999,0.9999,0.9999,0.9999,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
      [0,1.147e-09,1.905e-08,9.999e-08,3.285e-07,8.36e-07,1.81e-06,3.508e-06,6.27e-06,1.054e-05,1.69e-05,2.605e-05,3.892e-05,5.664e-05,8.062e-05,0.0001126,0.0001547,0.0002095,0.0002802,0.0003707,0.0004856,0.0006305,0.0008123,0.001039,0.001321,0.001669,0.002097,0.002622,0.003264,0.004046,0.004995,0.006144,0.007531,0.0092,0.0112,0.0136,0.01647,0.01988,0.02393,0.02872,0.03437,0.04102,0.0488,0.05789,0.06845,0.08067,0.09472,0.1108,0.1291,0.1497,0.1728,0.1984,0.2266,0.2574,0.2906,0.3259,0.3632,0.402,0.4418,0.4822,0.5226,0.5626,0.6016,0.6392,0.675,0.7088,0.7403,0.7693,0.796,0.8201,0.842,0.8615,0.8789,0.8944,0.9081,0.9201,0.9306,0.9398,0.9478,0.9548,0.9609,0.9662,0.9708,0.9747,0.9782,0.9811,0.9837,0.9859,0.9878,0.9895,0.9909,0.9922,0.9932,0.9941,0.9949,0.9956,0.9962,0.9967,0.9972,0.9975,0.9979,0.9982,0.9984,0.9986,0.9988,0.999,0.9991,0.9992,0.9993,0.9994,0.9995,0.9996,0.9996,0.9997,0.9997,0.9998,0.9998,0.9998,0.9998,0.9999,0.9999,0.9999,0.9999,0.9999,0.9999,0.9999,0.9999,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
      [0,5.127e-16,3.369e-14,3.991e-13,2.332e-12,9.256e-12,2.88e-11,7.586e-11,1.769e-10,3.757e-10,7.417e-10,1.381e-09,2.451e-09,4.177e-09,6.879e-09,1.1e-08,1.716e-08,2.617e-08,3.915e-08,5.755e-08,8.333e-08,1.19e-07,1.678e-07,2.34e-07,3.231e-07,4.418e-07,5.991e-07,8.059e-07,1.076e-06,1.428e-06,1.883e-06,2.469e-06,3.219e-06,4.176e-06,5.393e-06,6.934e-06,8.878e-06,1.132e-05,1.439e-05,1.823e-05,2.301e-05,2.896e-05,3.633e-05,4.547e-05,5.674e-05,7.064e-05,8.773e-05,0.0001087,0.0001344,0.0001658,0.0002042,0.000251,0.0003079,0.000377,0.0004609,0.0005626,0.0006856,0.0008342,0.001014,0.00123,0.00149,0.001803,0.002178,0.002629,0.003169,0.003814,0.004586,0.005508,0.006607,0.007915,0.009471,0.01132,0.01351,0.01611,0.01918,0.0228,0.02706,0.03207,0.03795,0.04482,0.05284,0.06215,0.07293,0.08535,0.09961,0.1159,0.1343,0.1552,0.1784,0.2043,0.2327,0.2637,0.297,0.3326,0.3701,0.4091,0.4491,0.4897,0.5303,0.5704,0.6095,0.6471,0.683,0.7166,0.748,0.7769,0.8033,0.8272,0.8487,0.8679,0.8849,0.9,0.9133,0.9249,0.9351,0.9439,0.9516,0.9583,0.9641,0.9691,0.9734,0.9771,0.9803,0.9831,0.9854,0.9875,0.9892,0.9907,0.992,0.9932,0.9941,0.9949,0.9956,0.9963,0.9968,0.9972,0.9976,0.9979,0.9982,0.9985,0.9987,0.9989,0.999,0.9992,0.9993,0.9994,0.9995,0.9995,0.9996,0.9997,0.9997,0.9997,0.9998,0.9998,0.9998,0.9999,0.9999,0.9999,0.9999,0.9999,0.9999,0.9999,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]];
    var NG = 200, XLO = 0.03, XHI = 0.4, WR = 0.45, WC = 0.6, RS0 = -24, RS1 = 40;
    var U = (RS1 - RS0) / 3.4; /* wave speed, in r_* per second */
    var S = { view: 'reach' }, slider = el.querySelector('input[type=range]'), outT = el.querySelector('[data-out="T"]');
    var M = +slider.value, Mv = M, L = {}, waves = [], pings = [], acc = 0;

    function gb(l, x) {
      if (x <= 0) return 0;
      var u = x * NG;
      if (u >= NG) return GB[l][NG];
      var i = Math.floor(u);
      return GB[l][i] + (GB[l][i + 1] - GB[l][i]) * (u - i);
    }
    function occ(x) { return 1 / Math.expm1(8 * Math.PI * x); } /* thermal occupation, x = w M */

    /* sqrt(V_0) on a grid of rho = r_* / M, so the hill reads in frequency units */
    var NH = 800, H0 = -60, H1 = 100, HG = [], HMAX = 0, HPK = 0, i;
    for (i = 0; i <= NH; i++) {
      var rs = H0 + (H1 - H0) * i / NH, u = rs > 4 ? Math.log(rs / 2) : (rs - 2) / 2;
      for (var k = 0; k < 40; k++) { var ex = Math.exp(u); u -= (2 * ex + 2 * u + 2 - rs) / (2 * ex + 2); }
      var r = 2 + 2 * Math.exp(u), hv = Math.sqrt(Math.max(0, (1 - 2 / r) * 2 / (r * r * r)));
      HG.push(hv);
      if (hv > HMAX) { HMAX = hv; HPK = rs; }
    }
    function hill(rho) {
      var u = (rho - H0) / (H1 - H0) * NH;
      if (u <= 0) return HG[0];
      if (u >= NH) return HG[NH];
      var j = Math.floor(u);
      return HG[j] + (HG[j + 1] - HG[j]) * (u - j);
    }
    function leftTP(x) { for (var j = 0; j <= NH; j++) if (HG[j] >= x) return H0 + (H1 - H0) * j / NH; return HPK; }
    function rightTP(x) { for (var j = NH; j >= 0; j--) if (HG[j] >= x) return H0 + (H1 - H0) * j / NH; return HPK; }

    /* inverse CDF for the thermal distribution of x = w M on [XLO, XHI] */
    var NC = 400, CDF = [0], sum = 0;
    for (i = 1; i <= NC; i++) { sum += occ(XLO + (XHI - XLO) * (i - 0.5) / NC); CDF.push(sum); }
    for (i = 0; i <= NC; i++) CDF[i] /= sum;
    function sampleX() {
      var v = Math.random(), lo = 0, hi = NC;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (CDF[mid] < v) lo = mid; else hi = mid; }
      return XLO + (XHI - XLO) * (lo + (v - CDF[lo]) / ((CDF[hi] - CDF[lo]) || 1)) / NC;
    }
    var PEAK = 0;
    for (i = 1; i < 800; i++) PEAK = Math.max(PEAK, gb(0, i / 1600) * occ(i / 1600));

    function readout() { outT.textContent = (1 / M).toFixed(2) + '×'; }
    function col(w) { return mix(C.warm, C.accent, clamp01((w - 0.04) / 0.2)); }
    function lamPx(w) { return Math.max(7, Math.min(34, 2.6 / w)); }

    function spawn() {
      var x = sampleX(), o = { x: x, w: x / Mv, out: Math.random() < gb(0, x), age: 0, hit: 0, arr: 0, ph: Math.random() * TAU };
      o.tl = x < HMAX ? leftTP(x) * Mv : null;
      o.tr = x < HMAX ? rightTP(x) * Mv : null;
      o.dec = o.out ? (o.tr !== null ? o.tr : HPK * Mv) : (o.tl !== null ? o.tl : HPK * Mv);
      o.turn = o.out ? null : o.dec;
      waves.push(o);
    }
    function pos(o, tau) {
      var r = RS0 + U * tau;
      if (o.turn !== null) { var tt = (o.turn - RS0) / U; if (tau > tt) r = o.turn - U * (tau - tt); }
      return r;
    }
    function step(f, dt) {
      Mv += (M - Mv) * (1 - Math.exp(-dt * 4));
      acc += dt * Math.min(12, 6 / Mv) * (0.5 + Math.random());
      while (acc >= 1) { acc -= 1; if (waves.length < 70) spawn(); }
      waves.forEach(function (o) {
        o.age += dt;
        var tDec = (o.dec - RS0) / U;
        if (!o.hit && o.age >= tDec) { o.hit = 1; pings.push({ w: o.w, out: o.out, view: 'chance', age: 0 }); }
        if (o.out && !o.arr && RS0 + U * o.age >= RS1) { o.arr = 1; pings.push({ w: o.w, out: true, view: 'reach', age: 0 }); }
        o.done = o.out ? RS0 + U * (o.age - 1.2) > RS1 : o.age > 2 * tDec + 1.4;
      });
      waves = waves.filter(function (o) { return !o.done; });
      pings.forEach(function (p) { p.age += dt; });
      pings = pings.filter(function (p) { return p.age < 2.6; });
    }

    function lay(f) {
      if (f.w >= 640) {
        L.s = { x0: 6, x1: f.w * 0.5, y0: 30, y1: f.h - 34 };
        L.b = { x0: f.w * 0.5 + 66, x1: f.w - 16, y0: 24, y1: f.h - 40 };
      } else {
        L.s = { x0: 4, x1: f.w - 4, y0: 30, y1: f.h * 0.44 };
        L.b = { x0: 42, x1: f.w - 14, y0: f.h * 0.44 + 52, y1: f.h - 36 };
      }
    }
    function Xs(r) { return L.s.x0 + (L.s.x1 - L.s.x0) * (r - RS0) / (RS1 - RS0); }
    function Ys(w) { return Math.max(L.s.y0 + 4, L.s.y1 - (L.s.y1 - L.s.y0) * w / WR); }

    function drawScene(ctx) {
      var s = L.s, heat = clamp01((1 / Mv - 0.5) / 1.6);
      ctx.save();
      ctx.beginPath(); ctx.rect(s.x0, s.y0 - 26, s.x1 - s.x0, s.y1 - s.y0 + 27); ctx.clip();
      /* the hill, sqrt(V) in frequency units: it gets taller and narrower for a smaller black hole */
      ctx.beginPath(); ctx.moveTo(Xs(RS0), s.y1);
      for (var j = 0; j <= 220; j++) { var r = RS0 + (RS1 - RS0) * j / 220; ctx.lineTo(Xs(r), Ys(hill(r / Mv) / Mv)); }
      ctx.lineTo(Xs(RS1), s.y1); ctx.closePath();
      ctx.fillStyle = rgba(C['ink-2'], 0.12); ctx.fill();
      ctx.beginPath();
      for (j = 0; j <= 220; j++) { r = RS0 + (RS1 - RS0) * j / 220; var py = Ys(hill(r / Mv) / Mv); if (j) ctx.lineTo(Xs(r), py); else ctx.moveTo(Xs(r), py); }
      ctx.lineWidth = 1.4; ctx.strokeStyle = rgba(C['ink-2'], 0.75); ctx.stroke();
      /* the waves */
      var ppu = (s.x1 - s.x0) / (RS1 - RS0);
      waves.forEach(function (o) {
        var lam = lamPx(o.w), len = Math.max(22, Math.min(64, 1.7 * lam)), N = 30, y0 = Ys(o.w), head = pos(o, o.age);
        var a = 1;
        if (o.out && o.tl !== null && head > o.tl && head < o.tr) a = 0.45; /* tunneling through */
        if (!o.out && o.age > (o.turn - RS0) / U) a = clamp01((head - RS0) / 10);
        ctx.beginPath();
        var started = false;
        for (var q = 0; q <= N; q++) {
          var d = len * q / N, tau = o.age - d / (U * ppu);
          if (tau < 0) break;
          var px = Xs(pos(o, tau)), env = Math.sin(Math.PI * q / N);
          var py = y0 + 3.4 * env * Math.sin(TAU * d / lam + o.ph);
          if (started) ctx.lineTo(px, py); else { ctx.moveTo(px, py); started = true; }
        }
        ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.strokeStyle = rgba(col(o.w), a); ctx.stroke();
      });
      ctx.restore();
      /* the horizon on the left: it glows brighter when the black hole is hotter */
      var g = ctx.createLinearGradient(s.x0, 0, s.x0 + 30, 0);
      g.addColorStop(0, C.horizon); g.addColorStop(0.35, rgba(C.horizon, 0.8)); g.addColorStop(1, rgba(C.horizon, 0));
      ctx.fillStyle = g; ctx.fillRect(s.x0, s.y0 - 26, 30, s.y1 - s.y0 + 26);
      ctx.fillStyle = rgba(C.warm, 0.35 + 0.55 * heat); ctx.fillRect(s.x0 + 9, s.y0 - 26, 2.5, s.y1 - s.y0 + 26);
      hline(ctx, s.x0, s.x1, s.y1, C.muted);
      label(ctx, 'horizon', s.x0, s.y1 + 17, fSans(12.5), C['warm-ink'], 'left');
      label(ctx, 'far away: you →', s.x1, s.y1 + 17, fSans(12.5), C['ink-2'], 'right');
      var hx = Xs(HPK * Mv), hy = Math.max(s.y0 - 8, Ys(HMAX / Mv) - 9);
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = C.surface; ctx.font = fSans(13); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.strokeText('the hill', hx + 6, hy); ctx.restore();
      label(ctx, 'the hill', hx + 6, hy, fSans(13), C.ink, 'left');
      label(ctx, '↑ higher frequency', s.x0 + 36, s.y0 - 12, fSans(12), C.muted, 'left');
    }

    function pingDot(ctx, x, y, p, life) {
      var u = p.age / life, a = 1 - smooth(u), c = p.view === 'reach' ? col(p.w) : (p.out ? C.accent : C.warm);
      if (p.age < 0.8) {
        ctx.beginPath(); ctx.arc(x, y, 4 + 14 * easeOut(p.age / 0.8), 0, TAU);
        ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(c, 0.7 * (1 - p.age / 0.8)); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU);
      if (p.out) { ctx.fillStyle = rgba(c, a); ctx.fill(); }
      else { ctx.lineWidth = 1.8; ctx.strokeStyle = rgba(c, a); ctx.stroke(); }
    }
    function xLabel(ctx, b) {
      runs(ctx, [['frequency ', fSans(12.5)], ['ω', fIt(15)], [' →', fSans(12.5)]], b.x1, b.y1 + 24, C['ink-2'], 'right');
    }
    function tMark(ctx, b, X) {
      var x = X(1 / (8 * Math.PI * Mv));
      ctx.strokeStyle = C['warm-ink']; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, b.y1 - 5); ctx.lineTo(x, b.y1 + 5); ctx.stroke();
      label(ctx, 'T', x, b.y1 + 19, fIt(15), C['warm-ink'], 'center');
    }
    function drawReach(ctx) {
      var b = L.b, top = 1.9 * PEAK, j, w;
      function X(w) { return b.x0 + (b.x1 - b.x0) * w / WR; }
      function Y(v) { return b.y1 - (b.y1 - b.y0) * Math.min(v, top * 1.05) / top; }
      function reach(w) { return gb(0, w * Mv) * occ(w * Mv); }
      ctx.beginPath(); ctx.moveTo(X(0), Y(0));
      for (j = 1; j <= 240; j++) { w = WR * j / 240; ctx.lineTo(X(w), Y(reach(w))); }
      ctx.lineTo(X(WR), Y(0)); ctx.closePath();
      ctx.fillStyle = rgba(C.accent, 0.16); ctx.fill();
      curve(ctx, reach, X, Y, 0.0005, WR, 240, C.accent, null, 2.4);
      ctx.save(); ctx.beginPath(); ctx.rect(b.x0, b.y0 - 2, b.x1 - b.x0, b.y1 - b.y0 + 2); ctx.clip();
      curve(ctx, function (w) { return occ(w * Mv); }, X, Y, 0.002, WR, 240, C.warm, [6, 4], 1.8);
      ctx.restore();
      frame(ctx, b);
      var wTop = Math.log(1 + 1 / top) / (8 * Math.PI * Mv);
      label(ctx, '↑ way more long waves', X(wTop) + 8, b.y0 + 10, fSans(12.5), C['warm-ink'], 'left', 'middle');
      pings.forEach(function (p) { if (p.view === 'reach' && p.w < WR) pingDot(ctx, X(p.w), Y(reach(p.w)), p, 2.6); });
      tMark(ctx, b, X);
      xLabel(ctx, b);
      yTitle(ctx, 'how many waves', b.x0 - 16, (b.y0 + b.y1) / 2);
    }
    function drawChance(ctx) {
      var b = L.b, l;
      function X(w) { return b.x0 + (b.x1 - b.x0) * w / WC; }
      function Y(v) { return b.y1 - (b.y1 - b.y0) * v / 1.22; } /* headroom above 100% for the label */
      /* where the horizon makes most of its waves */
      var t4 = Math.min(WC, 4 / (8 * Math.PI * Mv)), g = ctx.createLinearGradient(X(0), 0, X(t4), 0);
      g.addColorStop(0, rgba(C.warm, 0.2)); g.addColorStop(1, rgba(C.warm, 0));
      ctx.fillStyle = g; ctx.fillRect(X(0), b.y0, X(t4) - X(0), b.y1 - b.y0);
      label(ctx, 'most waves are made here', X(0) + 8, b.y0 + 9, fSans(12.5), C['warm-ink'], 'left', 'middle');
      ctx.save(); ctx.setLineDash([4, 4]); hline(ctx, b.x0, b.x1, Y(1), C.rule); ctx.restore();
      for (l = 2; l >= 0; l--) {
        (function (l) {
          curve(ctx, function (w) { return gb(l, w * Mv); }, X, Y, 0, WC, 220, l ? C['ink-2'] : C.accent, null, l ? 1.4 : 2.6);
          var xh = null;
          for (var j = 1; j <= NG; j++) if (GB[l][j] >= 0.5) { xh = j / NG; break; }
          if (xh !== null && xh / Mv < WC * 0.93) {
            runs(ctx, [['ℓ', fIt(15)], [' = ' + l, fSans(13)]], X(xh / Mv) + 7, Y(0.5) + 4, l ? C['ink-2'] : C['accent-ink'], 'left');
          }
        })(l);
      }
      frame(ctx, b);
      [0, 0.5, 1].forEach(function (v) { label(ctx, Math.round(v * 100) + '%', b.x0 - 7, Y(v), fMono(11), C.muted, 'right', 'middle'); });
      pings.forEach(function (p) { if (p.view === 'chance' && p.w < WC) pingDot(ctx, X(p.w), Y(gb(0, p.w * Mv)), p, 2.6); });
      tMark(ctx, b, X);
      xLabel(ctx, b);
      if (L.b.x0 > 50) yTitle(ctx, 'chance to get out', b.x0 - 40, (b.y0 + b.y1) / 2);
    }
    function draw(f, ctx) {
      lay(f);
      drawScene(ctx);
      if (S.view === 'reach') drawReach(ctx); else drawChance(ctx);
    }
    for (i = 0; i < 100; i++) step(null, 1 / 30); /* start with waves already in flight */
    var fig = Figure(el, { draw: draw, step: step });
    segs(el, S, function (k, v) { swap(el, v); fig.redraw(); });
    slider.addEventListener('input', function () { M = +slider.value; readout(); if (!fig.playing) Mv = M; fig.redraw(); });
    swap(el, S.view);
    readout();
  })();

  /* =====================================================================
     9. Paraparticle SYK, the gravity side: Gauss's law with words (notes 2, Steps 16-18).
        Radial lattice from the edge to the horizon. Every label sends one line of field to the edge,
        and the lines stack in order: the field on a link is the word of all labels deeper than it.
        Its length is the ordinary electric field. The word at the edge is the list, and the black hole
        keeps a word of its own. Particles can hop, enter and leave at the edge, fall in and come back out,
        but two particles with different labels cannot pass each other: their lines would have to cross.
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-gauss');
    if (!el) return;
    var swapBtn = el.querySelector('[data-act="swap"]');
    var outList = el.querySelector('[data-out="list"]'), outE = el.querySelector('[data-out="E"]');
    var verdict = el.querySelector('[data-out="verdict"]');
    var NS = 6, EVDT = 0.75, AUTO = 13;
    var word = [], ghosts = [], uid = 0, evClock = 0, autoClock = 0, sw = null, L = {};
    function col(c) { return c ? C.warm : C.accent; }
    function letter(c) { return c ? 'b' : 'a'; }
    function mk(lab, p) { return { lab: lab, p: p, id: uid++, x: null, r: null, a: 0 }; }
    function siteFree(s) { return !word.some(function (w) { return w.p === s; }); }
    function particles() { return word.filter(function (w) { return w.p >= 0; }); }
    function bhCount() { return word.filter(function (w) { return w.p < 0; }).length; }
    function listText(ws) { return ws.map(function (w) { return letter(w.lab); }).join(''); }
    function readout() {
      outList.textContent = word.length ? listText(word) : '(empty)';
      outE.textContent = String(word.length);
    }
    function reset() {
      word = [mk(1, 1), mk(0, 3), mk(1, 4), mk(0, -1), mk(1, -1)];
      word.forEach(function (w) { w.a = 1; });
      ghosts = []; sw = null; readout();
    }
    function event() {
      var ps = particles(), opts = [], nb = bhCount();
      if (siteFree(0) && ps.length < 4) opts.push(['in', 1.0]);
      if (!siteFree(0)) opts.push(['out', 0.7]);
      if (ps.length) opts.push(['hop', 2.2]);
      if (!siteFree(NS - 1) && nb < 5) opts.push(['fall', 0.8]);
      if (siteFree(NS - 1) && nb > 0) opts.push(['emit', nb > 3 ? 1.0 : 0.45]);
      var tot = opts.reduce(function (s, o) { return s + o[1]; }, 0), u = Math.random() * tot, k = 0;
      while (k < opts.length - 1 && u > opts[k][1]) { u -= opts[k][1]; k++; }
      var kind = opts[k][0];
      if (kind === 'in') { var n = mk((Math.random() * 2) | 0, 0); n.x = -1; word.unshift(n); }
      else if (kind === 'out') { var g = word.shift(); ghosts.push({ lab: g.lab, x: g.x, r: g.r, t: 0 }); }
      else if (kind === 'hop') {
        var p = ps[(Math.random() * ps.length) | 0], d = Math.random() < 0.5 ? -1 : 1, s = p.p + d;
        if (s >= 0 && s < NS && siteFree(s)) p.p = s;
      } else if (kind === 'fall') { word.forEach(function (w) { if (w.p === NS - 1) w.p = -1; }); }
      else if (kind === 'emit') { for (var i = 0; i < word.length; i++) if (word[i].p < 0) { word[i].p = NS - 1; break; } }
      readout();
    }
    /* try to swap two neighbouring particles */
    function trySwap(fig) {
      var ps = particles(), pairs = [], same = [];
      for (var i = 0; i + 1 < ps.length; i++) (ps[i].lab !== ps[i + 1].lab ? pairs : same).push([ps[i], ps[i + 1]]);
      var pick = pairs.length ? pairs[(Math.random() * pairs.length) | 0] : same.length ? same[0] : null;
      if (!pick) { verdict.textContent = 'Need two particles in the bulk to try a swap. Give it a second!'; return; }
      var before = listText(word), j = word.indexOf(pick[0]);
      var after = word.slice(); after[j] = pick[1]; after[j + 1] = pick[0];
      if (pick[0].lab === pick[1].lab) {
        verdict.textContent = 'Same label, so the swap changes nothing: the list stays ' + before + '.';
      } else {
        verdict.textContent = 'Not allowed! Swapping them would turn the list at the edge from ' + before + ' into ' + listText(after) + ', and nothing in the bulk can change the list. Charges that only count (ordinary ones) could swap freely.';
      }
      sw = { a: pick[0], b: pick[1], u: fig && fig.playing ? 0 : 0.5, held: !(fig && fig.playing) };
    }
    function step(f, dt) {
      if (sw && !sw.held) { sw.u += dt / 1.8; if (sw.u >= 1) sw = null; }
      if (!sw) {
        evClock += dt;
        if (evClock > EVDT) { evClock = 0; event(); }
        autoClock += dt;
        if (autoClock > AUTO) { autoClock = 0; trySwap(f); }
      }
      ghosts.forEach(function (g) { g.t += dt / 0.8; });
      ghosts = ghosts.filter(function (g) { return g.t < 1; });
      var k = 1 - Math.exp(-dt * 7);
      word.forEach(function (w, i) {
        var tx = w.p >= 0 ? w.p : NS;
        if (w.x === null) w.x = tx; else w.x += (tx - w.x) * k;
        if (w.r === null) w.r = i; else w.r += (i - w.r) * k;
        w.a = Math.min(1, w.a + dt / 0.4);
      });
    }
    function settle() { word.forEach(function (w, i) { w.x = w.p >= 0 ? w.p : NS; w.r = i; w.a = 1; }); }
    function lay(f) {
      var wide = f.w >= 640;
      L.xe = wide ? 96 : 50;
      L.xh = f.w - (wide ? 118 : 58);
      L.yb = f.h - (wide ? 44 : 40);
      L.top = wide ? 40 : 38;
      L.rh = Math.min(wide ? 19 : 16, (L.yb - 30 - L.top) / 8.5);
      L.pr = wide ? 10 : 8.5;
      L.bar = wide ? 5 : 4;
      L.wide = wide;
    }
    function X(s) { return s >= NS ? L.xh : s < 0 ? L.xe + (L.xh - L.xe) / (NS + 1) * (s + 1) : L.xe + (L.xh - L.xe) / (NS + 1) * (s + 1); }
    function Yr(r) { return L.yb - 26 - r * L.rh; }
    function lineOf(ctx, x, r, c, alpha, fromHorizon) {
      var y = Yr(r), rad = Math.min(8, L.rh * 0.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = col(c); ctx.lineWidth = L.bar; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      if (fromHorizon) { ctx.moveTo(x, y); ctx.lineTo(L.xe, y); }
      else {
        ctx.moveTo(x, L.yb - L.pr - 2);
        ctx.lineTo(x, y + rad); ctx.quadraticCurveTo(x, y, x - rad, y); ctx.lineTo(L.xe, y);
      }
      ctx.stroke();
      ctx.restore();
    }
    function chip(ctx, x, y, c, a, s) {
      ctx.globalAlpha = a;
      rrect(ctx, x - s / 2, y - s / 2, s, s, 4);
      ctx.fillStyle = col(c); ctx.fill();
      label(ctx, letter(c), x, y + 0.5, fIt(s * 0.72), C.surface, 'center', 'middle');
      ctx.globalAlpha = 1;
    }
    function draw(f, ctx) {
      lay(f);
      if (word.some(function (w) { return w.x === null; })) settle();
      var i, w;
      /* the bulk and the black hole */
      var bg = ctx.createLinearGradient(L.xe, 0, L.xh, 0);
      bg.addColorStop(0, rgba(C.accent, 0.05)); bg.addColorStop(1, rgba(C.accent, 0.0));
      ctx.fillStyle = bg; ctx.fillRect(L.xe, L.top - 8, L.xh - L.xe, L.yb - L.top + 22);
      var hb = ctx.createLinearGradient(L.xh, 0, f.w, 0);
      hb.addColorStop(0, C.horizon); hb.addColorStop(1, mix(C.horizon, C.paper, 0.35));
      ctx.fillStyle = hb; ctx.fillRect(L.xh, L.top - 8, f.w - L.xh - 4, L.yb - L.top + 22);
      ctx.strokeStyle = C.warm; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L.xh, L.top - 8); ctx.lineTo(L.xh, L.yb + 14); ctx.stroke();
      label(ctx, 'horizon', L.xh, L.top - 14, fSans(12.5), C['warm-ink'], 'center', 'bottom');
      label(ctx, L.wide ? 'black hole' : 'BH', (L.xh + f.w - 4) / 2, L.yb + 2, fSans(12), mix(C.paper, C.horizon, 0.15), 'center', 'middle');
      /* the edge */
      ctx.strokeStyle = C.ink; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(L.xe, L.top - 8); ctx.lineTo(L.xe, L.yb + 14); ctx.stroke();
      label(ctx, L.wide ? 'edge: the SYK model' : 'edge', L.xe, L.top - 14, fSans(12.5), C.ink, L.wide ? 'center' : 'left', 'bottom');
      /* the radial line and its sites */
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(L.xe, L.yb); ctx.lineTo(L.xh, L.yb); ctx.stroke();
      for (i = 0; i < NS; i++) { ctx.beginPath(); ctx.arc(X(i), L.yb, 3.2, 0, TAU); ctx.fillStyle = C.surface; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = C.muted; ctx.stroke(); }
      label(ctx, 'deeper into the bulk →', (L.xe + L.xh) / 2, L.yb + 18, fSans(12), C.muted, 'center', 'middle');
      /* the swap attempt moves two particles toward each other and back */
      var off = {}, cross = null;
      if (sw) {
        var dd = Math.sin(Math.PI * Math.min(1, sw.u)) * 0.5 * (sw.b.x - sw.a.x);
        off[sw.a.id] = dd; off[sw.b.id] = -dd;
        var mid = (sw.a.x + sw.b.x) / 2;
        cross = { x: X(mid), y: (Yr(sw.a.r) + Yr(sw.b.r)) / 2, k: smooth((0.5 - Math.abs(sw.u - 0.5)) / 0.18) };
      }
      /* lines of field: black-hole letters first, then particles (deepest first) */
      for (i = word.length - 1; i >= 0; i--) {
        w = word[i];
        var inBH = w.p < 0 && Math.abs(w.x - NS) < 0.02;
        lineOf(ctx, inBH ? L.xh : X(w.x + (off[w.id] || 0)), w.r, w.lab, w.a * (inBH ? 0.8 : 1), inBH);
      }
      ghosts.forEach(function (g) {
        var x = L.xe - easeOut(g.t) * 40;
        chip(ctx, x - 16, Yr(g.r) , g.lab, 1 - g.t, L.rh * 0.86);
      });
      /* the list at the edge, and the black hole's word */
      word.forEach(function (w2) { chip(ctx, L.xe - 16, Yr(w2.r), w2.lab, w2.a, Math.min(16, L.rh * 0.86)); });
      word.forEach(function (w2) { if (w2.p < 0 && Math.abs(w2.x - NS) < 0.4) chip(ctx, L.xh + 16, Yr(w2.r), w2.lab, w2.a * 0.9, Math.min(16, L.rh * 0.86)); });
      if (word.length) {
        var yTop = Yr(word.length - 1) - L.rh * 0.6;
        if (L.wide) {
          label(ctx, 'the list', L.xe - 26, yTop - 6, fSans(12), C['ink-2'], 'right', 'bottom');
          label(ctx, 'front', L.xe - 28, Yr(0), fSans(11.5), C.muted, 'right', 'middle');
        }
      }
      /* particles */
      word.forEach(function (w2) {
        if (w2.p < 0 && Math.abs(w2.x - NS) < 0.02) return;
        var x = X(w2.x + (off[w2.id] || 0)), y = L.yb, a = w2.a;
        if (w2.x < -0.5) a *= clamp01(w2.x + 1.5);
        ctx.globalAlpha = a;
        glow(ctx, x, y, L.pr * 0.7, col(w2.lab), 0.3);
        ctx.beginPath(); ctx.arc(x, y, L.pr, 0, TAU); ctx.fillStyle = col(w2.lab); ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = C.surface; ctx.stroke();
        label(ctx, letter(w2.lab), x, y + 0.5, fIt(L.pr * 1.4), C.surface, 'center', 'middle');
        ctx.globalAlpha = 1;
      });
      ghosts.forEach(function (g) {
        var x = L.xe - 4 - easeOut(g.t) * 30;
        ctx.globalAlpha = 1 - g.t;
        ctx.beginPath(); ctx.arc(x, L.yb, L.pr, 0, TAU); ctx.fillStyle = col(g.lab); ctx.fill();
        ctx.globalAlpha = 1;
      });
      /* the blocked crossing */
      if (cross && cross.k > 0 && sw.a.lab !== sw.b.lab) {
        var s = 7 + 3 * cross.k;
        ctx.save(); ctx.globalAlpha = cross.k;
        ctx.beginPath(); ctx.arc(cross.x, cross.y, s + 6, 0, TAU); ctx.fillStyle = rgba(C.surface, 0.85); ctx.fill();
        ctx.strokeStyle = '#C0392B'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cross.x - s, cross.y - s); ctx.lineTo(cross.x + s, cross.y + s);
        ctx.moveTo(cross.x + s, cross.y - s); ctx.lineTo(cross.x - s, cross.y + s); ctx.stroke();
        ctx.font = fSans(12.5); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineJoin = 'round';
        ctx.lineWidth = 4; ctx.strokeStyle = C.surface; ctx.strokeText('lines can’t cross', cross.x, cross.y - s - 10);
        label(ctx, 'lines can’t cross', cross.x, cross.y - s - 10, fSans(12.5), '#C0392B', 'center', 'bottom');
        ctx.restore();
      }
      /* how the ordinary electric field reads off the picture */
      if (L.wide && word.length) {
        var ex = L.xe + 10;
        label(ctx, 'electric field = ' + word.length + ' lines', ex, L.top + 4, fSans(12), C['ink-2'], 'left', 'middle');
      }
    }
    reset();
    var fig = Figure(el, { draw: draw, step: step });
    swapBtn.addEventListener('click', function () { trySwap(fig); autoClock = 0; fig.redraw(); });
    el.querySelector('.play').addEventListener('click', function () { if (sw && sw.held) sw = null; });
  })();

  /* =====================================================================
     10. Two SYK models joined by one link (open SYK). Identical sides at one temperature, conformal regime:
         the QNMs solve Gamma(D - i x)/Gamma(1 - D - i x) = +-i/ghat, x = omega/2 pi T, ghat = (Omega_star / 2 pi T)^(1-2D),
         with D = 1/q for a Majorana link. Tracks below are exact roots (mpmath), omega in units of Omega*,
         for theta = 2 pi T/Omega* from 5 down to 0.1, poles n = 0..3 (and their mirror images -Re).
     ===================================================================== */
  (function () {
    var el = document.getElementById('fig-link');
    if (!el) return;
    var QD = {"lt0":1.6094379124341003,"lt1":-2.3025850929940455,"n":121,"q":{"4":[[[1.159,-1.682],[1.137,-1.642],[1.115,-1.603],[1.093,-1.565],[1.072,-1.528],[1.051,-1.492],[1.03,-1.458],[1.009,-1.425],[0.989,-1.392],[0.969,-1.361],[0.949,-1.33],[0.93,-1.301],[0.91,-1.272],[0.891,-1.245],[0.873,-1.218],[0.854,-1.192],[0.836,-1.166],[0.817,-1.142],[0.799,-1.118],[0.781,-1.095],[0.764,-1.073],[0.746,-1.051],[0.729,-1.03],[0.712,-1.009],[0.695,-0.989],[0.678,-0.97],[0.662,-0.951],[0.645,-0.933],[0.629,-0.915],[0.613,-0.897],[0.597,-0.88],[0.581,-0.864],[0.565,-0.848],[0.55,-0.832],[0.534,-0.816],[0.519,-0.801],[0.504,-0.786],[0.489,-0.772],[0.474,-0.757],[0.459,-0.743],[0.444,-0.73],[0.43,-0.716],[0.415,-0.702],[0.401,-0.689],[0.387,-0.676],[0.373,-0.663],[0.359,-0.65],[0.345,-0.637],[0.332,-0.624],[0.319,-0.611],[0.306,-0.599],[0.293,-0.586],[0.281,-0.573],[0.269,-0.561],[0.257,-0.548],[0.245,-0.536],[0.234,-0.523],[0.223,-0.511],[0.213,-0.498],[0.203,-0.486],[0.193,-0.474],[0.184,-0.462],[0.175,-0.449],[0.166,-0.438],[0.158,-0.426],[0.15,-0.414],[0.142,-0.403],[0.135,-0.392],[0.129,-0.381],[0.122,-0.37],[0.116,-0.359],[0.11,-0.349],[0.104,-0.339],[0.099,-0.329],[0.094,-0.319],[0.089,-0.31],[0.085,-0.301],[0.081,-0.292],[0.077,-0.283],[0.073,-0.274],[0.069,-0.266],[0.066,-0.258],[0.062,-0.25],[0.059,-0.242],[0.056,-0.235],[0.053,-0.228],[0.051,-0.221],[0.048,-0.214],[0.046,-0.207],[0.043,-0.201],[0.041,-0.195],[0.039,-0.189],[0.037,-0.183],[0.035,-0.177],[0.034,-0.172],[0.032,-0.166],[0.03,-0.161],[0.029,-0.156],[0.028,-0.151],[0.026,-0.146],[0.025,-0.142],[0.024,-0.137],[0.022,-0.133],[0.021,-0.129],[0.02,-0.125],[0.019,-0.121],[0.018,-0.117],[0.018,-0.113],[0.017,-0.11],[0.016,-0.106],[0.015,-0.103],[0.014,-0.1],[0.014,-0.096],[0.013,-0.093],[0.012,-0.09],[0.012,-0.087],[0.011,-0.085],[0.011,-0.082],[0.01,-0.079],[0.01,-0.077],[0.009,-0.074]],[[0.662,-6.288],[0.652,-6.087],[0.643,-5.894],[0.634,-5.706],[0.625,-5.525],[0.616,-5.349],[0.607,-5.179],[0.598,-5.014],[0.59,-4.855],[0.582,-4.701],[0.574,-4.552],[0.566,-4.408],[0.558,-4.268],[0.55,-4.133],[0.543,-4.002],[0.535,-3.876],[0.528,-3.754],[0.521,-3.635],[0.514,-3.521],[0.507,-3.41],[0.501,-3.302],[0.494,-3.199],[0.488,-3.098],[0.482,-3.001],[0.476,-2.907],[0.47,-2.817],[0.464,-2.729],[0.459,-2.644],[0.453,-2.562],[0.448,-2.482],[0.442,-2.406],[0.437,-2.331],[0.432,-2.26],[0.427,-2.191],[0.422,-2.124],[0.418,-2.059],[0.413,-1.997],[0.408,-1.936],[0.404,-1.878],[0.4,-1.822],[0.395,-1.768],[0.391,-1.716],[0.387,-1.666],[0.383,-1.617],[0.379,-1.571],[0.375,-1.526],[0.37,-1.483],[0.366,-1.441],[0.362,-1.401],[0.358,-1.363],[0.353,-1.326],[0.348,-1.291],[0.344,-1.257],[0.339,-1.224],[0.334,-1.193],[0.328,-1.163],[0.323,-1.134],[0.317,-1.106],[0.31,-1.079],[0.304,-1.054],[0.297,-1.029],[0.29,-1.005],[0.282,-0.982],[0.274,-0.959],[0.266,-0.937],[0.257,-0.915],[0.248,-0.894],[0.239,-0.874],[0.23,-0.853],[0.221,-0.833],[0.211,-0.813],[0.201,-0.793],[0.192,-0.774],[0.182,-0.754],[0.173,-0.735],[0.164,-0.715],[0.155,-0.696],[0.147,-0.677],[0.139,-0.658],[0.131,-0.639],[0.124,-0.621],[0.117,-0.603],[0.11,-0.585],[0.104,-0.568],[0.098,-0.551],[0.093,-0.534],[0.088,-0.518],[0.083,-0.502],[0.078,-0.487],[0.074,-0.472],[0.07,-0.457],[0.066,-0.443],[0.062,-0.429],[0.059,-0.416],[0.056,-0.403],[0.053,-0.39],[0.05,-0.378],[0.048,-0.366],[0.045,-0.355],[0.043,-0.344],[0.04,-0.333],[0.038,-0.322],[0.036,-0.312],[0.035,-0.302],[0.033,-0.293],[0.031,-0.283],[0.029,-0.274],[0.028,-0.266],[0.026,-0.257],[0.025,-0.249],[0.024,-0.241],[0.023,-0.233],[0.021,-0.226],[0.02,-0.219],[0.019,-0.212],[0.018,-0.205],[0.018,-0.199],[0.017,-0.192],[0.016,-0.186],[0.015,-0.18],[0.014,-0.174]],[[0.487,-11.261],[0.48,-10.9],[0.472,-10.551],[0.465,-10.213],[0.458,-9.886],[0.452,-9.569],[0.445,-9.263],[0.438,-8.966],[0.432,-8.679],[0.425,-8.401],[0.419,-8.132],[0.413,-7.872],[0.407,-7.62],[0.401,-7.376],[0.395,-7.139],[0.389,-6.911],[0.383,-6.69],[0.378,-6.476],[0.372,-6.268],[0.367,-6.068],[0.362,-5.874],[0.357,-5.686],[0.352,-5.504],[0.347,-5.328],[0.342,-5.158],[0.337,-4.993],[0.333,-4.833],[0.328,-4.679],[0.324,-4.529],[0.319,-4.385],[0.315,-4.245],[0.311,-4.109],[0.307,-3.978],[0.303,-3.851],[0.299,-3.728],[0.295,-3.609],[0.292,-3.494],[0.288,-3.383],[0.284,-3.275],[0.281,-3.171],[0.278,-3.07],[0.275,-2.972],[0.271,-2.878],[0.268,-2.786],[0.265,-2.698],[0.262,-2.612],[0.26,-2.53],[0.257,-2.45],[0.254,-2.372],[0.252,-2.297],[0.249,-2.225],[0.247,-2.155],[0.245,-2.087],[0.243,-2.021],[0.241,-1.958],[0.239,-1.897],[0.237,-1.838],[0.235,-1.781],[0.234,-1.726],[0.232,-1.673],[0.231,-1.621],[0.229,-1.572],[0.228,-1.524],[0.227,-1.479],[0.226,-1.435],[0.225,-1.392],[0.223,-1.351],[0.222,-1.313],[0.221,-1.275],[0.22,-1.24],[0.218,-1.206],[0.216,-1.173],[0.214,-1.142],[0.211,-1.112],[0.208,-1.084],[0.205,-1.057],[0.201,-1.031],[0.196,-1.006],[0.191,-0.982],[0.185,-0.958],[0.178,-0.935],[0.171,-0.912],[0.163,-0.89],[0.156,-0.868],[0.148,-0.845],[0.14,-0.823],[0.132,-0.801],[0.124,-0.779],[0.117,-0.757],[0.11,-0.735],[0.103,-0.714],[0.097,-0.693],[0.091,-0.672],[0.085,-0.652],[0.08,-0.632],[0.075,-0.612],[0.071,-0.594],[0.067,-0.575],[0.063,-0.557],[0.059,-0.54],[0.056,-0.523],[0.053,-0.506],[0.05,-0.49],[0.047,-0.475],[0.044,-0.46],[0.042,-0.446],[0.04,-0.431],[0.037,-0.418],[0.035,-0.405],[0.034,-0.392],[0.032,-0.379],[0.03,-0.367],[0.029,-0.355],[0.027,-0.344],[0.025,-0.333],[0.024,-0.323],[0.023,-0.312],[0.022,-0.302],[0.021,-0.293],[0.02,-0.283],[0.019,-0.274]],[[0.402,-16.255],[0.396,-15.734],[0.39,-15.229],[0.384,-14.741],[0.378,-14.269],[0.372,-13.811],[0.367,-13.368],[0.361,-12.94],[0.355,-12.525],[0.35,-12.123],[0.345,-11.735],[0.34,-11.358],[0.334,-10.994],[0.329,-10.642],[0.324,-10.301],[0.32,-9.971],[0.315,-9.651],[0.31,-9.342],[0.305,-9.042],[0.301,-8.752],[0.296,-8.472],[0.292,-8.2],[0.288,-7.938],[0.283,-7.683],[0.279,-7.437],[0.275,-7.199],[0.271,-6.968],[0.267,-6.745],[0.264,-6.529],[0.26,-6.319],[0.256,-6.117],[0.252,-5.921],[0.249,-5.731],[0.245,-5.548],[0.242,-5.37],[0.239,-5.198],[0.235,-5.032],[0.232,-4.87],[0.229,-4.715],[0.226,-4.564],[0.223,-4.418],[0.22,-4.276],[0.217,-4.139],[0.214,-4.007],[0.211,-3.879],[0.209,-3.755],[0.206,-3.635],[0.204,-3.518],[0.201,-3.406],[0.199,-3.297],[0.196,-3.192],[0.194,-3.09],[0.192,-2.991],[0.19,-2.895],[0.188,-2.803],[0.186,-2.713],[0.184,-2.627],[0.182,-2.543],[0.18,-2.462],[0.178,-2.384],[0.176,-2.308],[0.175,-2.235],[0.173,-2.163],[0.172,-2.095],[0.171,-2.028],[0.169,-1.964],[0.168,-1.902],[0.167,-1.842],[0.166,-1.784],[0.165,-1.728],[0.164,-1.674],[0.164,-1.621],[0.163,-1.571],[0.163,-1.522],[0.162,-1.475],[0.162,-1.43],[0.162,-1.386],[0.162,-1.344],[0.162,-1.304],[0.162,-1.266],[0.162,-1.229],[0.162,-1.194],[0.161,-1.161],[0.161,-1.129],[0.16,-1.099],[0.158,-1.07],[0.156,-1.043],[0.153,-1.017],[0.149,-0.992],[0.144,-0.967],[0.138,-0.944],[0.132,-0.92],[0.125,-0.896],[0.118,-0.873],[0.111,-0.849],[0.104,-0.826],[0.098,-0.802],[0.091,-0.779],[0.085,-0.756],[0.08,-0.733],[0.074,-0.711],[0.07,-0.689],[0.065,-0.667],[0.061,-0.647],[0.058,-0.627],[0.054,-0.607],[0.051,-0.588],[0.048,-0.569],[0.045,-0.551],[0.042,-0.534],[0.04,-0.517],[0.038,-0.501],[0.036,-0.485],[0.034,-0.469],[0.032,-0.454],[0.03,-0.44],[0.028,-0.426],[0.027,-0.412],[0.025,-0.399],[0.024,-0.386],[0.023,-0.374]]],"6":[[[1.254,-1.074],[1.24,-1.05],[1.226,-1.027],[1.212,-1.005],[1.199,-0.983],[1.185,-0.963],[1.172,-0.943],[1.159,-0.924],[1.146,-0.906],[1.133,-0.889],[1.12,-0.872],[1.107,-0.856],[1.095,-0.841],[1.083,-0.826],[1.07,-0.812],[1.058,-0.799],[1.046,-0.786],[1.034,-0.774],[1.022,-0.762],[1.01,-0.751],[0.999,-0.741],[0.987,-0.731],[0.976,-0.721],[0.964,-0.712],[0.953,-0.704],[0.942,-0.696],[0.931,-0.689],[0.92,-0.682],[0.909,-0.676],[0.898,-0.67],[0.888,-0.664],[0.877,-0.659],[0.867,-0.655],[0.857,-0.651],[0.846,-0.647],[0.836,-0.644],[0.826,-0.642],[0.816,-0.64],[0.807,-0.638],[0.797,-0.637],[0.788,-0.637],[0.778,-0.637],[0.769,-0.638],[0.761,-0.639],[0.752,-0.641],[0.744,-0.643],[0.737,-0.647],[0.729,-0.65],[0.723,-0.655],[0.717,-0.66],[0.713,-0.665],[0.709,-0.671],[0.707,-0.677],[0.705,-0.682],[0.705,-0.687],[0.705,-0.692],[0.706,-0.695],[0.708,-0.698],[0.709,-0.7],[0.71,-0.701],[0.711,-0.702],[0.712,-0.702],[0.713,-0.702],[0.713,-0.703],[0.713,-0.703],[0.713,-0.703],[0.713,-0.702],[0.713,-0.702],[0.712,-0.703],[0.712,-0.703],[0.712,-0.703],[0.711,-0.703],[0.711,-0.703],[0.711,-0.703],[0.71,-0.704],[0.71,-0.704],[0.71,-0.704],[0.71,-0.704],[0.71,-0.705],[0.709,-0.705],[0.709,-0.705],[0.709,-0.705],[0.709,-0.705],[0.709,-0.705],[0.709,-0.705],[0.709,-0.706],[0.709,-0.706],[0.709,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.706],[0.708,-0.707],[0.708,-0.707],[0.708,-0.707],[0.708,-0.707],[0.708,-0.707],[0.708,-0.707],[0.708,-0.707],[0.708,-0.707],[0.708,-0.707],[0.708,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707],[0.707,-0.707]],[[0.428,-5.786],[0.424,-5.598],[0.419,-5.416],[0.415,-5.24],[0.411,-5.07],[0.407,-4.905],[0.403,-4.745],[0.399,-4.591],[0.395,-4.441],[0.391,-4.296],[0.387,-4.156],[0.384,-4.02],[0.38,-3.888],[0.376,-3.761],[0.373,-3.637],[0.369,-3.518],[0.366,-3.402],[0.362,-3.29],[0.359,-3.182],[0.355,-3.076],[0.352,-2.975],[0.349,-2.876],[0.346,-2.78],[0.343,-2.688],[0.34,-2.598],[0.337,-2.511],[0.334,-2.427],[0.331,-2.345],[0.328,-2.266],[0.325,-2.189],[0.322,-2.115],[0.32,-2.042],[0.317,-1.972],[0.314,-1.904],[0.312,-1.838],[0.309,-1.774],[0.306,-1.712],[0.304,-1.651],[0.301,-1.593],[0.299,-1.535],[0.296,-1.48],[0.294,-1.425],[0.291,-1.372],[0.288,-1.321],[0.285,-1.27],[0.282,-1.221],[0.278,-1.173],[0.274,-1.126],[0.27,-1.08],[0.265,-1.035],[0.259,-0.991],[0.252,-0.948],[0.244,-0.906],[0.235,-0.867],[0.226,-0.829],[0.215,-0.793],[0.205,-0.759],[0.194,-0.727],[0.183,-0.698],[0.173,-0.67],[0.163,-0.644],[0.154,-0.619],[0.145,-0.596],[0.137,-0.573],[0.129,-0.552],[0.121,-0.532],[0.114,-0.513],[0.107,-0.495],[0.101,-0.477],[0.095,-0.461],[0.09,-0.445],[0.085,-0.429],[0.08,-0.414],[0.075,-0.4],[0.071,-0.387],[0.067,-0.373],[0.063,-0.361],[0.06,-0.349],[0.056,-0.337],[0.053,-0.326],[0.05,-0.315],[0.048,-0.304],[0.045,-0.294],[0.042,-0.284],[0.04,-0.275],[0.038,-0.266],[0.036,-0.257],[0.034,-0.249],[0.032,-0.24],[0.03,-0.233],[0.029,-0.225],[0.027,-0.218],[0.025,-0.21],[0.024,-0.204],[0.023,-0.197],[0.021,-0.191],[0.02,-0.184],[0.019,-0.178],[0.018,-0.172],[0.017,-0.167],[0.016,-0.162],[0.015,-0.156],[0.015,-0.151],[0.014,-0.146],[0.013,-0.141],[0.012,-0.137],[0.012,-0.133],[0.011,-0.128],[0.011,-0.124],[0.01,-0.12],[0.009,-0.116],[0.009,-0.112],[0.008,-0.109],[0.008,-0.105],[0.007,-0.102],[0.007,-0.099],[0.007,-0.095],[0.006,-0.092],[0.006,-0.089],[0.006,-0.086],[0.005,-0.084]],[[0.282,-10.809],[0.279,-10.461],[0.276,-10.124],[0.273,-9.799],[0.27,-9.483],[0.267,-9.178],[0.264,-8.883],[0.262,-8.596],[0.259,-8.319],[0.256,-8.051],[0.253,-7.792],[0.251,-7.541],[0.248,-7.298],[0.245,-7.062],[0.243,-6.835],[0.24,-6.614],[0.238,-6.401],[0.235,-6.194],[0.233,-5.994],[0.231,-5.8],[0.228,-5.613],[0.226,-5.431],[0.223,-5.256],[0.221,-5.086],[0.219,-4.921],[0.216,-4.761],[0.214,-4.607],[0.212,-4.458],[0.21,-4.313],[0.208,-4.173],[0.205,-4.038],[0.203,-3.906],[0.201,-3.779],[0.199,-3.656],[0.197,-3.537],[0.195,-3.422],[0.193,-3.31],[0.191,-3.202],[0.189,-3.098],[0.187,-2.996],[0.185,-2.898],[0.183,-2.803],[0.181,-2.711],[0.18,-2.622],[0.178,-2.535],[0.176,-2.452],[0.174,-2.37],[0.172,-2.292],[0.17,-2.216],[0.168,-2.142],[0.167,-2.071],[0.165,-2.002],[0.163,-1.935],[0.161,-1.87],[0.159,-1.807],[0.157,-1.746],[0.155,-1.687],[0.153,-1.629],[0.151,-1.573],[0.149,-1.52],[0.147,-1.467],[0.144,-1.416],[0.142,-1.367],[0.14,-1.32],[0.137,-1.273],[0.134,-1.228],[0.131,-1.185],[0.128,-1.143],[0.125,-1.102],[0.122,-1.063],[0.118,-1.025],[0.115,-0.988],[0.111,-0.953],[0.107,-0.918],[0.103,-0.885],[0.099,-0.854],[0.095,-0.823],[0.091,-0.794],[0.087,-0.766],[0.083,-0.739],[0.079,-0.713],[0.076,-0.688],[0.072,-0.664],[0.068,-0.641],[0.065,-0.619],[0.062,-0.598],[0.058,-0.577],[0.055,-0.557],[0.052,-0.538],[0.05,-0.52],[0.047,-0.503],[0.045,-0.486],[0.042,-0.469],[0.04,-0.454],[0.038,-0.439],[0.036,-0.424],[0.034,-0.41],[0.032,-0.396],[0.03,-0.383],[0.029,-0.37],[0.027,-0.358],[0.026,-0.346],[0.024,-0.335],[0.023,-0.324],[0.022,-0.313],[0.021,-0.303],[0.02,-0.293],[0.018,-0.284],[0.018,-0.274],[0.017,-0.265],[0.016,-0.257],[0.015,-0.248],[0.014,-0.24],[0.013,-0.233],[0.013,-0.225],[0.012,-0.218],[0.011,-0.211],[0.011,-0.204],[0.01,-0.197],[0.01,-0.191],[0.009,-0.185]],[[0.219,-15.818],[0.216,-15.31],[0.214,-14.818],[0.212,-14.342],[0.209,-13.881],[0.207,-13.435],[0.205,-13.004],[0.203,-12.586],[0.201,-12.181],[0.199,-11.79],[0.196,-11.411],[0.194,-11.044],[0.192,-10.689],[0.19,-10.346],[0.188,-10.013],[0.186,-9.691],[0.184,-9.379],[0.182,-9.078],[0.18,-8.786],[0.178,-8.503],[0.176,-8.229],[0.174,-7.965],[0.173,-7.708],[0.171,-7.46],[0.169,-7.22],[0.167,-6.987],[0.165,-6.762],[0.164,-6.545],[0.162,-6.334],[0.16,-6.13],[0.159,-5.932],[0.157,-5.741],[0.155,-5.556],[0.153,-5.376],[0.152,-5.203],[0.15,-5.035],[0.149,-4.872],[0.147,-4.715],[0.146,-4.562],[0.144,-4.415],[0.142,-4.272],[0.141,-4.134],[0.14,-4.0],[0.138,-3.87],[0.137,-3.745],[0.135,-3.624],[0.134,-3.506],[0.132,-3.392],[0.131,-3.282],[0.129,-3.175],[0.128,-3.072],[0.127,-2.972],[0.125,-2.875],[0.124,-2.782],[0.122,-2.691],[0.121,-2.603],[0.12,-2.518],[0.118,-2.435],[0.117,-2.356],[0.116,-2.278],[0.114,-2.203],[0.113,-2.131],[0.112,-2.061],[0.11,-1.993],[0.109,-1.927],[0.108,-1.863],[0.106,-1.801],[0.105,-1.741],[0.103,-1.683],[0.102,-1.627],[0.1,-1.573],[0.099,-1.52],[0.097,-1.469],[0.095,-1.419],[0.094,-1.371],[0.092,-1.325],[0.09,-1.28],[0.088,-1.236],[0.086,-1.194],[0.084,-1.153],[0.082,-1.114],[0.08,-1.075],[0.077,-1.038],[0.075,-1.003],[0.072,-0.968],[0.07,-0.935],[0.067,-0.903],[0.065,-0.872],[0.062,-0.842],[0.06,-0.813],[0.057,-0.785],[0.055,-0.759],[0.052,-0.733],[0.05,-0.708],[0.048,-0.684],[0.045,-0.661],[0.043,-0.639],[0.041,-0.617],[0.039,-0.597],[0.037,-0.577],[0.035,-0.557],[0.034,-0.539],[0.032,-0.521],[0.03,-0.504],[0.029,-0.487],[0.027,-0.471],[0.026,-0.455],[0.024,-0.44],[0.023,-0.426],[0.022,-0.412],[0.021,-0.398],[0.02,-0.385],[0.019,-0.373],[0.018,-0.36],[0.017,-0.349],[0.016,-0.337],[0.015,-0.326],[0.014,-0.316],[0.013,-0.305],[0.013,-0.295],[0.012,-0.286]]]}};
    var slider = el.querySelector('input[type=range]');
    var outT = el.querySelector('[data-out="T"]'), outG = el.querySelector('[data-out="G"]');
    var st = { q: '4' };
    var LT0 = QD.lt0, LT1 = QD.lt1, NT = QD.n;
    var lt = LT0, sweeping = true, phase = 0, PERIOD = 18, L = {};
    var RE = 1.75, IM0 = -2.15, IM1 = 0.3;
    var dots = { sys: [], bath: [] }, chords = [];
    for (var i = 0; i < 10; i++) {
      dots.sys.push({ ph: Math.random() * TAU, w: 1 + Math.random() * 2 });
      dots.bath.push({ ph: Math.random() * TAU, w: 1 + Math.random() * 2 });
    }
    function D() { return st.q === '4' ? 0.25 : 1 / 6; }
    function at(track, l) {
      var u = (LT0 - l) / (LT0 - LT1) * (NT - 1), k = Math.max(0, Math.min(NT - 2, Math.floor(u))), f = u - k;
      var a = track[k], b = track[k + 1];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    function heat() { return clamp01((lt - LT1) / (LT0 - LT1)); }
    function readout() {
      var th = Math.exp(lt), g = -at(QD.q[st.q][0], lt)[1];
      outT.textContent = th < 1 ? th.toFixed(2) : th.toFixed(1);
      outG.textContent = g.toFixed(2);
      slider.value = (lt / Math.LN10).toFixed(3);
    }
    function step(f, dt) {
      if (sweeping) {
        phase += dt / PERIOD;
        lt = (LT0 + LT1) / 2 + (LT0 - LT1) / 2 * Math.cos(TAU * phase);
        readout();
      }
      if (Math.random() < dt * 6) chords.push({ c: Math.random() < 0.5 ? 'sys' : 'bath', i: (Math.random() * 10) | 0, j: (Math.random() * 10) | 0, k: (Math.random() * 10) | 0, t: 0 });
      chords.forEach(function (c) { c.t += dt / 0.9; });
      chords = chords.filter(function (c) { return c.t < 1; });
    }
    function lay(f) {
      if (f.w >= 640) {
        var sw = f.w * 0.2;
        L.R = Math.min(sw * 0.34, f.h * 0.15);
        L.sys = [sw / 2 + 6, f.h * 0.28]; L.bath = [sw / 2 + 6, f.h * 0.7];
        L.p = { x0: sw + 34, x1: f.w * 0.6, y0: 30, y1: f.h - 30 };
        L.b = { x0: f.w * 0.6 + 66, x1: f.w - 14, y0: 30, y1: f.h - 48 };
        L.wide = true;
      } else {
        var top = f.h * 0.2;
        L.R = Math.min(f.w * 0.11, top * 0.34);
        L.sys = [f.w * 0.27, top * 0.55]; L.bath = [f.w * 0.73, top * 0.55];
        L.p = { x0: 10, x1: f.w - 10, y0: top + 24, y1: f.h * 0.62 };
        L.b = { x0: 50, x1: f.w - 12, y0: f.h * 0.62 + 46, y1: f.h - 44 };
        L.wide = false;
      }
      var p = L.p, s = Math.min((p.x1 - p.x0) / (2 * RE), (p.y1 - p.y0) / (IM1 - IM0));
      L.s = s; L.ox = (p.x0 + p.x1) / 2; L.oy = p.y0 + IM1 * s + ((p.y1 - p.y0) - (IM1 - IM0) * s) / 2;
    }
    function PX(re) { return L.ox + re * L.s; }
    function PY(im) { return L.oy - im * L.s; }
    function cluster(ctx, f, key, cen, name, sub) {
      var hc = mix(C.accent, C.warm, heat()), R = L.R, t = f.t;
      glow(ctx, cen[0], cen[1], R * 0.9, hc, key === 'sys' ? 0.22 : 0.12);
      var pts = dots[key].map(function (d, i) {
        var a = -Math.PI / 2 + TAU * i / 10, j = 1.2 + 2.6 * heat();
        return [cen[0] + R * Math.cos(a) + j * Math.sin(t * d.w * 3 + d.ph), cen[1] + R * Math.sin(a) + j * Math.cos(t * d.w * 2.6 + d.ph)];
      });
      ctx.lineWidth = 1; ctx.strokeStyle = rgba(C.muted, 0.18);
      for (var i = 0; i < 10; i++) for (var j = i + 1; j < 10; j++) { ctx.beginPath(); ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[j][0], pts[j][1]); ctx.stroke(); }
      chords.forEach(function (c) {
        if (c.c !== key) return;
        var a = Math.sin(Math.PI * c.t) * 0.7, A = pts[c.i], B = pts[c.j], K = pts[c.k];
        ctx.strokeStyle = rgba(hc, a); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(K[0], K[1]); ctx.stroke();
      });
      pts.forEach(function (q) {
        ctx.beginPath(); ctx.arc(q[0], q[1], 3.6, 0, TAU);
        ctx.fillStyle = key === 'sys' ? C.ink : C.muted; ctx.fill();
      });
      if (key === 'bath') {
        ctx.beginPath(); ctx.arc(cen[0], cen[1], R + 9, 0, TAU);
        ctx.fillStyle = rgba(C.paper, 0.35); ctx.fill();
        ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = C.muted; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      }
      return pts;
    }
    function draw(f, ctx) {
      lay(f);
      var i, n, q = st.q, tracks = QD.q[q], th = Math.exp(lt), d = D();
      /* left: two SYK models and the link */
      var ps = cluster(ctx, f, 'sys', L.sys), pb = cluster(ctx, f, 'bath', L.bath);
      var A = L.wide ? ps[5] : ps[2], B = L.wide ? pb[0] : pb[7];
      ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      var u = 0.5 - 0.5 * Math.cos(TAU * f.t / 1.6);
      glow(ctx, A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, 4, C.accent, 0.8);
      if (L.wide) {
        label(ctx, 'system', L.sys[0], L.sys[1] - L.R - 14, fSans(12.5), C.ink, 'center', 'bottom');
        label(ctx, 'bath, traced out', L.bath[0], L.bath[1] + L.R + 12, fSans(12.5), C['ink-2'], 'center', 'top');
        runs(ctx, [['one link, ', fSans(12)], ['h', fIt(14)]], (A[0] + B[0]) / 2 + 10, (A[1] + B[1]) / 2 + 4, C['ink-2'], 'left');
        label(ctx, 'SYK' + q, L.sys[0], L.sys[1] + 4, fMono(11), C['ink-2'], 'center', 'middle');
      } else {
        label(ctx, 'system', L.sys[0], L.sys[1] + L.R + 14, fSans(12), C.ink, 'center', 'top');
        label(ctx, 'bath, traced out', L.bath[0], L.bath[1] + L.R + 14, fSans(12), C['ink-2'], 'center', 'top');
        runs(ctx, [['link ', fSans(11.5)], ['h', fIt(13)]], (A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - 8, C['ink-2'], 'center');
      }
      /* middle: the complex frequency plane */
      var p = L.p;
      ctx.save(); ctx.beginPath(); ctx.rect(p.x0, p.y0 - 6, p.x1 - p.x0, p.y1 - p.y0 + 12); ctx.clip();
      hline(ctx, p.x0, p.x1, PY(0), C.muted);
      ctx.save(); ctx.setLineDash([3, 4]); ctx.strokeStyle = C.rule; ctx.beginPath(); ctx.moveTo(PX(0) + 0.5, p.y0); ctx.lineTo(PX(0) + 0.5, p.y1); ctx.stroke(); ctx.restore();
      [-1, -2].forEach(function (v) { label(ctx, v + 'i', PX(0) + 5, PY(v), fMono(10.5), C.muted, 'left', 'middle'); });
      [-1, 1].forEach(function (v) { label(ctx, String(v), PX(v), PY(0) + 5, fMono(10.5), C.muted, 'center', 'top'); });
      /* where each mode goes as it cools */
      tracks.forEach(function (tr) {
        [1, -1].forEach(function (sg) {
          ctx.beginPath();
          tr.forEach(function (z, k) { var x = PX(sg * z[0]), y = PY(z[1]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
          ctx.strokeStyle = rgba(C.muted, 0.35); ctx.lineWidth = 1.2; ctx.stroke();
        });
      });
      /* the two towers on the axis at this temperature */
      for (n = 0; n < 4; n++) {
        var yt = PY(-th * (n + d)), ys = PY(-th * (n + 1 - d));
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(PX(0), yt, 5, 0, TAU); ctx.strokeStyle = C.accent; ctx.stroke();
        ctx.beginPath(); ctx.arc(PX(0), ys, 5, 0, TAU); ctx.strokeStyle = C.warm; ctx.stroke();
      }
      if (q === '6') {
        [1, -1].forEach(function (sg) {
          ctx.save(); ctx.setLineDash([3, 3]); ctx.lineWidth = 1.4; ctx.strokeStyle = C['ink-2'];
          ctx.beginPath(); ctx.arc(PX(sg * Math.SQRT1_2), PY(-Math.SQRT1_2), 10, 0, TAU); ctx.stroke(); ctx.restore();
        });
        label(ctx, 'resonance', PX(Math.SQRT1_2), PY(-Math.SQRT1_2) + 14, fSans(12), C['ink-2'], 'center', 'top');
      }
      /* the poles now */
      for (n = tracks.length - 1; n >= 0; n--) {
        var z = at(tracks[n], lt);
        [1, -1].forEach(function (sg) {
          var x = PX(sg * z[0]), y = PY(z[1]), r = n === 0 ? 6.5 : 5;
          if (n === 0) glow(ctx, x, y, 7, C.accent, 0.35);
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = C.accent; ctx.fill();
          ctx.lineWidth = 1.4; ctx.strokeStyle = C.surface; ctx.stroke();
        });
      }
      ctx.restore();
      label(ctx, 'frequency ω', p.x1, PY(0) - 6, fSans(12), C['ink-2'], 'right', 'bottom');
      label(ctx, 'decays faster ↓', L.wide ? p.x1 : p.x1, p.y1, fSans(12), C.muted, 'right', 'bottom');
      /* right: damping of the first mode against temperature */
      var b = L.b;
      var bx = function (l) { return b.x0 + (b.x1 - b.x0) * (l - LT1) / (LT0 - LT1); };
      var by = function (v) { return b.y1 - (b.y1 - b.y0) * v / 1.8; };
      [0.5, 1, 1.5].forEach(function (v) { hline(ctx, b.x0, b.x1, by(v), C.rule); label(ctx, v.toFixed(1), b.x0 - 7, by(v), fMono(11), C.muted, 'right', 'middle'); });
      frame(ctx, b);
      [0.1, 0.3, 1, 3].forEach(function (v) { label(ctx, String(v), bx(Math.log(v)), b.y1 + 7, fMono(11), C.muted, 'center', 'top'); });
      runs(ctx, [['hotter →   2π', fSans(12.5)], ['T', fIt(14)], [' / Ω', fSans(12.5)], ['*', fSans(10), 4]], (b.x0 + b.x1) / 2, b.y1 + 36, C['ink-2'], 'center');
      if (b.x0 > 50) yTitle(ctx, 'how fast it decays', b.x0 - 40, (b.y0 + b.y1) / 2);
      else label(ctx, 'how fast the first mode decays', b.x0, b.y0 - 10, fSans(12.5), C['ink-2'], 'left', 'bottom');
      ['4', '6'].forEach(function (qq) {
        var tr = QD.q[qq][0], on = qq === q;
        ctx.beginPath();
        tr.forEach(function (z, k) { var l = LT0 - (LT0 - LT1) * k / (NT - 1), x = bx(l), y = by(-z[1]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.strokeStyle = on ? C.accent : rgba(C.muted, 0.6); ctx.lineWidth = on ? 2.6 : 1.4; ctx.stroke();
        var lq = qq === '6' ? LT1 : Math.log(0.4), zq = at(tr, lq);
        runs(ctx, [['q', fIt(14)], [' = ' + qq, fSans(12)]], bx(lq) + (qq === '6' ? 4 : -4), by(-zq[1]) - 9, on ? C['accent-ink'] : C.muted, qq === '6' ? 'left' : 'right');
      });
      if (q === '6') {
        ctx.save(); ctx.setLineDash([5, 4]); hline(ctx, b.x0, b.x1, by(Math.SQRT1_2), C.muted); ctx.restore();
        var lm = Math.log(1.33);
        label(ctx, '← colder, yet', bx(lm), by(0.637) + 14, fSans(12), C['warm-ink'], 'right', 'top');
        label(ctx, 'decays faster!', bx(lm), by(0.637) + 29, fSans(12), C['warm-ink'], 'right', 'top');
        label(ctx, 'resonance', bx(LT0) - 2, by(Math.SQRT1_2) - 5, fSans(11.5), C.muted, 'right', 'bottom');
      }
      var g0 = -at(tracks[0], lt)[1];
      ctx.strokeStyle = rgba(C.accent, 0.22); ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(bx(lt), b.y0); ctx.lineTo(bx(lt), b.y1); ctx.stroke();
      ctx.beginPath(); ctx.arc(bx(lt), by(g0), 6, 0, TAU); ctx.fillStyle = C.accent; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = C.surface; ctx.stroke();
    }
    var fig = Figure(el, { draw: draw, step: step });
    segs(el, st, function () { readout(); fig.redraw(); });
    slider.addEventListener('input', function () { sweeping = false; lt = +slider.value * Math.LN10; readout(); fig.redraw(); });
    el.querySelector('.play').addEventListener('click', function () {
      if (fig.playing && !sweeping) { sweeping = true; phase = Math.acos(Math.max(-1, Math.min(1, (lt - (LT0 + LT1) / 2) / ((LT0 - LT1) / 2)))) / TAU; }
    });
    readout();
  })();
})();
