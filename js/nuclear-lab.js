// Nova Lab: hydrogen burning with a NucNetPy network, on the chart of nuclides.
(function () {
  'use strict';
  var form = document.getElementById('nucForm');
  if (!form) return;
  var N = window.NuclearModel, D = window.NOVA_NETWORK, T = window.LabTools, net = N.network(D);
  var $ = function (id) { return document.getElementById(id); };
  var TAUS = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20], END = 3000, NOVA_START = 20, SECONDS = 12;
  var input = { temp: $('in-temp'), rho: $('in-rho'), tau: $('in-tau') }, time = $('in-t');
  var nova = true, run, history, start, pos = 0, playing = false, last = null, timer;
  var id = {}; D.names.forEach(function (n, i) { id[n] = i; });
  var ELEMENT = ['', 'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne'];
  var STABLE = { 6: [12, 13], 7: [14, 15], 8: [16, 17, 18], 9: [19], 10: [20, 21, 22] };
  var SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  function sup(n) { return String(n).replace(/\d/g, function (d) { return SUP[d]; }); }
  function stable(i) { return (STABLE[D.Z[i]] || []).indexOf(D.A[i]) >= 0; }

  // The part of the chart where a nova is busy: carbon to neon.
  var Z0 = 6, Z1 = 10, N0 = 3, N1 = 12;
  var shown = D.names.map(function (_, i) { return i; }).filter(function (i) {
    var n = D.A[i] - D.Z[i];
    return D.Z[i] >= Z0 && D.Z[i] <= Z1 && n >= N0 && n <= N1;
  });
  var LINES = [['c12', 'C'], ['c13', 'C'], ['n13', 'N'], ['n14', 'N'], ['n15', 'N'], ['o14', 'O'], ['o15', 'O'], ['o16', 'O']];

  function clock(p) { return p >= 1 ? END : start * Math.pow(END / start, p); }
  function duration(t) {
    if (t < 0.0995) return (t * 1000).toFixed(t < 0.01 ? 1 : 0) + ' ms';
    if (t < 9.95) return t.toFixed(1) + ' s';
    if (t < 120) return Math.round(t) + ' s';
    return (t / 60).toFixed(t < 600 ? 1 : 0) + ' min';
  }
  function ratio(Y) { return (Y[id.n15] + Y[id.o15]) / (Y[id.n14] + Y[id.o14]); }
  function ratioText(Y) { return ratio(Y).toFixed(ratio(Y) < 0.1 ? 4 : 2); }
  function thousands(x) { return Math.round(x).toLocaleString('en-GB'); }

  function labels() {
    $('out-temp').textContent = thousands(+input.temp.value) + ' million °C';
    $('out-rho').textContent = thousands(+input.rho.value) + ' g/cm³';
    var tau = TAUS[+input.tau.value];
    $('out-tau').textContent = tau + ' s';
    input.tau.setAttribute('aria-valuetext', tau + ' seconds');
    $('nucNova').setAttribute('aria-pressed', nova); $('nucFlash').setAttribute('aria-pressed', !nova);
    $('nucMode').textContent = nova ? 'Showing the nova: 100 seconds of heating to 418 million °C, then cooling.' : 'Showing your own flash: hot at the start, then cooling.';
    $('flashControls').hidden = nova;
  }

  function calculate() {
    var problem = '';
    try {
      history = nova ? N.nova : N.flash(+input.temp.value / 1000, +input.rho.value, TAUS[+input.tau.value]);
      start = nova ? NOVA_START : 0.001;
      // Short steps while the nova is hot, so that the plots are smooth.
      run = N.evolve(net, D.start, history, END, { hMax: function (t) { return nova && t < 200 ? 2 : Math.max(0.15 * t, 1e-4); } });
    } catch (e) { problem = 'This setting could not be calculated. Please try another one.'; }
    $('nucError').textContent = problem;
    if (!problem) { $('endRatio').textContent = ratioText(run.Y[run.Y.length - 1]); draw(); }
  }
  function later() { clearTimeout(timer); timer = setTimeout(calculate, 120); }

  function colours() {
    var dark = T.rgb('--c-gray-900')[0] > 128;
    return { dark: dark, text: T.css('--c-gray-600'), strong: T.css('--c-gray-900'), axis: T.css('--c-gray-400'), grid: T.css('--c-gray-200'),
      C: dark ? '#60a5fa' : '#1d4ed8', N: dark ? '#fbbf24' : '#b45309', O: dark ? '#34d399' : '#047857',
      flow: dark ? '#f87171' : '#b91c1c' };
  }

  // Shade of a square: mass fraction from 1e-8 (background) to 1e-2 or more.
  function shade(x, dark) {
    var f = Math.min(1, Math.max(0, (Math.log10(Math.max(x, 1e-30)) + 8) / 6));
    var a = dark ? [31, 41, 55] : [255, 255, 255], b = dark ? [165, 180, 252] : [67, 56, 202];
    return { css: 'rgb(' + a.map(function (v, i) { return Math.round(v + f * (b[i] - v)); }).join(',') + ')', light: dark ? f < 0.55 : f > 0.5 };
  }

  // Net flow between pairs of nuclides: forward minus reverse.
  function netFlows(t, Y) {
    var h = history(t), k = net.rates(h[0], h[1], new Float64Array(net.R.length)), f = net.flows(k, Y, new Float64Array(net.R.length)), sum = {};
    net.R.forEach(function (r, j) {
      if (r.from === r.to) return;
      var up = r.from < r.to, key = up ? r.from + ',' + r.to : r.to + ',' + r.from;
      sum[key] = (sum[key] || 0) + (up ? f[j] : -f[j]);
    });
    return Object.keys(sum).map(function (key) {
      var p = key.split(',').map(Number), v = sum[key];
      return v >= 0 ? { from: p[0], to: p[1], v: v } : { from: p[1], to: p[0], v: -v };
    }).filter(function (q) { return shown.indexOf(q.from) >= 0 && shown.indexOf(q.to) >= 0; });
  }

  var chart = $('cvChart'), plot = $('cvPlot');
  function drawChart(t, Y, c) {
    var s = T.canvas(chart), g = s.ctx, left = 26, bottom = 34;
    var w = (s.w - left - 4) / (N1 - N0 + 1), h = (s.h - bottom - 4) / (Z1 - Z0 + 1), gap = Math.max(2, w * 0.07);
    var X = function (i) { return left + (D.A[i] - D.Z[i] - N0) * w; }, Y0 = function (i) { return 4 + (Z1 - D.Z[i]) * h; };
    var font = Math.max(10, Math.min(15, w * 0.27));
    g.textAlign = 'center'; g.textBaseline = 'middle';
    shown.forEach(function (i) {
      var x = X(i) + gap / 2, y = Y0(i) + gap / 2, col = shade(Y[i] * D.A[i], c.dark);
      g.fillStyle = col.css; g.fillRect(x, y, w - gap, h - gap);
      g.strokeStyle = stable(i) ? c.strong : c.axis; g.lineWidth = stable(i) ? 2 : 1;
      g.strokeRect(x, y, w - gap, h - gap);
    });
    // The names go on top of the arrows.
    function names() {
      g.lineJoin = 'round';
      shown.forEach(function (i) {
        var col = shade(Y[i] * D.A[i], c.dark), text = sup(D.A[i]) + ELEMENT[D.Z[i]], y = Y0(i) + gap / 2 + (h - gap) * 0.25;
        g.font = (stable(i) ? 'bold ' : '') + font + 'px system-ui, sans-serif';
        g.strokeStyle = col.css; g.lineWidth = 4; g.strokeText(text, X(i) + w / 2, y);
        g.fillStyle = col.light ? '#fff' : '#111827'; g.fillText(text, X(i) + w / 2, y);
      });
    }
    g.font = '11px system-ui, sans-serif'; g.fillStyle = c.text;
    for (var z = Z0; z <= Z1; z++) g.fillText(ELEMENT[z], 11, 4 + (Z1 - z + 0.5) * h);
    for (var n = N0; n <= N1; n++) g.fillText(n, left + (n - N0 + 0.5) * w, s.h - bottom + 9);
    g.fillText('number of neutrons', left + (s.w - left) / 2, s.h - 8);

    var list = netFlows(t, Y), top = list.reduce(function (m, q) { return Math.max(m, q.v); }, 0);
    if (top < 1e-14) return names(); // nothing is burning any more
    list.sort(function (a, b) { return a.v - b.v; }).forEach(function (q) {
      var f = 1 + Math.log10(q.v / top) / 3; // the strongest flow and those up to 1,000 times weaker
      if (!(f > 0)) return;
      var ax = X(q.from) + w / 2, ay = Y0(q.from) + h * 0.62, bx = X(q.to) + w / 2, by = Y0(q.to) + h * 0.62;
      var len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, cut = Math.min(w, h) * 0.16;
      ax += ux * cut; ay += uy * cut; bx -= ux * cut; by -= uy * cut;
      var size = Math.min(1, w / 48), head = (5 + 6 * f) * size, thick = (1 + 4 * f) * size;
      g.globalAlpha = 0.35 + 0.65 * f;
      [[c.dark ? '#111827' : '#ffffff', 2.5], [c.flow, 0]].forEach(function (p) {
        g.strokeStyle = g.fillStyle = p[0]; g.lineWidth = thick + p[1];
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx - ux * head, by - uy * head); g.stroke();
        var e = p[1] / 2;
        g.beginPath(); g.moveTo(bx + ux * e, by + uy * e);
        g.lineTo(bx - ux * (head + e) - uy * (head * 0.6 + e), by - uy * (head + e) + ux * (head * 0.6 + e));
        g.lineTo(bx - ux * (head + e) + uy * (head * 0.6 + e), by - uy * (head + e) - ux * (head * 0.6 + e));
        g.fill();
      });
      g.globalAlpha = 1;
    });
    names();
  }

  function drawPlot(t, c) {
    var s = T.canvas(plot), g = s.ctx, x0 = 44, x1 = s.w - 38, y0 = 8, y1 = s.h - 36, LO = -6, HI = -1.5, all = Math.log(END / start);
    var X = function (v) { return x0 + Math.log(v / start) / all * (x1 - x0); };
    var Y = function (v) { return y1 - (Math.log10(Math.max(v, 1e-30)) - LO) / (HI - LO) * (y1 - y0); };
    g.lineWidth = 1; g.strokeStyle = c.grid; g.fillStyle = c.text; g.textBaseline = 'middle'; g.textAlign = 'right';
    for (var e = LO; e <= HI; e++) { g.beginPath(); g.moveTo(x0, Y(Math.pow(10, e))); g.lineTo(x1, Y(Math.pow(10, e))); g.stroke(); g.fillText('10⁻' + SUP[-e], x0 - 6, Y(Math.pow(10, e))); }
    g.textAlign = 'center'; g.textBaseline = 'top';
    (nova ? [20, 50, 100, 200, 500, 1000, 3000] : [0.001, 0.01, 0.1, 1, 10, 100, 1000]).forEach(function (v) {
      g.beginPath(); g.moveTo(X(v), y0); g.lineTo(X(v), y1); g.stroke(); g.fillText(v.toLocaleString('en-GB'), X(v), y1 + 5);
    });
    g.fillText('time in seconds', (x0 + x1) / 2, y1 + 20);
    g.strokeStyle = c.axis; g.strokeRect(x0, y0, x1 - x0, y1 - y0);

    var tags = [];
    g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
    LINES.forEach(function (l) {
      var i = id[l[0]], best = null;
      g.strokeStyle = c[l[1]]; g.lineWidth = 2; g.setLineDash(stable(i) ? [] : [5, 4]); g.beginPath();
      for (var m = 0; m <= 240; m++) {
        var p = m / 240, v = N.at(run, clock(p))[i] * D.A[i];
        g[m ? 'lineTo' : 'moveTo'](x0 + p * (x1 - x0), Y(v));
        if (!best || v > best.v) best = { p: p, v: v };
      }
      g.stroke();
      var end = run.Y[run.Y.length - 1][i] * D.A[i];
      if (stable(i)) { if (end > 1e-6) tags.push({ i: i, x: x1 + 5, y: Y(end), side: true, c: c[l[1]] }); }
      else if (best.v > 3e-6) tags.push({ i: i, x: x0 + best.p * (x1 - x0), y: Y(best.v) - 9, c: c[l[1]] });
    });
    g.setLineDash([4, 3]); g.strokeStyle = c.strong; g.lineWidth = 1; g.beginPath(); g.moveTo(X(Math.max(t, start)), y0); g.lineTo(X(Math.max(t, start)), y1); g.stroke(); g.setLineDash([]);
    g.restore();

    // Names next to the lines, moved apart where they would overlap.
    g.font = 'bold 12px system-ui, sans-serif'; g.textBaseline = 'middle';
    var side = tags.filter(function (q) { return q.side; }).sort(function (a, b) { return a.y - b.y; });
    side.forEach(function (q, n) { if (n) q.y = Math.max(q.y, side[n - 1].y + 13); });
    for (var n = side.length - 1; n >= 0; n--) side[n].y = Math.min(side[n].y, n === side.length - 1 ? y1 - 4 : side[n + 1].y - 13);
    var placed = [];
    tags.forEach(function (q) {
      var text = sup(D.A[q.i]) + ELEMENT[D.Z[q.i]];
      if (!q.side) {
        q.x = Math.min(Math.max(q.x, x0 + 16), x1 - 16); q.y = Math.max(q.y, y0 + 9);
        while (placed.some(function (o) { return Math.abs(o.x - q.x) < 30 && Math.abs(o.y - q.y) < 13; })) q.x += 6;
        placed.push(q);
        g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = T.css('--c-white'); g.strokeText(text, q.x, q.y);
      } else g.textAlign = 'left';
      g.fillStyle = q.c; g.fillText(text, q.x, q.y);
    });
  }

  function draw() {
    if (!run) return;
    var t = clock(pos), Y = N.at(run, t), h = history(t), c = colours();
    drawChart(t, Y, c); drawPlot(t, c);
    $('out-t').textContent = duration(t); time.setAttribute('aria-valuetext', duration(t));
    $('nowTemp').textContent = thousands(h[0] * 1000) + ' million °C';
    $('nowRho').textContent = (h[1] >= 1 ? thousands(h[1]) : 'below 1') + ' g/cm³';
    $('nowRatio').textContent = ratioText(Y);
  }

  function tick(ts) {
    if (!playing) return;
    if (last !== null) {
      pos = Math.min(1, pos + (ts - last) / 1000 / SECONDS); time.value = pos; draw();
      if (pos >= 1) return play(false);
    }
    last = ts; requestAnimationFrame(tick);
  }
  function play(on) {
    if (on && pos >= 1) pos = 0;
    playing = on; last = null;
    $('nucPlay').innerHTML = '<i class="fas ' + (on ? 'fa-pause' : 'fa-play') + '" aria-hidden="true"></i> ' + (on ? 'Pause' : 'Play');
    if (on) requestAnimationFrame(tick);
  }
  function choose(isNova) { nova = isNova; pos = nova ? PEAK : 0.5; time.value = pos; play(false); labels(); calculate(); }

  var PEAK = Math.log(100 / NOVA_START) / Math.log(END / NOVA_START); // the hottest moment of the nova
  $('nucPlay').addEventListener('click', function () {
    if (!playing && !touched) pos = 0; // the first press starts from the beginning
    touched = true; play(!playing);
  });
  var touched = false;
  time.addEventListener('input', function () { touched = true; play(false); pos = +time.value; draw(); });
  $('nucNova').addEventListener('click', function () { choose(true); });
  $('nucFlash').addEventListener('click', function () { choose(false); });
  Object.keys(input).forEach(function (k) { input[k].addEventListener('input', function () { labels(); later(); }); });
  form.addEventListener('submit', function (e) { e.preventDefault(); });

  if (T.readInputs(input)) nova = false;
  pos = nova ? PEAK : 0.5;
  T.readInputs({ t: time }) && (pos = +time.value);
  time.value = pos;
  labels(); calculate(); T.onTheme(draw);
  T.share({
    file: 'nova-lab.png',
    params: function () {
      var p = { t: pos.toFixed(3) };
      if (!nova) Object.keys(input).forEach(function (k) { p[k] = input[k].value; });
      return p;
    },
    picture: function () {
      return { title: 'Hydrogen burning in a nova', notes: [
        nova ? 'Nova benchmark: heating to 418 million °C in 100 s, then cooling' : 'Start ' + $('out-temp').textContent + ', ' + $('out-rho').textContent + ', cooling time ' + $('out-tau').textContent,
        'Shown at ' + $('out-t').textContent + ' · nitrogen-15 to nitrogen-14 at the end: ' + $('endRatio').textContent],
        plots: [{ title: 'Chart of nuclides (arrows: net reaction flow)', canvas: chart }, { title: 'Mass fractions (dashed: radioactive)', canvas: plot }] };
    }
  });
})();
