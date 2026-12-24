// Cycle Strength Lab: the full simulation against the short formula.
(function () {
  'use strict';
  var form = document.getElementById('cycForm');
  if (!form) return;
  var C = window.CycleModel, T = window.LabTools, $ = function (id) { return document.getElementById(id); };
  var input = { gain: $('in-gain'), tilt: $('in-tilt'), latitude: $('in-latitude'), inflow: $('in-inflow'), decay: $('in-decay') };
  var DECAY = [0, 40, 20, 10, 5], CYCLES = 30, MAXT = 2.5, DOTS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];
  var cvField = $('cvField'), cvCycles = $('cvCycles'), cvGain = $('cvGain'), token = 0, timer, known = {}, run = null;

  function options() {
    var F = C.REFERENCE;
    return { tilt: F.tilt * input.tilt.value / 100, latitude: F.latitude * input.latitude.value / 100, inflow: F.inflow * input.inflow.value / 100, decay: DECAY[input.decay.value] };
  }
  function labels() {
    $('out-gain').textContent = '× ' + (+input.gain.value).toFixed(1);
    ['tilt', 'latitude', 'inflow'].forEach(function (k) { $('out-' + k).textContent = +input[k].value ? input[k].value + '%' : 'off'; });
    var d = DECAY[input.decay.value], text = d ? 'fades in ' + d + ' years' : 'does not fade';
    $('out-decay').textContent = text; input.decay.setAttribute('aria-valuetext', text);
    form.querySelectorAll('[data-set]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-set').split(',').every(function (v, i) { return +input[Object.keys(input)[i]].value === +v; }));
    });
  }

  // One 11-year cycle is calculated per slice, so the page stays responsive.
  function start() {
    var mine = ++token, o = options(), gain = +input.gain.value, key = JSON.stringify(o), k = known[key];
    if (!k) { k = known[key] = C.constants(o); k.dots = []; }
    run = { o: o, gain: gain, k: k, full: [], short: C.map(gain, CYCLES, k.r, o), fan: fan(o, k.r) };
    var B = C.empty(), strength = 1, sign = 1;
    $('cycStatus').textContent = 'Calculating…';
    draw();
    (function slice() {
      if (mine !== token) return;
      if (run.full.length < CYCLES) {
        run.full.push(strength);
        B = C.cycle(B, strength, sign, o);
        var D = C.dipole(B) / k.a;
        strength = gain * Math.abs(D); sign = D ? -Math.sign(D) : -sign;
      } else if (k.dots.length < DOTS.length) {
        k.dots.push(C.dipole(C.cycle(C.empty(), DOTS[k.dots.length], 1, o)) / k.a);
      } else { verdict(); draw(); return; }
      draw(); setTimeout(slice, 0);
    })();
  }

  // Where the formula settles, for every growth value on the slider.
  function fan(o, r) {
    var out = [], lo = +input.gain.min, hi = +input.gain.max;
    for (var i = 0; i <= 250; i++) {
      var g = lo + (hi - lo) * i / 250;
      C.map(g, 460, r, o).slice(-60).forEach(function (t) { out.push([g, t]); });
    }
    return out;
  }
  function verdict() {
    var late = run.full.slice(-12), hi = Math.max.apply(null, late), lo = Math.min.apply(null, late), text;
    var two = late.every(function (v, i) { return i < 2 || Math.abs(v - late[i - 2]) < 0.03 * hi; });
    if (hi > 50) text = 'The cycles grow without limit.';
    else if (hi < 0.05 || (late[11] < late[0] * 0.8 && late.every(function (v, i) { return !i || v < late[i - 1]; }))) text = 'The cycles fade away.';
    else if (hi - lo < 0.03 * hi) text = 'Every cycle ends up equally strong.';
    else if (two) text = 'Strong and weak cycles take turns.';
    else text = 'The cycles keep changing in strength.';
    $('cycStatus').textContent = text;
  }

  // ---- Drawing ----
  function theme() {
    var dark = T.rgb('--c-gray-900')[0] > 128;
    return { text: T.css('--c-gray-600'), strong: T.css('--c-gray-900'), axis: T.css('--c-gray-400'), grid: T.css('--c-gray-200'),
      full: dark ? '#fbbf24' : '#b45309', short: dark ? '#a5b4fc' : '#4338ca' };
  }
  function nice(v) { return [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 1000].filter(function (s) { return v / s <= 5; })[0] || 1e4; }
  function frame(cv, c, x, top, xName, yName) {
    var s = T.canvas(cv), g = s.ctx, o = { g: g, x0: 48, x1: s.w - 12, y0: 10, y1: s.h - 36 }, step = nice(top);
    o.X = function (v) { return o.x0 + (v - x.lo) / (x.hi - x.lo) * (o.x1 - o.x0); };
    o.Y = function (v) { return o.y1 - v / top * (o.y1 - o.y0); };
    g.lineWidth = 1; g.fillStyle = c.text; g.textBaseline = 'middle'; g.textAlign = 'right';
    for (var v = 0; v <= top * 1.0001; v += step) {
      g.strokeStyle = c.grid; g.beginPath(); g.moveTo(o.x0, o.Y(v)); g.lineTo(o.x1, o.Y(v)); g.stroke();
      g.fillText(+v.toFixed(1), o.x0 - 6, o.Y(v));
    }
    g.textAlign = 'center'; g.textBaseline = 'top';
    x.ticks.forEach(function (t) { g.fillText(t, o.X(t), o.y1 + 5); });
    g.fillText(xName, (o.x0 + o.x1) / 2, o.y1 + 20);
    g.save(); g.translate(11, (o.y0 + o.y1) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillText(yName, 0, 0); g.restore();
    g.strokeStyle = c.axis; g.strokeRect(o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0);
    g.save(); g.beginPath(); g.rect(o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0); g.clip();
    return o;
  }
  function dot(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }

  function drawField(c) {
    var o = run.o, P = function (t) { return t * C.efficiency(t, o); }, top = 0, t, best = 0;
    for (t = 0; t <= MAXT; t += 0.01) if (P(t) > top) { top = P(t); best = t; }
    var f = frame(cvField, c, { lo: 0, hi: MAXT + 0.08, ticks: [0, 0.5, 1, 1.5, 2, 2.5] }, Math.max(0.5, top * 1.35), 'strength of the cycle (1 = average)', 'polar field left behind'), g = f.g;
    g.strokeStyle = c.axis; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(f.X(0), f.Y(0)); g.lineTo(f.X(MAXT + 0.1), f.Y(MAXT + 0.1)); g.stroke(); g.setLineDash([]);
    g.strokeStyle = c.short; g.lineWidth = 2.5; g.beginPath();
    for (t = 0; t <= MAXT; t += 0.02) g.lineTo(f.X(t), f.Y(P(t)));
    g.stroke();
    g.fillStyle = c.full; run.k.dots.forEach(function (d, i) { dot(g, f.X(DOTS[i]), f.Y(d), 4); });
    g.restore();
    $('cycBest').textContent = best > MAXT - 0.02 ? 'none: stronger is always better' : best.toFixed(1) + ' × average';
  }
  function drawCycles(c) {
    var top = Math.min(1e6, 1.12 * Math.max.apply(null, run.full.concat(run.short.slice(0, CYCLES), 0.5)));
    var f = frame(cvCycles, c, { lo: 0, hi: CYCLES + 1, ticks: [1, 5, 10, 15, 20, 25, 30] }, top, 'cycle number', 'strength'), g = f.g, w = Math.max(3, (f.x1 - f.x0) / (CYCLES + 1) * 0.6);
    g.fillStyle = c.full; run.full.forEach(function (v, i) { g.fillRect(f.X(i + 1) - w / 2, f.Y(v), w, f.y1 - f.Y(v)); });
    g.strokeStyle = g.fillStyle = c.short; g.lineWidth = 1.5; g.beginPath();
    run.short.forEach(function (v, i) { g.lineTo(f.X(i + 1), f.Y(v)); }); g.stroke();
    run.short.forEach(function (v, i) { dot(g, f.X(i + 1), f.Y(v), 2.5); });
    g.restore();
  }
  function drawGain(c) {
    var top = Math.min(20, 1.1 * Math.max.apply(null, run.fan.map(function (p) { return p[1]; }).concat(0.5)));
    var f = frame(cvGain, c, { lo: +input.gain.min, hi: +input.gain.max, ticks: [1, 2, 3, 4, 5, 6] }, top, 'growth of a weak cycle', 'strength'), g = f.g;
    g.fillStyle = c.short; run.fan.forEach(function (p) { g.fillRect(f.X(p[0]) - 0.7, f.Y(p[1]) - 0.7, 1.4, 1.4); });
    g.strokeStyle = c.strong; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(f.X(run.gain), f.y0); g.lineTo(f.X(run.gain), f.y1); g.stroke(); g.setLineDash([]);
    g.fillStyle = c.full; run.full.slice(-10).forEach(function (v) { if (run.full.length === CYCLES) dot(g, f.X(run.gain), f.Y(v), 3.5); });
    g.restore();
  }
  function draw() {
    if (!run) return;
    var c = theme();
    drawField(c); drawCycles(c); drawGain(c);
    $('cycKept').textContent = Math.round(100 * run.k.r) + '%';
  }

  Object.keys(input).forEach(function (k) { input[k].addEventListener('input', function () { labels(); clearTimeout(timer); timer = setTimeout(start, 150); }); });
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-set]');
    if (!b) return;
    b.getAttribute('data-set').split(',').forEach(function (v, i) { input[Object.keys(input)[i]].value = v; });
    labels(); start();
  });

  T.readInputs(input); labels(); start(); T.onTheme(draw);
  T.share({
    file: 'cycle-strength-lab.png',
    params: function () { var p = {}; Object.keys(input).forEach(function (k) { p[k] = input[k].value; }); return p; },
    picture: function () {
      return { title: 'Cycle Strength Lab', notes: ['Growth ' + $('out-gain').textContent + ', tilt ' + $('out-tilt').textContent + ', latitude ' + $('out-latitude').textContent + ', inflows ' + $('out-inflow').textContent + ', old field ' + $('out-decay').textContent, $('cycStatus').textContent + ' Orange: full simulation. Purple: short formula.'],
        plots: [{ title: 'Polar field left behind by one cycle', canvas: cvField }, { title: 'One cycle after another', canvas: cvCycles }, { title: 'Where the cycles settle, for each growth value', canvas: cvGain }] };
    }
  });
})();
