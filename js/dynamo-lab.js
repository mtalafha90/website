// Solar Dynamo Lab: runs the coupled model and draws it while it is calculated.
(function () {
  'use strict';
  var form = document.getElementById('dynForm');
  if (!form) return;
  var D = window.DynamoModel, T = window.LabTools, $ = function (id) { return document.getElementById(id); };
  var YEARS = 120, STEPS = Math.round(YEARS / D.STEP_YEARS), KEEP = 3, SECONDS = 20, NR = D.NR, NT = D.NT;
  var TOO_MANY = 1000; // regions per month: far beyond the Sun, so the run is stopped
  var input = { rate: $('in-rate'), scatter: $('in-scatter') }, time = $('in-t'), cvSun = $('cvSun'), cvField = $('cvField'), cvSpots = $('cvSpots');
  var seed = 5, run, token = 0, pos = 1, playing = false, last = null, timer;

  function labels() {
    $('out-rate').textContent = input.rate.value + '%';
    $('out-scatter').textContent = +input.scatter.value ? input.scatter.value + '%' : 'none';
  }

  // ---- Calculation, in short slices so that the page stays responsive ----
  function start() {
    var mine = ++token, model = D.create({ flow: D.BEST.flow, spread: D.BEST.spread, rate: D.BEST.rate * input.rate.value / 100, scatter: input.scatter.value / 100, seed: seed });
    run = { n: 0, dipole: [], count: [], surface: [], spots: [], A: [], B: [], topA: 1e-9, topB: 1, lastBorn: 0, done: false };
    play(false); pos = 1; time.value = 1; time.disabled = true; $('dynPlay').disabled = true;
    $('dynStatus').textContent = 'Calculating ' + YEARS + ' years…';
    (function slice() {
      if (mine !== token) return;
      var stop = performance.now() + 24;
      while (run.n < STEPS && performance.now() < stop) {
        var born = model.step(), year = (run.n + 1) * D.STEP_YEARS;
        run.dipole.push(model.dipole()); run.count.push(born.length); run.surface.push(Float32Array.from(model.surface));
        if (born.length) run.lastBorn = year;
        for (var k = 0; k < born.length; k += 4) run.spots.push([year, born[k].lat]);
        if (run.n % KEEP === 0) {
          run.A.push(Float32Array.from(model.A)); run.B.push(Float32Array.from(model.B));
          for (var i = 0; i < model.B.length; i++) { var b = Math.abs(model.B[i]); if (b > run.topB) run.topB = b; }
          for (i = 0; i < NR; i++) for (var j = 1; j < NT - 1; j++) run.topA = Math.max(run.topA, Math.abs(flux(model.A, i, j)));
        }
        run.n++;
        if (born.length / (D.STEP_YEARS * 12) > TOO_MANY) { run.wild = year; break; }
      }
      if (run.n >= STEPS || run.wild) finish(model);
      draw();
      if (!run.done) requestAnimationFrame(slice);
    })();
  }
  function flux(A, i, j) { return A[i * NT + j] * (D.R0 + i * (1 - D.R0) / (NR - 1)) * Math.sin(j * Math.PI / (NT - 1)); }

  function smooth(a, h) {
    var sum = [0]; a.forEach(function (v) { sum.push(sum[sum.length - 1] + v); });
    return a.map(function (_, i) { var p = Math.max(0, i - h), q = Math.min(a.length, i + h + 1); return (sum[q] - sum[p]) / (q - p); });
  }
  function finish(model) {
    run.done = true; time.disabled = false; $('dynPlay').disabled = false;
    var stopped = !run.wild && run.lastBorn < YEARS - 4 && Math.max.apply(null, Array.from(model.deep, Math.abs)) < 200;
    var end = stopped ? run.lastBorn + 4 : YEARS, d = smooth(run.dipole, 9), flips = [];
    for (var i = 1; i < d.length; i++) if (d[i] * d[i - 1] < 0 && i * D.STEP_YEARS < end) flips.push(i * D.STEP_YEARS);
    $('dynFlips').textContent = flips.length;
    $('dynPeriod').textContent = flips.length > 1 ? ((flips[flips.length - 1] - flips[0]) / (flips.length - 1)).toFixed(1) + ' years' : '–';
    $('dynStatus').textContent = run.wild ? 'This run was stopped in year ' + Math.round(run.wild) + ': its field grew far beyond anything seen on the Sun.' : stopped
      ? 'This dynamo died in year ' + Math.round(run.lastBorn) + ': its field became too weak to make sunspots.'
      : 'This dynamo was still running after ' + YEARS + ' years.';
  }

  // ---- Drawing ----
  var STOPS = [[33, 102, 172], [146, 197, 222], null, [244, 165, 130], [178, 24, 43]];
  function theme() {
    var dark = T.rgb('--c-gray-900')[0] > 128;
    return { text: T.css('--c-gray-600'), strong: T.css('--c-gray-900'), axis: T.css('--c-gray-400'), grid: T.css('--c-gray-200'), mid: dark ? [30, 38, 54] : [247, 247, 247],
      red: dark ? '#f87171' : '#b91c1c', blue: dark ? '#60a5fa' : '#1d4ed8', spots: dark ? '#fbbf24' : '#b45309', polar: dark ? '#c4b5fd' : '#5b3fa3' };
  }
  function colour(x, mid, out, o) { // x from -1 (blue) to 1 (red)
    var p = (Math.max(-1, Math.min(1, x)) + 1) * 2, i = Math.min(3, Math.floor(p)), f = p - i, a = STOPS[i] || mid, b = STOPS[i + 1] || mid;
    for (var k = 0; k < 3; k++) out[o + k] = a[k] + (b[k] - a[k]) * f;
    out[o + 3] = 255;
  }

  // Half a disc, seen as a slice: which grid cell lies under each pixel.
  var PX = 240, cells = [], half = document.createElement('canvas');
  half.width = PX; half.height = 2 * PX;
  for (var y = 0; y < 2 * PX; y++) for (var x = 0; x < PX; x++) {
    var X = (x + 0.5) / PX, Y = 1 - (y + 0.5) / PX, r = Math.sqrt(X * X + Y * Y);
    if (r < D.R0 || r > 1) continue;
    var fi = Math.min(NR - 1.001, (r - D.R0) / (1 - D.R0) * (NR - 1)), fj = Math.min(NT - 1.001, Math.acos(Y / r) / Math.PI * (NT - 1));
    cells.push([(y * PX + x) * 4, (fi | 0) * NT + (fj | 0), fi % 1, fj % 1]);
  }
  function drawSun(step, c) {
    var s = T.canvas(cvSun), g = s.ctx, R = Math.min(s.h / 2 - 6, s.w / 2 - 8), cx = s.w / 2, cy = s.h / 2, n = Math.min(run.B.length - 1, Math.floor(step / KEEP));
    var A = run.A[n], B = run.B[n], hc = half.getContext('2d'), img = hc.createImageData(PX, 2 * PX), limit = 0.25 * run.topB;
    cells.forEach(function (q) {
      var k = q[1], u = q[2], v = q[3];
      colour(((B[k] * (1 - v) + B[k + 1] * v) * (1 - u) + (B[k + NT] * (1 - v) + B[k + NT + 1] * v) * u) / limit, c.mid, img.data, q[0]);
    });
    hc.putImageData(img, 0, 0);
    g.drawImage(half, cx, cy - R, R, 2 * R);
    // Field lines on the left: equal steps of magnetic flux.
    var gap = run.topA / 12;
    [[c.red, 1], [c.blue, -1]].forEach(function (p) {
      g.strokeStyle = p[0]; g.lineWidth = 1.5; g.beginPath();
      for (var i = 0; i < NR - 1; i++) for (var j = 0; j < NT - 1; j++) {
        var v = [flux(A, i, j), flux(A, i + 1, j), flux(A, i + 1, j + 1), flux(A, i, j + 1)].map(function (w) { return w * p[1] / gap - 0.5; });
        var lo = Math.max(0, Math.ceil(Math.min.apply(null, v))), hi = Math.floor(Math.max.apply(null, v));
        for (var level = lo; level <= hi; level++) {
          var pts = [];
          for (var e = 0; e < 4; e++) {
            var a = v[e] - level, b = v[(e + 1) % 4] - level;
            if ((a < 0) === (b < 0)) continue;
            var f = a / (a - b), di = [f, 1, 1 - f, 0][e], dj = [0, f, 1, 1 - f][e], rr = (D.R0 + (i + di) * (1 - D.R0) / (NR - 1)) * R, th = (j + dj) * Math.PI / (NT - 1);
            pts.push([cx - rr * Math.sin(th), cy - rr * Math.cos(th)]);
          }
          for (e = 0; e + 1 < pts.length; e += 2) { g.moveTo(pts[e][0], pts[e][1]); g.lineTo(pts[e + 1][0], pts[e + 1][1]); }
        }
      }
      g.stroke();
    });
    g.strokeStyle = c.axis; g.lineWidth = 1;
    [R, R * D.R0].forEach(function (q) { g.beginPath(); g.arc(cx, cy, q, 0, 7); g.stroke(); });
    g.setLineDash([3, 3]); g.beginPath(); g.arc(cx, cy, R * 0.7, 0, 7); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    g.fillStyle = c.text; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('core,', cx - R * 0.25, cy - 13); g.fillText('not', cx - R * 0.25, cy); g.fillText('modelled', cx - R * 0.25, cy + 13);
  }

  var LEFT = 44, RIGHT = 44;
  function frame(cv, c, step) {
    var s = T.canvas(cv), o = { g: s.ctx, x0: LEFT, x1: s.w - RIGHT, y0: 8, y1: s.h - 34 }, g = s.ctx;
    o.X = function (year) { return o.x0 + year / YEARS * (o.x1 - o.x0); };
    g.fillStyle = c.text; g.textAlign = 'center'; g.textBaseline = 'top';
    for (var t = 0; t <= YEARS; t += 20) g.fillText(t, o.X(t), o.y1 + 5);
    g.fillText('years', (o.x0 + o.x1) / 2, o.y1 + 18);
    o.finish = function () {
      g.strokeStyle = c.axis; g.lineWidth = 1; g.strokeRect(o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0);
      var x = o.X((step + 1) * D.STEP_YEARS); g.strokeStyle = c.strong; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, o.y0); g.lineTo(x, o.y1); g.stroke(); g.setLineDash([]);
    };
    return o;
  }
  var heat = document.createElement('canvas'), heatKey = '';
  function drawField(step, c) {
    var o = frame(cvField, c, step), g = o.g, key = token + '|' + run.n + '|' + c.mid;
    if (key !== heatKey) {
      heatKey = key; heat.width = STEPS; heat.height = NT;
      var h = heat.getContext('2d'), img = h.createImageData(run.n, NT);
      run.surface.forEach(function (row, i) { for (var j = 0; j < NT; j++) colour(row[j] / 15, c.mid, img.data, 4 * (j * run.n + i)); });
      h.putImageData(img, 0, 0);
    }
    g.fillStyle = 'rgb(' + c.mid + ')'; g.fillRect(o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0);
    g.drawImage(heat, 0, 0, STEPS, NT, o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0);
    g.fillStyle = c.spots;
    run.spots.forEach(function (p) { g.fillRect(o.X(p[0]) - 0.6, o.y0 + (90 - p[1]) / 180 * (o.y1 - o.y0) - 0.6, 1.2, 1.2); });
    g.fillStyle = c.text; g.textAlign = 'right'; g.textBaseline = 'middle';
    [[90, '90°N', 6], [45, '45°N', 0], [0, '0°', 0], [-45, '45°S', 0], [-90, '90°S', -6]].forEach(function (l) { g.fillText(l[1], o.x0 - 6, o.y0 + (90 - l[0]) / 180 * (o.y1 - o.y0) + l[2]); });
    o.finish();
  }
  function perMonth() { return smooth(run.count.map(function (n) { return n / (D.STEP_YEARS * 12); }), 6); }
  function drawSpots(step, c) {
    var o = frame(cvSpots, c, step), g = o.g, n = perMonth(), d = run.dipole;
    var top = Math.max(50, Math.ceil(Math.max.apply(null, n) / 50) * 50), lim = Math.max(2, Math.ceil(Math.max.apply(null, d.map(Math.abs)))), mid = (o.y0 + o.y1) / 2;
    g.strokeStyle = c.grid; g.beginPath(); g.moveTo(o.x0, mid); g.lineTo(o.x1, mid); g.stroke();
    var path = function (a, Y) { g.beginPath(); a.forEach(function (v, i) { g[i ? 'lineTo' : 'moveTo'](o.X((i + 1) * D.STEP_YEARS), Y(v)); }); };
    g.fillStyle = c.spots; g.globalAlpha = 0.35; path(n, function (v) { return o.y1 - v / top * (o.y1 - o.y0); });
    g.lineTo(o.X(run.n * D.STEP_YEARS), o.y1); g.lineTo(o.X(D.STEP_YEARS), o.y1); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = c.polar; g.lineWidth = 2; path(d, function (v) { return mid - v / lim * (o.y1 - o.y0) / 2; }); g.stroke();
    g.textBaseline = 'middle'; g.textAlign = 'right'; g.fillStyle = c.spots; g.fillText(top, o.x0 - 6, o.y0 + 5); g.fillText('0', o.x0 - 6, o.y1 - 5);
    g.textAlign = 'left'; g.fillStyle = c.polar; g.fillText('+' + lim + ' G', o.x1 + 5, o.y0 + 5); g.fillText('0', o.x1 + 5, mid); g.fillText('−' + lim + ' G', o.x1 + 5, o.y1 - 5);
    o.finish();
  }
  function draw() {
    if (!run || !run.n) return;
    var step = Math.min(run.n - 1, Math.round(pos * (STEPS - 1))), c = theme(), d = run.dipole[step];
    drawSun(step, c); drawField(step, c); drawSpots(step, c);
    var year = (step + 1) * D.STEP_YEARS;
    $('out-t').textContent = Math.round(year); time.setAttribute('aria-valuetext', 'Year ' + Math.round(year));
    $('dynSpots').textContent = Math.round(perMonth()[step]);
    $('dynPolar').textContent = (d < 0 ? '−' : '+') + Math.abs(d).toFixed(1) + ' G';
  }

  function tick(ts) {
    if (!playing) return;
    if (last !== null) { pos = Math.min(1, pos + (ts - last) / 1000 / SECONDS); time.value = pos; draw(); if (pos >= 1) return play(false); }
    last = ts; requestAnimationFrame(tick);
  }
  function play(on) {
    if (on && pos >= 1) pos = 0;
    playing = on; last = null;
    $('dynPlay').innerHTML = '<i class="fas ' + (on ? 'fa-pause' : 'fa-play') + '" aria-hidden="true"></i> ' + (on ? 'Pause' : 'Play');
    if (on) requestAnimationFrame(tick);
  }

  $('dynPlay').addEventListener('click', function () { play(!playing); });
  $('dynNew').addEventListener('click', function () { seed = 1 + Math.floor(Math.random() * 99999); start(); });
  time.addEventListener('input', function () { play(false); pos = +time.value; draw(); });
  Object.keys(input).forEach(function (k) { input[k].addEventListener('input', function () { labels(); clearTimeout(timer); timer = setTimeout(start, 250); }); });
  form.addEventListener('submit', function (e) { e.preventDefault(); });

  T.readInputs(input);
  var asked = parseInt(new URLSearchParams(location.search).get('seed'), 10);
  if (asked > 0 && asked < 1e9) seed = asked;
  labels(); start(); T.onTheme(draw);
  T.share({
    file: 'solar-dynamo-lab.png',
    params: function () { return { rate: input.rate.value, scatter: input.scatter.value, seed: seed }; },
    picture: function () {
      return { title: 'Solar Dynamo Lab', notes: ['Emergence rate ' + $('out-rate').textContent + ', random tilt ' + $('out-scatter').textContent + ', run ' + seed + ', shown at year ' + $('out-t').textContent, $('dynStatus').textContent],
        plots: [{ title: 'Inside the Sun (left: field lines; right: field wrapped around the Sun)', canvas: cvSun }, { title: 'Surface field (dots: sunspot regions)', canvas: cvField }, { title: 'Sunspot regions per month (shaded) and polar field (line)', canvas: cvSpots }] };
    }
  });
})();
