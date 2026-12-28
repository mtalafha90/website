// PINN Lab: train a network on a few measurements and an equation.
(function () {
  'use strict';
  var form = document.getElementById('pinnForm');
  if (!form) return;
  var T = window.LabTools, P = window.PINN, $ = function (id) { return document.getElementById(id); };
  var KEYS = ['problem', 'data', 'cover', 'noise', 'physics', 'points', 'find', 'layers', 'width', 'act', 'steps', 'rate'], TEXT = { problem: 1, act: 1 };
  var SPRING = { problem: 'spring', data: 12, cover: 0.4, noise: 0.03, physics: 1, points: 60, find: 0, layers: 3, width: 20, act: 'sine', steps: 4000, rate: 0.005 };
  var SUN = { problem: 'sun', data: 200, cover: 0.5, noise: 0.03, physics: 3, points: 150, find: 0, layers: 3, width: 20, act: 'sine', steps: 6000, rate: 0.015 };
  var PRESETS = {
    'spring-plain': [SPRING, { physics: 0 }], 'spring-pinn': [SPRING, {}], 'spring-find': [SPRING, { find: 1, data: 20, cover: 0.6 }],
    'sun-plain': [SUN, { physics: 0 }], 'sun-pinn': [SUN, {}], 'sun-find': [SUN, { find: 1, physics: 1, cover: 1 }]
  };
  var ABOUT = {
    spring: '<p>A weight swings on a spring and slowly comes to rest. We measure where it is, but only during the first part of the movement.</p><p class="pinn-eq">u″ + 2 × damping × u′ + 4 u = 0</p><p>Here <em>u</em> is the position, <em>u′</em> its speed and <em>u″</em> its acceleration. The rule says: the spring pulls the weight back, and friction slows it down.</p><p><strong>Can be unknown:</strong> the damping (true value 0.2).</p>',
    sun: '<p>Magnetic field leaves old sunspot groups and moves across the Sun’s surface. In a few years it builds new magnetic poles. We measure the field only at some places and times.</p><p class="pinn-eq">change of field = carried by the flow + spread by diffusion</p><p>This is the <strong>flux transport equation</strong>. A slow flow from the equator to the poles carries the field. Its top speed here is 10 m/s, and the diffusion is 500 km²/s. The Sun is treated as the same all the way round, so only latitude and time matter.</p><p><strong>Can be unknown:</strong> the flow speed (true value 10 m/s).</p>'
  };
  var ACT = { sine: 'sine', tanh: 'tanh', sigmoid: 'sigmoid' };
  var inp = {}, c, run, trainer = null, timer = 0, seed = 0, runs = [];
  KEYS.forEach(function (k) { inp[k] = $('in-' + k); });
  function read() { var o = {}; KEYS.forEach(function (k) { o[k] = TEXT[k] ? inp[k].value : Number(inp[k].value); }); return o; }
  function set(v) { Object.keys(v).forEach(function (k) { if (Array.prototype.some.call(inp[k].options, function (o) { return o.value === String(v[k]); })) inp[k].value = String(v[k]); }); }
  function pct(v) { v *= 100; return v >= 1000 ? 'over 1,000%' : (v < 9.95 ? v.toFixed(1) : Math.round(v)) + '%'; }
  function small(v) { return v >= 0.01 ? v.toFixed(3) : v.toExponential(1).replace('e-', ' × 10^-').replace(/\^-(\d+)/, '<sup>−$1</sup>'); }
  function kText(k, p) { return p === 'sun' ? k.toFixed(1) + ' m/s' : k.toFixed(3); }
  function noun(p) { return p === 'sun' ? 'flow speed' : 'damping'; }

  // ---- Pictures ----
  function drawSpring() {
    var s = T.canvas($('cvAnswer')), g = s.ctx, x0 = 34, x1 = s.w - 8, y0 = s.h - 30, y1 = 24, f = P.exact('spring'), n = 240, pts = new Float64Array(2 * n), i;
    var X = function (t) { return x0 + (x1 - x0) * t / 10; }, Y = function (u) { return (y0 + y1) / 2 - (y0 - y1) / 2 * u / 1.3; };
    g.fillStyle = T.css('--c-indigo-50'); g.fillRect(X(0), y1, X(10 * c.cover) - X(0), y0 - y1);
    g.fillStyle = T.css('--c-gray-700'); g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('measured', X(0) + 5, y1 + 4);
    if (c.cover < 0.85) g.fillText('no measurements', X(10 * c.cover) + 5, y1 + 4);
    g.strokeStyle = T.css('--c-gray-200'); g.lineWidth = 1; g.textBaseline = 'middle'; g.textAlign = 'right';
    [-1, 0, 1].forEach(function (u) { g.beginPath(); g.moveTo(x0, Y(u)); g.lineTo(x1, Y(u)); g.stroke(); g.fillText(String(u).replace('-', '−'), x0 - 6, Y(u)); });
    g.textAlign = 'center'; g.textBaseline = 'top'; for (i = 0; i <= 10; i += 2) g.fillText(i, X(i), y0 + 3); g.fillText('time (seconds)', (x0 + x1) / 2, y0 + 16);
    for (i = 0; i < n; i++) pts[2 * i] = 10 * i / (n - 1);
    var u = run.net.forward(pts, 1)[0];
    g.save(); g.beginPath(); g.rect(x0, y1, x1 - x0, y0 - y1); g.clip();
    [[function (i) { return f(pts[2 * i]); }, '--c-gray-500', 2, [6, 4]], [function (i) { return u[i]; }, '--c-indigo-600', 3, []]].forEach(function (q) {
      g.strokeStyle = T.css(q[1]); g.lineWidth = q[2]; g.setLineDash(q[3]); g.beginPath();
      for (var i = 0; i < n; i++) g[i ? 'lineTo' : 'moveTo'](X(pts[2 * i]), Y(q[0](i))); g.stroke();
    });
    g.setLineDash([]); g.restore();
    for (i = 0; i < run.data.y.length; i++) { g.fillStyle = '#ea580c'; g.beginPath(); g.arc(X(run.data.pts[2 * i]), Y(run.data.y[i]), 4, 0, 7); g.fill(); g.strokeStyle = T.css('--c-white'); g.lineWidth = 1; g.stroke(); }
    key(g, x0, 10, [['#ea580c', 'measurements', 1], [T.css('--c-gray-500'), 'true answer'], [T.css('--c-indigo-600'), 'network']]);
  }
  function key(g, x, y, items) {
    g.textAlign = 'left'; g.textBaseline = 'middle';
    items.forEach(function (k) { g.fillStyle = k[0]; if (k[2]) { g.beginPath(); g.arc(x + 6, y, 4, 0, 7); g.fill(); } else g.fillRect(x, y - 2, 12, 3); g.fillStyle = T.css('--c-gray-700'); g.fillText(k[1], x + 17, y); x += g.measureText(k[1]).width + 32; });
  }
  function paint(v, i, im) { // blue: negative, white: zero, red: positive
    var t = Math.max(-1, Math.min(1, v / 1.6)), q = Math.pow(Math.abs(t), 0.8), e = t > 0 ? [185, 28, 28] : [29, 78, 216];
    for (var j = 0; j < 3; j++) im.data[4 * i + j] = 255 + (e[j] - 255) * q; im.data[4 * i + 3] = 255;
  }
  var truthMap;
  function drawSun() {
    var s = T.canvas($('cvAnswer')), g = s.ctx, nx = 72, ny = 60, two = s.w > 520, H = Math.PI / 2, pts = new Float64Array(2 * nx * ny), i, j;
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) { pts[2 * (j * nx + i)] = H - Math.PI * (j + 0.5) / ny; pts[2 * (j * nx + i) + 1] = 4 * (i + 0.5) / nx; }
    if (!truthMap) { var f = P.exact('sun'); truthMap = new Float64Array(nx * ny); for (i = 0; i < nx * ny; i++) truthMap[i] = f(pts[2 * i], pts[2 * i + 1]); }
    var u = run.net.forward(pts, 1)[0], gap = 14, x0 = 34, w = two ? (s.w - x0 - gap - 4) / 2 : s.w - x0 - 4, h = two ? s.h - 58 : (s.h - 92) / 2;
    [[truthMap, 'True answer, with the measurements'], [u, 'What the network says']].forEach(function (m, k) {
      var X0 = x0 + (two ? k * (w + gap) : 0), Y0 = 20 + (two ? 0 : k * (h + 24)), cv = document.createElement('canvas'), q, im;
      cv.width = nx; cv.height = ny; q = cv.getContext('2d'); im = q.createImageData(nx, ny);
      for (var i = 0; i < nx * ny; i++) paint(m[0][i], i, im);
      q.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(cv, X0, Y0, w, h);
      g.strokeStyle = T.css('--c-gray-400'); g.lineWidth = 1; g.strokeRect(X0, Y0, w, h);
      g.fillStyle = T.css('--c-gray-900'); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(m[1], X0, 9 + Y0 - 20, w);
      g.fillStyle = T.css('--c-gray-700');
      if (!k || !two) { g.textAlign = 'right'; [['90°', 0.03], ['0°', 0.5], ['−90°', 0.97]].forEach(function (l) { g.fillText(l[0], X0 - 4, Y0 + h * l[1]); }); }
      if (k || two) { g.textAlign = 'center'; [0, 1, 2, 3, 4].forEach(function (t) { g.fillText(t, X0 + w * (0.02 + 0.96 * t / 4), Y0 + h + 9); }); g.fillText('time (years)', X0 + w / 2, Y0 + h + 23); }
      if (!k) { g.fillStyle = '#111827'; for (i = 0; i < run.data.y.length; i++) { g.beginPath(); g.arc(X0 + w * run.data.pts[2 * i + 1] / 4, Y0 + h * (H - run.data.pts[2 * i]) / Math.PI, 1.4, 0, 7); g.fill(); } }
      if (c.cover < 1) { g.strokeStyle = '#111827'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X0 + w * c.cover, Y0); g.lineTo(X0 + w * c.cover, Y0 + h); g.stroke(); g.setLineDash([]); }
    });
  }
  function axes(id, lo, hi, ticks) {
    var s = T.canvas($(id)), g = s.ctx, a = { g: g, x0: 44, x1: s.w - 10, y0: s.h - 30, y1: 24 };
    a.X = function (v) { return a.x0 + (a.x1 - a.x0) * v / c.steps; }; a.Y = function (v) { return a.y0 - (a.y0 - a.y1) * (v - lo) / (hi - lo); };
    g.lineWidth = 1; g.textBaseline = 'middle';
    ticks.forEach(function (t) { g.strokeStyle = T.css('--c-gray-200'); g.beginPath(); g.moveTo(a.x0, a.Y(t[0])); g.lineTo(a.x1, a.Y(t[0])); g.stroke(); g.fillStyle = T.css('--c-gray-700'); g.textAlign = 'right'; g.fillText(t[1], a.x0 - 5, a.Y(t[0])); });
    [0, 0.5, 1].forEach(function (t) { g.textAlign = t === 0 ? 'left' : t === 1 ? 'right' : 'center'; g.fillText((t * c.steps).toLocaleString('en-GB'), a.X(t * c.steps), a.y0 + 9); });
    g.textAlign = 'center'; g.fillText('training steps', (a.x0 + a.x1) / 2, a.y0 + 22);
    return a;
  }
  function line(a, f, colour, dash) {
    var g = a.g; g.save(); g.beginPath(); g.rect(a.x0, a.y1, a.x1 - a.x0, a.y0 - a.y1); g.clip();
    g.strokeStyle = colour; g.lineWidth = 2.5; g.setLineDash(dash || []); g.beginPath();
    run.history.forEach(function (h, i) { g[i ? 'lineTo' : 'moveTo'](a.X(h.step), a.Y(f(h))); }); g.stroke(); g.restore();
  }
  function drawLoss() {
    var log = function (v) { return Math.log10(Math.max(1e-7, v)); }, a = axes('cvLoss', -6, 2, [[-6, '10⁻⁶'], [-4, '10⁻⁴'], [-2, '0.01'], [0, '1'], [2, '100']]);
    line(a, function (h) { return log(h.data); }, '#ea580c'); line(a, function (h) { return log(h.physics); }, T.css('--c-indigo-600'), [6, 4]);
    key(a.g, a.x0, 10, [['#ea580c', 'measurements'], [T.css('--c-indigo-600'), 'physics (dashed)']]);
  }
  function drawFind() {
    if (!c.find) return;
    var sun = c.problem === 'sun', top = sun ? 15 : 0.8, truth = P.PROBLEMS[c.problem].unknown.truth, a = axes('cvFind', 0, top, sun ? [[0, '0'], [5, '5'], [10, '10'], [15, '15']] : [[0, '0'], [0.2, '0.2'], [0.4, '0.4'], [0.6, '0.6'], [0.8, '0.8']]);
    a.g.strokeStyle = T.css('--c-gray-500'); a.g.lineWidth = 2; a.g.setLineDash([6, 4]); a.g.beginPath(); a.g.moveTo(a.x0, a.Y(truth)); a.g.lineTo(a.x1, a.Y(truth)); a.g.stroke(); a.g.setLineDash([]);
    line(a, function (h) { return h.k; }, '#059669');
    key(a.g, a.x0, 10, [['#059669', 'network’s value'], [T.css('--c-gray-500'), 'true value']]);
  }
  function drawAll() {
    if (c.problem === 'sun') drawSun(); else drawSpring();
    drawLoss(); drawFind();
    var h = run.history[run.history.length - 1];
    $('missData').innerHTML = h ? small(h.data) : '–'; $('missPhysics').innerHTML = h ? small(h.physics) : '–';
    $('missNote').textContent = c.physics ? '' : 'Not used: the network never sees the rule.';
  }

  // ---- Settings and training ----
  function describe(o) { return (o.problem === 'sun' ? 'Sun' : 'Spring') + ', ' + o.data + ' measurements (' + Math.round(100 * o.cover) + '% of the time), ' + (o.physics ? 'physics × ' + o.physics : 'no physics') + ', ' + o.layers + ' × ' + o.width + ' ' + ACT[o.act] + (o.find && o.physics ? ', ' + noun(o.problem) + ' unknown' : ''); }
  function stop() { clearTimeout(timer); trainer = null; $('pinnTrain').hidden = false; $('pinnStop').hidden = true; $('pinnProgress').hidden = true; }
  function build() {
    stop(); c = read(); if (!c.physics) c.find = 0;
    inp.find.disabled = inp.points.disabled = !c.physics;
    document.querySelectorAll('[data-preset]').forEach(function (b) {
      var p = PRESETS[b.getAttribute('data-preset')], w = Object.assign({}, p[0], p[1]);
      b.setAttribute('aria-pressed', KEYS.every(function (k) { return c[k] === w[k] || (!c.physics && k === 'points'); }));
    });
    run = new P.Trainer(c, ++seed);
    $('about').innerHTML = ABOUT[c.problem]; $('findBox').hidden = !c.find; $('findTitle').textContent = 'Finding the unknown ' + noun(c.problem);
    $('answerTitle').innerHTML = c.problem === 'sun' ? 'The Sun’s magnetic field <span>(red: positive; blue: negative; dashed line: measurements end)</span>' : 'The swinging spring <span>(position against time)</span>';
    $('cvAnswer').className = 'w-full ' + (c.problem === 'sun' ? 'pinn-maps' : 'h-72');
    $('cvAnswer').setAttribute('aria-label', c.problem === 'sun' ? 'Two maps of latitude against time: the true magnetic field and the network’s answer. The error is given in the text above.' : 'Graph of position against time: measurements, true answer and the network’s answer. The error is given in the text above.');
    $('pinnFacts').innerHTML = 'The network has <strong>' + run.net.params.toLocaleString('en-GB') + '</strong> numbers to learn.';
    $('pinnStatus').textContent = 'Ready to train.'; drawAll();
  }
  function start() {
    if (run.step) run = new P.Trainer(c, ++seed);
    trainer = run; var last = 0;
    $('pinnTrain').hidden = true; $('pinnStop').hidden = false; $('pinnStop').focus(); $('pinnProgress').hidden = false; $('pinnStatus').textContent = 'Training…';
    (function slice() {
      var over = trainer.work(30), now = Date.now();
      $('pinnProgress').value = trainer.step / c.steps;
      if (over) { finish(); return; }
      if (now - last > 250) { last = now; drawAll(); }
      timer = setTimeout(slice, 0);
    })();
  }
  function finish() {
    var back = document.activeElement === $('pinnStop'), e = run.error(), known = c.find;
    stop(); if (back) $('pinnTrain').focus(); drawAll();
    $('pinnStatus').textContent = (run.done ? 'Done' : 'Stopped') + ': the error is ' + pct(e) + '.' + (known ? ' The network found a ' + noun(c.problem) + ' of ' + kText(run.net.k, c.problem) + '. The true value is ' + kText(P.PROBLEMS[c.problem].unknown.truth, c.problem) + '.' : '');
    runs.unshift([describe(c), run.step.toLocaleString('en-GB'), known ? kText(run.net.k, c.problem) : '–', pct(e)]); runs = runs.slice(0, 10);
    $('runs').innerHTML = runs.map(function (r) { return '<tr class="border-t border-gray-200"><td class="py-2 pr-3">' + r[0] + '</td><td class="py-2 px-3 text-right tabular-nums">' + r[1] + '</td><td class="py-2 px-3 text-right tabular-nums">' + r[2] + '</td><td class="py-2 pl-3 text-right tabular-nums font-semibold">' + r[3] + '</td></tr>'; }).join('');
    $('runsBox').hidden = false;
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('change', function (e) {
    if (e.target === inp.problem) set(inp.problem.value === 'sun' ? SUN : SPRING); // start from settings that suit the problem
    build();
  });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-preset]'); if (!b) return;
    var p = PRESETS[b.getAttribute('data-preset')]; set(Object.assign({}, p[0], p[1])); build();
  });
  $('pinnTrain').addEventListener('click', start);
  $('pinnStop').addEventListener('click', function () { if (trainer) finish(); });

  var q = new URLSearchParams(location.search), given = {};
  KEYS.forEach(function (k) { if (q.get(k)) given[k] = q.get(k); });
  set(q.get('problem') === 'sun' ? SUN : SPRING); set(given); build(); T.onTheme(drawAll);
  T.share({
    file: 'pinn-lab.png', params: read,
    picture: function () {
      var plots = [{ title: c.problem === 'sun' ? 'The Sun’s magnetic field' : 'The swinging spring', canvas: $('cvAnswer') }, { title: 'How far off the network is', canvas: $('cvLoss') }];
      if (c.find) plots.push({ title: $('findTitle').textContent, canvas: $('cvFind') });
      return { title: 'Physics-Informed Neural Network Lab', notes: [describe(c), run.step ? 'Error ' + pct(run.error()) + ' after ' + run.step.toLocaleString('en-GB') + ' training steps' : 'Not trained yet'], plots: plots };
    }
  });
})();
