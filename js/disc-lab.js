// Solar Disc Viewer: the same Sun, at the same time, through different filters.
// All pictures are lined up (same centre, size and north), so any two can be compared.
(function () {
  'use strict';
  var form = document.getElementById('discForm');
  if (!form) return;
  var T = window.LabTools, $ = function (id) { return document.getElementById(id); }, DIR = 'images/sun/';
  var SDO = 'Solar Dynamics Observatory (NASA), in orbit around the Earth', USET = 'USET telescopes, Royal Observatory of Belgium, Brussels', GONG = 'GONG telescope, Teide Observatory, Tenerife';
  // nm: wavelength; layer and temperature are typical values.
  var VIEWS = {
    hmi: { name: 'Visible light', space: true, nm: 617.3, at: SDO, layer: 'Surface (photosphere)', temp: '5,500 °C', see: 'The surface we see from the Earth. Sunspots are dark because they are cooler than their surroundings.' },
    mag: { name: 'Magnetic map', space: true, nm: 617.3, at: SDO, layer: 'Surface (photosphere)', temp: '5,500 °C', see: 'Not a photograph but a map made from the light. White: field pointing towards us. Black: pointing away. Sunspots are the strongest patches.' },
    '1700': { name: 'Ultraviolet 1700', space: true, nm: 170, at: SDO, layer: 'Just above the surface', temp: '4,500 °C', see: 'Bright patches mark strong magnetic field around the sunspots.' },
    '304': { name: 'Extreme ultraviolet 304', space: true, nm: 30.4, at: SDO, layer: 'Upper chromosphere', temp: '50,000 °C', see: 'Helium gas. Look for arches of gas at the edge of the disc.' },
    '171': { name: 'Extreme ultraviolet 171', space: true, nm: 17.1, at: SDO, layer: 'Quiet corona', temp: '600,000 °C', see: 'Fine loops of hot gas that follow the magnetic field.' },
    '193': { name: 'Extreme ultraviolet 193', space: true, nm: 19.3, at: SDO, layer: 'Corona', temp: 'about 1.5 million °C', see: 'Large dark patches are often coronal holes, where fast solar wind escapes.' },
    '211': { name: 'Extreme ultraviolet 211', space: true, nm: 21.1, at: SDO, layer: 'Hot, active corona', temp: '2 million °C', see: 'Hot gas above the groups of sunspots.' },
    '94': { name: 'Extreme ultraviolet 94', space: true, nm: 9.4, at: SDO, layer: 'Flares', temp: '6 million °C', see: 'Only the hottest places are bright. The big sunspot group stands out.' },
    '131': { name: 'Extreme ultraviolet 131', space: true, nm: 13.1, at: SDO, layer: 'Flares', temp: '10 million °C in flares', see: 'Used to catch flares. It also shows some cooler gas.' },
    wl: { name: 'White light', space: false, nm: 550, wide: true, at: USET, layer: 'Surface (photosphere)', temp: '5,500 °C', see: 'What a telescope with a safe dark filter shows. The view is softer because moving air blurs it.' },
    cak: { name: 'Calcium K', space: false, nm: 393.4, at: USET, layer: 'Lower chromosphere', temp: 'about 5,000–10,000 °C', see: 'Violet light from calcium. Bright patches show where the magnetic field is strong.' },
    ha: { name: 'Hydrogen-alpha', space: false, nm: 656.3, at: USET, layer: 'Chromosphere', temp: 'about 10,000 °C', see: 'Red light from hydrogen. Thin dark lines are filaments: clouds of cooler gas held up by the magnetic field.' },
    gong: { name: 'Hydrogen-alpha (Tenerife)', space: false, nm: 656.3, at: GONG, layer: 'Chromosphere', temp: 'about 10,000 °C', see: 'The same light as in Brussels, from a mountain in the Canary Islands. The outer ring is brightened to show gas at the edge.' }
  };
  var side = { a: $('in-a'), b: $('in-b') }, split = $('in-split'), zoom = $('discZoom'), cv = $('cvDisc'), strip = $('cvLight'), images = {};
  var SPOT = { x: 0.768, y: 0.612, size: 0.27 };

  function light(v) { return v.wide ? 'broad visible light' : v.nm + ' nm'; }
  function title(v) { return v.name + ' (' + light(v) + ')'; }

  // Lists and picture buttons
  [true, false].forEach(function (space) {
    var box = $(space ? 'discSpace' : 'discGround');
    Object.keys(side).forEach(function (s) {
      var g = document.createElement('optgroup'); g.label = space ? 'From space' : 'From the ground';
      ids().forEach(function (k) { if (VIEWS[k].space === space) g.appendChild(new Option(title(VIEWS[k]), k)); });
      side[s].appendChild(g);
    });
    ids().forEach(function (k) {
      if (VIEWS[k].space !== space) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'lab-thumb'; b.setAttribute('data-view', k);
      b.innerHTML = '<img src="' + DIR + k + '-small.webp" alt="" width="240" height="240" loading="lazy"><span>' + VIEWS[k].name + '</span>';
      box.appendChild(b);
    });
  });
  function ids() { return ['hmi', 'mag', '1700', '304', '171', '193', '211', '94', '131', 'wl', 'cak', 'ha', 'gong']; }

  function picture(k) {
    if (!images[k]) { images[k] = new Image(); images[k].onload = draw; images[k].onerror = function () { $('discStatus').textContent = 'A picture could not be loaded. Please reload the page.'; }; images[k].src = DIR + k + '.webp'; }
    return images[k];
  }

  function draw() {
    var s = T.canvas(cv), g = s.ctx, x = split.value / 100 * s.w, big = zoom.getAttribute('aria-pressed') === 'true';
    g.fillStyle = '#000'; g.fillRect(0, 0, s.w, s.h);
    [['a', 0, x], ['b', x, s.w]].forEach(function (p) {
      var im = picture(side[p[0]].value);
      if (!im.complete || !im.naturalWidth || p[2] <= p[1]) return;
      var n = im.naturalWidth, z = big ? SPOT.size * n : n, ox = big ? SPOT.x * n - z / 2 : 0, oy = big ? SPOT.y * n - z / 2 : 0;
      g.save(); g.beginPath(); g.rect(p[1], 0, p[2] - p[1], s.h); g.clip();
      g.drawImage(im, ox, oy, z, z, 0, 0, s.w, s.h); g.restore();
    });
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s.h); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, s.h / 2, 13, 0, 7); g.fill();
    g.fillStyle = '#111827'; g.beginPath();
    [-1, 1].forEach(function (d) { g.moveTo(x + 9 * d, s.h / 2); g.lineTo(x + 3 * d, s.h / 2 - 5); g.lineTo(x + 3 * d, s.h / 2 + 5); }); g.fill();
    g.font = '600 12px system-ui, sans-serif'; g.textBaseline = 'middle';
    [['a', 8, 'left'], ['b', s.w - 8, 'right']].forEach(function (p) {
      var v = VIEWS[side[p[0]].value], text = (v.space ? 'Space' : 'Ground') + ' · ' + light(v), w = g.measureText(text).width + 14, x0 = p[2] === 'left' ? p[1] : p[1] - w;
      g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(x0, 8, w, 22); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(text, x0 + 7, 19);
    });
    drawStrip();
  }

  // Which light gets through the air?
  function drawStrip() {
    var s = T.canvas(strip), g = s.ctx, x0 = 10, x1 = s.w - 10, y0 = 34, y1 = 66, lo = Math.log(8), hi = Math.log(800), text = T.css('--c-gray-600'), strong = T.css('--c-gray-900');
    var X = function (nm) { return x0 + (Math.log(nm) - lo) / (hi - lo) * (x1 - x0); };
    g.fillStyle = T.css('--c-gray-300'); g.fillRect(x0, y0, X(300) - x0, y1 - y0);
    g.fillStyle = T.css('--c-gray-200'); g.fillRect(X(300), y0, x1 - X(300), y1 - y0);
    var r = g.createLinearGradient(X(390), 0, X(700), 0);
    ['#7c3aed', '#2563eb', '#16a34a', '#facc15', '#f97316', '#dc2626'].forEach(function (c, i) { r.addColorStop(i / 5, c); });
    g.fillStyle = r; g.fillRect(X(390), y0, X(700) - X(390), y1 - y0);
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = strong;
    g.fillText('blocked by the air: space only', (x0 + X(300)) / 2, (y0 + y1) / 2);
    g.fillStyle = text; g.textBaseline = 'top';
    (s.w < 420 ? [10, 30, 100] : [10, 30, 100, 300]).forEach(function (n) { g.fillText(n + ' nm', Math.max(x0 + 14, X(n)), y1 + 6); });
    g.fillText('visible', X(520), y1 + 6);
    [['a', 'left'], ['b', 'right']].forEach(function (p, i) {
      var v = VIEWS[side[p[0]].value], same = v.nm === VIEWS[side[i ? 'a' : 'b'].value].nm, x = X(v.nm);
      if (same && i) return;
      g.fillStyle = strong; g.beginPath(); g.moveTo(x, y0 - 1); g.lineTo(x - 6, y0 - 11); g.lineTo(x + 6, y0 - 11); g.fill();
      g.textBaseline = 'bottom'; g.textAlign = x > s.w - 40 ? 'right' : 'center';
      var other = X(VIEWS[side[i ? 'a' : 'b'].value].nm), near = !same && Math.abs(other - x) < 34;
      g.fillText(same ? 'both' : p[1], x > s.w - 40 ? Math.min(x1, x + 12) : x, near && i ? y0 - 22 : y0 - 12);
    });
  }

  function update() {
    Object.keys(side).forEach(function (s) {
      var v = VIEWS[side[s].value], card = $('card-' + s);
      card.innerHTML = '<p class="font-semibold text-gray-900">' + (s === 'a' ? 'Left: ' : 'Right: ') + title(v) + '</p>' +
        '<p class="text-sm font-semibold text-indigo-700"><i class="fas ' + (v.space ? 'fa-satellite' : 'fa-mountain') + '" aria-hidden="true"></i> ' + (v.space ? 'From space' : 'From the ground') + '</p>' +
        '<p class="text-sm text-gray-700">' + v.see + '</p>' +
        '<dl class="text-sm text-gray-700 space-y-1"><div><dt class="inline font-semibold">Shows:</dt> <dd class="inline">' + v.layer + ', ' + v.temp + '</dd></div>' +
        '<div><dt class="inline font-semibold">Telescope:</dt> <dd class="inline">' + v.at + '</dd></div>' +
        '<div><dt class="inline font-semibold">Can this light reach the ground?</dt> <dd class="inline">' + (v.nm > 300 ? 'Yes' : 'No, the air blocks it') + '</dd></div></dl>';
    });
    form.querySelectorAll('[data-pair]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-pair') === side.a.value + ',' + side.b.value); });
    document.querySelectorAll('[data-view]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-view') === side.a.value); });
    $('discStatus').textContent = '';
    cv.setAttribute('aria-label', 'The Sun on 10 May 2024. Left: ' + title(VIEWS[side.a.value]) + '. Right: ' + title(VIEWS[side.b.value]) + '.');
    draw();
  }

  Object.keys(side).forEach(function (s) { side[s].addEventListener('change', update); });
  split.addEventListener('input', draw);
  zoom.addEventListener('click', function () { zoom.setAttribute('aria-pressed', zoom.getAttribute('aria-pressed') !== 'true'); draw(); });
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pair],[data-view]');
    if (!b) return;
    if (b.hasAttribute('data-pair')) { var p = b.getAttribute('data-pair').split(','); side.a.value = p[0]; side.b.value = p[1]; }
    else { side.a.value = b.getAttribute('data-view'); if (split.value < 20) split.value = 50; }
    update();
  });
  function drag(e) { var r = cv.getBoundingClientRect(); split.value = 100 * (e.clientX - r.left) / r.width; draw(); }
  cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); drag(e); });
  cv.addEventListener('pointermove', function (e) { if (cv.hasPointerCapture(e.pointerId)) drag(e); });

  var q = new URLSearchParams(location.search);
  side.a.value = VIEWS.hasOwnProperty(q.get('a')) ? q.get('a') : 'wl';
  side.b.value = VIEWS.hasOwnProperty(q.get('b')) ? q.get('b') : '171';
  if (q.get('zoom') === '1') zoom.setAttribute('aria-pressed', 'true');
  T.readInputs({ split: split });
  update(); T.onTheme(draw);
  T.share({
    file: 'solar-disc-viewer.png',
    params: function () { return { a: side.a.value, b: side.b.value, split: split.value, zoom: zoom.getAttribute('aria-pressed') === 'true' ? 1 : 0 }; },
    picture: function () {
      var u = [VIEWS[side.a.value], VIEWS[side.b.value]], who = [];
      if (u[0].space || u[1].space) who.push('Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams');
      if (u[0].at === USET || u[1].at === USET) who.push('USET image, Royal Observatory of Belgium, Brussels, doi.org/10.24414/nc7j-b391');
      if (u[0].at === GONG || u[1].at === GONG) who.push('GONG image: NSO/AURA/NSF');
      return { title: 'The Sun on 10 May 2024, about 10:15 UTC', notes: ['Left: ' + title(u[0]) + '. Right: ' + title(u[1]) + '.'].concat(who.map(function (w) { return 'Credit: ' + w; })),
        plots: [{ title: 'Left and right', canvas: cv }, { title: 'Which light gets through the air', canvas: strip }] };
    }
  });
})();
