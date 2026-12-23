// Solar cycle lab: controls, plots and results table for the SFT model.
(function () {
  'use strict';

  var form = document.getElementById('labForm');
  if (!form) return;

  var PRESETS = {
    simple:    { flow: 11, eta: 250, tauYears: 8, scatterDex: 0.13, tiltQuenching: 0,   latitudeQuenching: 0,   inflow: 0 },
    feedbacks: { flow: 11, eta: 250, tauYears: 8, scatterDex: 0.13, tiltQuenching: 0.5, latitudeQuenching: 2.4, inflow: 5 },
    noflow:    { flow: 0,  eta: 250, tauYears: 8, scatterDex: 0.13, tiltQuenching: 0,   latitudeQuenching: 0,   inflow: 0 },
    nodecay:   { flow: 11, eta: 250, tauYears: Infinity, scatterDex: 0.13, tiltQuenching: 0, latitudeQuenching: 0, inflow: 0 }
  };
  var NO_DECAY = 32; // slider value that means "no decay"
  var seed = 2026;

  var fields = ['flow', 'eta', 'tauYears', 'scatterDex', 'tiltQuenching', 'latitudeQuenching', 'inflow', 'cycles'];
  var input = {}, output = {};
  fields.forEach(function (f) {
    input[f] = document.getElementById('in-' + f);
    output[f] = document.getElementById('out-' + f);
  });

  function fmt(f, v) {
    switch (f) {
      case 'flow': case 'inflow': return v + ' m/s';
      case 'eta': return v + ' km²/s';
      case 'tauYears': return v >= NO_DECAY ? 'no decay' : v + ' years';
      case 'scatterDex': return v == 0 ? 'none' : '±' + Math.round((Math.pow(10, +v) - 1) * 100) + '%';
      case 'cycles': return v + ' cycles';
      default: return String(v);
    }
  }
  function showValues() { fields.forEach(function (f) { output[f].textContent = fmt(f, input[f].value); }); }

  function params() {
    var tau = +input.tauYears.value;
    return {
      flow: +input.flow.value, eta: +input.eta.value,
      tauYears: tau >= NO_DECAY ? Infinity : tau,
      scatterDex: +input.scatterDex.value,
      tiltQuenching: +input.tiltQuenching.value,
      latitudeQuenching: +input.latitudeQuenching.value,
      inflow: +input.inflow.value,
      cycles: +input.cycles.value,
      seed: seed
    };
  }

  // ------------------------------------------------------------ running
  var status = document.getElementById('labStatus');
  var runBtn = document.getElementById('labRun');
  var worker = null;
  try { worker = new Worker('js/sft-worker.js'); } catch (e) { worker = null; }
  var result = null, settingsText = [];

  function run() {
    var p = params();
    var text = fields.map(function (f) { return form.querySelector('label[for=in-' + f + ']').textContent + ' ' + output[f].textContent; });
    runBtn.disabled = true;
    status.textContent = 'Running the model…';
    var done = function (msg) {
      runBtn.disabled = false;
      if (!msg.ok) { status.textContent = 'The model could not run with these settings: ' + msg.error; return; }
      result = msg.result;
      settingsText = text;
      status.textContent = 'Done: ' + p.cycles + ' cycles (' + Math.round(result.years[result.years.length - 1]) + ' years) simulated.';
      describe();
      animate();
    };
    if (worker) {
      worker.onmessage = function (e) { done(e.data); };
      worker.postMessage(p);
    } else {
      setTimeout(function () {
        try { done({ ok: true, result: window.SFTModel.run(p) }); }
        catch (err) { done({ ok: false, error: String(err.message || err) }); }
      }, 20);
    }
  }

  // ------------------------------------------------------------ colours
  function cssRGB(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v ? v.split(/\s+/).map(Number) : fallback;
  }
  function theme() {
    var dark = cssRGB('--c-gray-900', [17, 24, 39])[0] > 128;
    return {
      text: 'rgb(' + cssRGB('--c-gray-600', [75, 85, 99]).join(',') + ')',
      grid: 'rgb(' + cssRGB('--c-gray-200', [229, 231, 235]).join(',') + ')',
      axis: 'rgb(' + cssRGB('--c-gray-400', [156, 163, 175]).join(',') + ')',
      line: dark ? '#c4b5fd' : '#5b3fa3',
      dot: dark ? '#fbbf24' : '#b45309',
      mid: dark ? [30, 38, 54] : [247, 247, 247]
    };
  }
  // Diverging blue-white-red scale (blue: field pointing into the Sun).
  var STOPS = [[33, 102, 172], [146, 197, 222], null, [244, 165, 130], [178, 24, 43]];
  function colour(x, mid) { // x in [-1, 1]
    x = Math.max(-1, Math.min(1, x));
    var stops = STOPS.slice(); stops[2] = mid;
    var pos = (x + 1) * 2, i = Math.min(3, Math.floor(pos)), f = pos - i;
    var a = stops[i], b = stops[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }

  function percentileAbs(rows, q) {
    var n = rows.length * rows[0].length, all = new Float64Array(n), k = 0;
    rows.forEach(function (r) { for (var i = 0; i < r.length; i++) all[k++] = Math.abs(r[i]); });
    all.sort();
    return Math.max(all[Math.min(n - 1, Math.floor(q * n))], 1e-12);
  }

  // ------------------------------------------------------------ drawing
  var cvSource = document.getElementById('cvSource');
  var cvField = document.getElementById('cvField');
  var cvDipole = document.getElementById('cvDipole');
  var images = {};

  function setup(cv) {
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }

  function heatImage(rows, limit, mid) {
    var cols = rows.length, nlat = rows[0].length;
    var off = document.createElement('canvas');
    off.width = cols; off.height = nlat;
    var octx = off.getContext('2d'), img = octx.createImageData(cols, nlat);
    for (var c = 0; c < cols; c++) {
      for (var i = 0; i < nlat; i++) { // row 0 is the north pole
        var rgb = colour(rows[c][i] / limit, mid), o = 4 * (i * cols + c);
        img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2]; img.data[o + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    return off;
  }

  var M = { left: 46, right: 72, top: 8, bottom: 26 };

  function timeAxis(ctx, x0, x1, y, years, th) {
    var T = years[years.length - 1];
    ctx.fillStyle = th.text; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    var step = T > 60 ? 20 : 10;
    for (var t = 0; t <= T + 1e-6; t += step) ctx.fillText(String(t), x0 + (x1 - x0) * t / T, y + 4);
    ctx.textAlign = 'right';
    ctx.fillText('years', x1, y + 14);
  }

  function drawHeat(cv, rows, limit, unit, frac) {
    var s = setup(cv), ctx = s.ctx, th = theme();
    var x0 = M.left, x1 = s.w - M.right, y0 = M.top, y1 = s.h - M.bottom;
    var key = cv.id + '|' + th.mid.join(',');
    if (!images[key]) images[key] = heatImage(rows, limit, th.mid);
    var img = images[key];
    ctx.imageSmoothingEnabled = true;
    var cols = Math.max(1, Math.round(img.width * frac));
    ctx.drawImage(img, 0, 0, cols, img.height, x0, y0, (x1 - x0) * cols / img.width, y1 - y0);
    ctx.strokeStyle = th.axis; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    // equator and latitude labels
    ctx.setLineDash([3, 3]); ctx.beginPath();
    ctx.moveTo(x0, (y0 + y1) / 2); ctx.lineTo(x1, (y0 + y1) / 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = th.text; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    [[90, 'N pole'], [0, 'equator'], [-90, 'S pole']].forEach(function (l) {
      var y = y0 + (90 - l[0]) / 180 * (y1 - y0);
      ctx.fillText(l[0] === 0 ? '0°' : (l[0] > 0 ? '90°N' : '90°S'), x0 - 6, Math.min(Math.max(y, y0 + 6), y1 - 6));
    });
    timeAxis(ctx, x0, x1, y1, result.years, th);
    // colour bar
    var bx = x1 + 14, bw = 10;
    for (var k = 0; k <= 40; k++) {
      var rgb = colour(1 - k / 20, th.mid);
      ctx.fillStyle = 'rgb(' + rgb.map(Math.round).join(',') + ')';
      ctx.fillRect(bx, y0 + (y1 - y0) * k / 41, bw, (y1 - y0) / 41 + 1);
    }
    ctx.fillStyle = th.text; ctx.textAlign = 'left';
    var lab = limit >= 1 ? limit.toFixed(1) : limit.toPrecision(2);
    ctx.fillText('+' + lab, bx + bw + 4, y0 + 6);
    ctx.fillText('0', bx + bw + 4, (y0 + y1) / 2);
    ctx.fillText('−' + lab, bx + bw + 4, y1 - 6);
    ctx.textBaseline = 'top'; ctx.fillText(unit, bx - 2, y1 + 4);
  }

  function drawDipole(frac) {
    var s = setup(cvDipole), ctx = s.ctx, th = theme();
    var x0 = M.left, x1 = s.w - M.right, y0 = M.top + 4, y1 = s.h - M.bottom;
    var Y = result.years, D = result.dipole, T = Y[Y.length - 1];
    var lim = 0; D.forEach(function (d) { lim = Math.max(lim, Math.abs(d)); }); lim = Math.ceil(lim * 1.1 * 2) / 2 || 1;
    var X = function (t) { return x0 + (x1 - x0) * t / T; }, Yp = function (d) { return y0 + (y1 - y0) * (lim - d) / (2 * lim); };
    ctx.strokeStyle = th.grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, Yp(0)); ctx.lineTo(x1, Yp(0)); ctx.stroke();
    ctx.setLineDash([2, 4]);
    result.cycles.forEach(function (c) { ctx.beginPath(); ctx.moveTo(X(c.year), y0); ctx.lineTo(X(c.year), y1); ctx.stroke(); });
    ctx.setLineDash([]);
    ctx.strokeStyle = th.axis; ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    var n = Math.max(2, Math.round(D.length * frac));
    ctx.strokeStyle = th.line; ctx.lineWidth = 2; ctx.beginPath();
    for (var i = 0; i < n; i++) { var px = X(Y[i]), py = Yp(D[i]); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    ctx.stroke();
    ctx.fillStyle = th.dot;
    result.cycles.forEach(function (c) {
      if (c.year <= Y[n - 1] + 1e-6) { ctx.beginPath(); ctx.arc(X(c.year), Yp(c.dipole), 4, 0, 2 * Math.PI); ctx.fill(); }
    });
    ctx.fillStyle = th.text; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText('+' + lim, x0 - 6, y0 + 4); ctx.fillText('0', x0 - 6, Yp(0)); ctx.fillText('−' + lim, x0 - 6, y1 - 4);
    ctx.textAlign = 'left'; ctx.fillText('gauss', x1 + 8, Yp(0));
    timeAxis(ctx, x0, x1, y1, Y, th);
  }

  var limits = {};
  function drawAll(frac) {
    if (!result) return;
    drawHeat(cvSource, result.source, limits.source, 'G/day', frac);
    drawHeat(cvField, result.field, limits.field, 'gauss', frac);
    drawDipole(frac);
  }

  var anim = 0;
  function animate() {
    images = {};
    limits.source = percentileAbs(result.source, 0.995);
    limits.field = percentileAbs(result.field, 0.995);
    cancelAnimationFrame(anim);
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { drawAll(1); return; }
    var start = null, DURATION = 2200;
    var step = function (ts) {
      if (start === null) start = ts;
      var f = Math.min(1, (ts - start) / DURATION);
      drawAll(f);
      if (f < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ text results
  function describe() {
    var tbody = document.getElementById('labTable');
    var rows = result.cycles.map(function (c) {
      var pct = Math.round((c.strength - 1) * 100);
      var strength = pct === 0 ? 'average' : (pct > 0 ? pct + '% stronger' : (-pct) + '% weaker');
      return '<tr><td class="py-1 pr-4">' + c.cycle + '</td><td class="py-1 pr-4">' + strength +
        '</td><td class="py-1 pr-4 tabular-nums">' + c.dipole.toFixed(2) + ' G</td><td class="py-1 tabular-nums">' +
        Math.abs(c.dipole).toFixed(2) + ' G</td></tr>';
    });
    tbody.innerHTML = rows.join('');
    var last = result.cycles[result.cycles.length - 1];
    var summary = 'Simulation of ' + result.cycles.length + ' cycles. The polar field reverses each cycle; ' +
      'its size at the end of the last cycle is ' + Math.abs(last.dipole).toFixed(2) + ' gauss.';
    cvField.setAttribute('aria-label', 'Latitude-time map of the surface magnetic field. ' + summary);
    cvSource.setAttribute('aria-label', 'Latitude-time map of where new magnetic flux appears: bands that start at mid-latitudes and drift towards the equator in each cycle.');
    cvDipole.setAttribute('aria-label', 'Line chart of the axial dipole against time. ' + summary + ' Values for each cycle are in the table below.');
  }

  // ------------------------------------------------------------ events
  function setPreset(name) {
    var p = PRESETS[name];
    Object.keys(p).forEach(function (k) { input[k].value = k === 'tauYears' && !isFinite(p[k]) ? NO_DECAY : p[k]; });
    showValues();
    run();
  }

  fields.forEach(function (f) { input[f].addEventListener('input', showValues); });
  form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
  document.getElementById('labReseed').addEventListener('click', function () { seed = (seed * 48271 + 11) % 2147483647; run(); });
  document.querySelectorAll('[data-preset]').forEach(function (b) {
    b.addEventListener('click', function () { setPreset(b.getAttribute('data-preset')); });
  });

  // Redraw on resize and when the colour theme changes.
  var resizeTimer;
  window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { drawAll(1); }, 150); });
  new MutationObserver(function () { images = {}; drawAll(1); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', function () { images = {}; drawAll(1); });
  }

  // Settings from a shared link (?flow=12&eta=300&...&seed=7).
  window.LabTools.readInputs(input);
  var askedSeed = parseInt(new URLSearchParams(location.search).get('seed'), 10);
  if (askedSeed > 0 && askedSeed < 2147483647) seed = askedSeed;
  window.LabTools.share({
    file: 'solar-cycle-lab.png',
    params: function () {
      var p = { seed: seed };
      fields.forEach(function (f) { p[f] = input[f].value; });
      return p;
    },
    picture: function () {
      return {
        title: 'Solar Cycle Lab', notes: [settingsText.slice(0, 4).join(' · '), settingsText.slice(4).join(' · ')],
        plots: [{ title: 'Where new magnetic flux appears', canvas: cvSource }, { title: 'Surface magnetic field', canvas: cvField }, { title: 'Polar field', canvas: cvDipole }]
      };
    }
  });

  showValues();
  run();
})();
