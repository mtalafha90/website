// Binary star viewer: GL 765.2 on the sky and its radial velocities.
(function () {
  'use strict';
  var form = document.getElementById('orbitForm');
  if (!form) return;
  var O = window.OrbitModel, D = window.GL765, T = window.LabTools, FIT = D.elements;
  var $ = function (id) { return document.getElementById(id); };
  var input = { e: $('in-e'), i: $('in-i'), w: $('in-w') }, time = $('in-t');
  var START = 1983.5, el, phase = 0, playing = false, last = null, SECONDS = 14;
  var FITTED = { e: +FIT.e.toFixed(2), i: Math.round(FIT.i), w: Math.round(FIT.w) };

  function atFit() { return Object.keys(input).every(function (k) { return +input[k].value === FITTED[k]; }); }
  function read() {
    el = atFit() ? FIT : O.reshape(FIT, { e: +input.e.value, i: +input.i.value, w: +input.w.value });
    $('out-e').textContent = (+input.e.value).toFixed(2);
    $('out-i').textContent = input.i.value + '°';
    $('out-w').textContent = input.w.value + '°';
    $('orbitMode').textContent = atFit() ? 'Showing the orbit fitted by PySVOrbit.' : 'Showing your own orbit. Compare it with the measurements.';
  }

  function colours() {
    var dark = T.rgb('--c-gray-900')[0] > 128;
    return { text: T.css('--c-gray-600'), axis: T.css('--c-gray-400'), grid: T.css('--c-gray-200'), orbit: T.css('--c-gray-500'),
      s1: dark ? '#60a5fa' : '#1d4ed8', s2: dark ? '#f87171' : '#b91c1c', pt: dark ? '#fbbf24' : '#b45309' };
  }

  var sky = $('cvSky'), rv = $('cvRv');
  function drawSky(now, c) {
    var s = T.canvas(sky), g = s.ctx, R = 0.32, k = Math.min(s.w, s.h) / (2 * R), cx = s.w / 2, cy = s.h / 2;
    var X = function (east) { return cx - east * k; }, Y = function (north) { return cy - north * k; }; // north up, east left
    g.strokeStyle = c.grid; g.lineWidth = 1;
    [0.1, 0.2, 0.3].forEach(function (r) { g.beginPath(); g.arc(cx, cy, r * k, 0, 7); g.stroke(); });
    g.fillStyle = c.text; g.textAlign = 'center'; g.textBaseline = 'middle';
    [0.1, 0.2, 0.3].forEach(function (r) { g.fillText(r.toFixed(1) + '″', cx + r * k * 0.71 + 10, cy + r * k * 0.71 + 6); });
    g.fillText('N', cx, 10); g.fillText('E', cx - Math.min(s.w, s.h) / 2 + 10, cy);
    g.strokeStyle = c.orbit; g.lineWidth = 2; g.beginPath();
    for (var n = 0; n <= 300; n++) { var p = O.at(el, el.T + el.P * n / 300); g[n ? 'lineTo' : 'moveTo'](X(p.east), Y(p.north)); }
    g.stroke();
    D.pos.forEach(function (m) {
      var a = m[1] * Math.PI / 180, x = X(m[2] * Math.sin(a)), y = Y(m[2] * Math.cos(a)), q = O.at(el, m[0]);
      g.strokeStyle = c.pt; g.globalAlpha = 0.5; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(X(q.east), Y(q.north)); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = c.pt; g.fillRect(x - 3, y - 3, 6, 6);
    });
    g.fillStyle = c.s1; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill();
    g.fillStyle = c.s2; g.beginPath(); g.arc(X(now.east), Y(now.north), 8, 0, 7); g.fill();
  }

  function phaseOf(t) { var p = ((t - el.T) / el.P) % 1; return p < 0 ? p + 1 : p; }
  function drawRv(now, c) {
    var s = T.canvas(rv), g = s.ctx, x0 = 40, x1 = s.w - 10, y0 = 8, y1 = s.h - 34, V = 20;
    var X = function (p) { return x0 + p * (x1 - x0); }, Y = function (v) { return y0 + (V - 4 - v) / (2 * V) * (y1 - y0); };
    g.fillStyle = c.text; g.strokeStyle = c.grid; g.lineWidth = 1; g.textAlign = 'right'; g.textBaseline = 'middle';
    [-20, -10, 0, 10].forEach(function (v) { g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x1, Y(v)); g.stroke(); g.fillText(String(v).replace('-', '−'), x0 - 6, Y(v)); });
    g.textAlign = 'center'; g.textBaseline = 'top';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (p) { g.fillText(String(p), Math.min(X(p), x1 - 6), y1 + 5); });
    g.fillText('fraction of one orbit (0 = closest approach)', (x0 + x1) / 2, y1 + 19);
    g.strokeStyle = c.axis; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
    [['rv1', c.s1], ['rv2', c.s2]].forEach(function (q) {
      g.strokeStyle = q[1]; g.fillStyle = q[1]; g.lineWidth = 2; g.beginPath();
      for (var n = 0; n <= 200; n++) g[n ? 'lineTo' : 'moveTo'](X(n / 200), Y(O.at(el, el.T + el.P * n / 200 * 0.999999)[q[0]]));
      g.stroke(); g.lineWidth = 1; g.globalAlpha = 0.65;
      D[q[0]].forEach(function (m) {
        var x = X(phaseOf(m[0])), y = Y(m[1]);
        g.beginPath(); g.moveTo(x, Y(m[1] - m[2])); g.lineTo(x, Y(m[1] + m[2])); g.stroke();
        if (q[0] === 'rv1') { g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); } else g.fillRect(x - 2.5, y - 2.5, 5, 5);
      });
      g.globalAlpha = 1;
    });
    g.strokeStyle = c.axis; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(now.phase), y0); g.lineTo(X(now.phase), y1); g.stroke(); g.setLineDash([]);
    [['rv1', c.s1], ['rv2', c.s2]].forEach(function (q) { g.fillStyle = q[1]; g.beginPath(); g.arc(X(now.phase), Y(now[q[0]]), 6, 0, 7); g.fill(); });
    g.restore();
  }

  function draw() {
    var t = START + phase * el.P, now = O.at(el, t), c = colours();
    drawSky(now, c); drawRv(now, c);
    var v = function (x) { return (x < 0 ? '−' : '+') + Math.abs(x).toFixed(1) + ' km/s'; };
    $('out-t').textContent = t.toFixed(1);
    time.setAttribute('aria-valuetext', 'Year ' + t.toFixed(1));
    $('nowSep').textContent = now.sep.toFixed(3) + '″'; $('nowPa').textContent = Math.round(now.pa) + '°';
    $('nowRv1').textContent = v(now.rv1); $('nowRv2').textContent = v(now.rv2);
  }

  function tick(ts) {
    if (!playing) return;
    if (last !== null) { phase = (phase + (ts - last) / 1000 / SECONDS) % 1; time.value = phase; draw(); }
    last = ts; requestAnimationFrame(tick);
  }
  function play(on) {
    playing = on; last = null;
    $('orbitPlay').innerHTML = '<i class="fas ' + (on ? 'fa-pause' : 'fa-play') + '" aria-hidden="true"></i> ' + (on ? 'Pause' : 'Play');
    if (on) requestAnimationFrame(tick);
  }

  $('orbitPlay').addEventListener('click', function () { play(!playing); });
  time.addEventListener('input', function () { play(false); phase = +time.value % 1; draw(); });
  Object.keys(input).forEach(function (k) { input[k].addEventListener('input', function () { read(); draw(); }); });
  function reset() { Object.keys(input).forEach(function (k) { input[k].value = FITTED[k]; }); read(); draw(); }
  $('orbitReset').addEventListener('click', reset);
  form.addEventListener('submit', function (e) { e.preventDefault(); });

  Object.keys(input).forEach(function (k) { input[k].value = FITTED[k]; });
  T.readInputs(input);
  read(); draw(); T.onTheme(draw);
  play(!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
  T.share({
    file: 'binary-star-gl765.png',
    params: function () { return { e: input.e.value, i: input.i.value, w: input.w.value }; },
    picture: function () {
      return { title: 'Binary star GL 765.2', notes: ['Eccentricity ' + $('out-e').textContent + ', inclination ' + $('out-i').textContent + ', periastron angle ' + $('out-w').textContent + (atFit() ? ' (PySVOrbit fit)' : '')],
        plots: [{ title: 'Orbit on the sky (north up, east left)', canvas: sky }, { title: 'Radial velocities (km/s)', canvas: rv }] };
    }
  });
})();
