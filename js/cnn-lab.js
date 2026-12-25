// CNN Builder: choose a design, look inside each layer, and train it here.
(function () {
  'use strict';
  var form = document.getElementById('cnnForm');
  if (!form) return;
  var T = window.LabTools, C = window.CNN, $ = function (id) { return document.getElementById(id); };
  var KEYS = ['blocks', 'convs', 'filters', 'kernel', 'pad', 'down', 'act', 'skip', 'head', 'dense', 'drop', 'epochs', 'rate'], TEXT = { pad: 1, down: 1, act: 1, head: 1 };
  var SMALL = { blocks: 2, convs: 1, filters: 8, kernel: 3, pad: 'same', down: 'max', act: 'relu', skip: 0, head: 'flatten', dense: 32, drop: 0 };
  var PRESETS = {
    plain: { blocks: 0 }, small: {},
    lenet: { filters: 6, kernel: 5, pad: 'valid', down: 'avg', act: 'tanh', dense: 84 },
    vgg: { blocks: 3, convs: 2, filters: 4 },
    resnet: { blocks: 3, convs: 2, filters: 4, skip: 1, head: 'gap', dense: 0 },
    allconv: { down: 'stride', head: 'gap', dense: 0 }
  };
  var ACT = { relu: 'ReLU', leaky: 'Leaky ReLU', tanh: 'Tanh', sigmoid: 'Sigmoid' };
  var inp = {}, net = null, picked = 0, shown = [], seed = 0, runs = [], trainer = null, timer = 0, history = [], train, test, current, viewer = C.random(2024), exampleNo = 0;
  KEYS.forEach(function (k) { inp[k] = $('in-' + k); });
  var num = function (n) { return n.toLocaleString('en-GB'); }, pct = function (v) { return Math.round(100 * v) + '%'; };

  function read() { var c = {}; KEYS.forEach(function (k) { c[k] = TEXT[k] ? inp[k].value : Number(inp[k].value); }); return c; }
  function set(values) {
    Object.keys(values).forEach(function (k) {
      var el = inp[k], v = String(values[k]);
      if (el.tagName !== 'SELECT' || Array.prototype.some.call(el.options, function (o) { return o.value === v; })) el.value = v;
    });
  }

  // ---- Structure ----
  var KIND = { input: ['Input map', '--c-gray-500'], conv: ['Convolution', '--c-indigo-600'], pool: ['Make smaller', '#d97706'], add: ['Skip connection', '#db2777'], flatten: ['Flatten', '--c-gray-500'], gap: ['Global average', '#d97706'], dense: ['Dense', '#059669'], drop: ['Dropout', '--c-gray-500'] };
  function colour(k) { var c = KIND[k][1]; return c[0] === '#' ? c : T.css(c); }
  function dims(s) { return s.h === 1 ? num(s.c) + (s.c === 1 ? ' value' : ' values') : s.h + ' × ' + s.w + (s.c > 1 ? ' × ' + s.c : ''); }
  // The activation belongs to the layer before it, so they are shown as one step.
  function steps() {
    var out = [{ kind: 'input', out: { c: 1, h: C.SIZE, w: C.SIZE }, name: 'Input map' }], n = 0;
    net.layers.forEach(function (l, i) {
      var last = out[out.length - 1];
      if (l.type === 'act') { last.act = l; last.view = l; return; }
      var name = l.type === 'conv' ? (l.role === 'down' ? 'Strided convolution' : 'Convolution ' + (++n)) : l.type === 'pool' ? (l.mode === 'max' ? 'Max pooling' : 'Average pooling') : l.type === 'dense' ? (l.role === 'output' ? 'Output' : 'Dense layer') : KIND[l.type][0];
      out.push({ kind: l.type, layer: l, view: l, out: l.out, name: name, at: i });
    });
    return out;
  }
  function drawNet() {
    var s = T.canvas($('cvNet')), g = s.ctx, n = shown.length, cell = (s.w - 8) / n, mid = s.h / 2 - 8, max = Math.min(76, cell * 1.5);
    shown.forEach(function (p, i) {
      var x = 4 + cell * (i + 0.5), flat = p.out.h === 1, h = flat ? 18 + 7 * Math.log2(p.out.c) : Math.max(10, max * Math.sqrt(p.out.h / C.SIZE)), w = flat ? Math.min(10, cell * 0.35) : Math.min(h * 0.6, cell * 0.62), d = flat ? 1 : Math.min(6, Math.max(1, Math.ceil(Math.log2(p.out.c + 1)))), off = Math.min(3, cell * 0.06);
      h = Math.min(h, s.h - 50);
      if (i) { g.strokeStyle = T.css('--c-gray-400'); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - cell * 0.62, mid); g.lineTo(x - cell * 0.34, mid); g.stroke(); }
      for (var k = d - 1; k >= 0; k--) {
        var X = x - w / 2 + (k - (d - 1) / 2) * off, Y = mid - h / 2 - (k - (d - 1) / 2) * off;
        g.fillStyle = colour(p.kind); g.fillRect(X, Y, w, h); g.strokeStyle = T.css('--c-white'); g.lineWidth = 1; g.strokeRect(X, Y, w, h);
      }
      p.x = x;
      if (i === picked) { g.strokeStyle = T.css('--c-gray-900'); g.lineWidth = 2; g.strokeRect(x - cell / 2 + 2, 6, cell - 4, s.h - 30); }
      g.fillStyle = T.css('--c-gray-700'); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      if (cell > 46) g.fillText(flat ? num(p.out.c) : p.out.h + '×' + p.out.w + '×' + p.out.c, x, s.h - 8, cell - 2);
      else g.fillText(String(i), x, s.h - 8, cell);
      if (p.kind === 'add') { // the shortcut runs above the layer it skips
        var from = shown.filter(function (q) { return q.view && q.view.index === p.layer.from; })[0];
        if (from) { g.strokeStyle = colour('add'); g.lineWidth = 2; g.beginPath(); g.moveTo(from.x, mid - max / 2 - 4); g.quadraticCurveTo((from.x + x) / 2, 0, x, mid - max / 2 - 4); g.stroke(); }
      }
    });
  }
  function drawButtons() {
    $('layerList').innerHTML = shown.map(function (p, i) {
      return '<button type="button" class="lab-chip cnn-layer" data-layer="' + i + '" aria-pressed="' + (i === picked) + '"><span class="cnn-dot" style="background:' + colour(p.kind) + '"></span>' + i + '. ' + p.name + '</button>';
    }).join('');
  }

  function explain(p) {
    var l = p.layer, a = [], k;
    if (p.kind === 'input') a.push('A small made-up magnetic map, 24 pixels wide and high. White is one magnetic direction and black is the other.');
    if (p.kind === 'conv') {
      k = l.kernel;
      a.push('Each of the ' + l.out.c + ' filters slides over the picture and looks for one small pattern. The result is one new picture, called a feature map, for each filter.');
      a.push('<strong>Size:</strong> (' + l.in.h + ' + 2 × ' + l.pad + ' − ' + k + ') ÷ ' + l.stride + ' + 1' + ((l.in.h + 2 * l.pad - k) % l.stride ? ', rounded down,' : '') + ' = ' + l.out.h);
      a.push('<strong>Numbers to learn:</strong> (' + k + ' × ' + k + ' × ' + l.in.c + ' + 1) × ' + l.out.c + ' = ' + num(l.params));
    }
    if (p.kind === 'pool') a.push('Every 2 × 2 square becomes one pixel: ' + (l.mode === 'max' ? 'the largest value is kept.' : 'the average is kept.') + ' The picture halves in size. There is nothing to learn.');
    if (p.kind === 'add') a.push('The result of an earlier layer is added back in. This gives the training signal a short cut, which helps deep networks learn. There is nothing to learn here.');
    if (p.kind === 'flatten') a.push('All pixels are placed in one long list, ready for the dense layer. The network now knows where each pattern was. There is nothing to learn.');
    if (p.kind === 'gap') a.push('Each feature map becomes one number: its average. The network now knows how strong each pattern was, but not where. There is nothing to learn.');
    if (p.kind === 'drop') a.push('While training, ' + pct(l.rate) + ' of the values are switched off at random. This stops the network from relying on just a few of them.');
    if (p.kind === 'dense') {
      a.push(l.role === 'output' ? 'One score for each of the four answers. The scores are then turned into chances that add up to 100%.' : 'Every value is connected to every one of the ' + l.out.c + ' new values. This mixes all the patterns together.');
      a.push('<strong>Numbers to learn:</strong> (' + num(l.in.c) + ' + 1) × ' + l.out.c + ' = ' + num(l.params));
    }
    if (p.act) a.push('<strong>Then ' + ACT[p.act.act] + ':</strong> ' + { relu: 'negative values become zero.', leaky: 'negative values are made ten times smaller.', tanh: 'values are squeezed between −1 and 1.', sigmoid: 'values are squeezed between 0 and 1.' }[p.act.act]);
    if (l && (l.type === 'conv' || l.type === 'pool')) a.push('<strong>View:</strong> each pixel here depends on ' + (l.sees < C.SIZE ? 'a ' + l.sees + ' × ' + l.sees + ' area' : 'an area as large as the whole') + ' of the input map' + (l.sees < C.SIZE ? ' (orange square).' : '.'));
    return a.map(function (t) { return '<p>' + t + '</p>'; }).join('');
  }

  // ---- Pictures ----
  function tile(g, v, at, w, h, x, y, size, lo, hi) {
    var c = document.createElement('canvas'), q; c.width = w; c.height = h;
    q = c.getContext('2d'); var im = q.createImageData(w, h);
    for (var i = 0; i < w * h; i++) { var t = hi > lo ? 255 * (v[at + i] - lo) / (hi - lo) : 0; im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = t; im.data[4 * i + 3] = 255; }
    q.putImageData(im, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(c, x, y, size, size);
    g.strokeStyle = T.css('--c-gray-400'); g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
  }
  function range(v, from, to) { var lo = Infinity, hi = -Infinity; for (var i = from; i < to; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; } return [lo, hi]; }
  function drawMaps() {
    var s = T.canvas($('cvMaps')), g = s.ctx, p = shown[picked], big = Math.min(150, s.w * 0.36), top = 20, text = T.css('--c-gray-700'), x0 = big + 24, W = s.w - x0;
    function label(t, x, y) { g.fillStyle = text; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(t, x, y, s.w - x); }
    label('Input', 0, 13); tile(g, current.x, 0, C.SIZE, C.SIZE, 0, top, big, -1.3, 1.3);
    if (p.layer && p.layer.sees < C.SIZE && p.out.h > 1) { var r = p.layer.sees / C.SIZE * big; g.strokeStyle = '#f97316'; g.lineWidth = 2.5; g.strokeRect(big / 2 - r / 2, top + big / 2 - r / 2, r, r); }
    if (p.kind === 'input') { label('Choose a layer to see what it makes of this map.', x0, 40); return; }
    var o = p.view.o, y = top, n, size, i, R;
    if (p.kind === 'conv') { // the filters themselves
      var l = p.layer, k = l.kernel, one = k * k * l.in.c; n = Math.min(l.out.c, 16); size = Math.min(26, W / Math.min(n, 16) - 3);
      label(l.in.c === 1 ? 'Filters' : 'Filters (first slice of each)', x0, 13);
      for (i = 0; i < n; i++) { R = range(l.p, i * one, i * one + k * k); var m = Math.max(Math.abs(R[0]), Math.abs(R[1])); tile(g, l.p, i * one, k, k, x0 + i * (size + 3), y, size, -m, m); }
      y += size + 22; label('What they find', x0, y - 6);
    } else label(p.out.h > 1 ? 'Result' : 'Result: ' + num(p.out.c) + ' values', x0, 13);
    R = range(o, 0, o.length);
    if (p.out.h > 1) {
      n = Math.min(p.out.c, 32); size = 0;
      for (var cols = 1; cols <= n; cols++) size = Math.max(size, Math.min(W / cols, (s.h - y) / Math.ceil(n / cols)) - 4);
      size = Math.min(size, 110); var per = Math.max(1, Math.floor(W / (size + 4) + 1e-6)), a = p.out.h * p.out.w;
      for (i = 0; i < n; i++) tile(g, o, i * a, p.out.w, p.out.h, x0 + (i % per) * (size + 4), y + Math.floor(i / per) * (size + 4), size, R[0], R[1]);
    } else { // bars around a zero line
      n = Math.min(o.length, 256); var H = s.h - y - 6, m2 = Math.max(Math.abs(R[0]), Math.abs(R[1])) || 1, zero = R[0] < 0 ? y + H / 2 : y + H, bw = Math.min(W / n, 36);
      g.fillStyle = colour(p.kind);
      for (i = 0; i < n; i++) { var bh = o[i] / m2 * (R[0] < 0 ? H / 2 : H); g.fillRect(x0 + i * bw, Math.min(zero, zero - bh), Math.max(1, bw - (bw > 4 ? 2 : 0)), Math.abs(bh)); }
      g.strokeStyle = T.css('--c-gray-500'); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, zero); g.lineTo(s.w, zero); g.stroke();
    }
  }
  function drawCurve() {
    var s = T.canvas($('cvCurve')), g = s.ctx, x0 = 36, x1 = s.w - 12, y0 = s.h - 30, y1 = 10, n = Number(inp.epochs.value);
    var X = function (e) { return x0 + (x1 - x0) * e / n; }, Y = function (v) { return y0 - (y0 - y1) * v; };
    g.lineWidth = 1; g.textBaseline = 'middle';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (v) { g.strokeStyle = T.css('--c-gray-200'); g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x1, Y(v)); g.stroke(); g.fillStyle = T.css('--c-gray-600'); g.textAlign = 'right'; g.fillText(pct(v), x0 - 5, Y(v)); });
    g.textAlign = 'center'; g.fillText('training rounds', (x0 + x1) / 2, s.h - 5);
    for (var e = 0; e <= n; e += n > 10 ? 4 : 2) g.fillText(e, X(e), y0 + 10);
    g.textAlign = 'left'; g.fillText('guessing', x0 + 4, Y(0.25) + 9);
    [['train', '--c-gray-500', [5, 4]], ['test', '--c-indigo-600', []]].forEach(function (q) {
      g.strokeStyle = T.css(q[1]); g.fillStyle = g.strokeStyle; g.lineWidth = 2.5; g.setLineDash(q[2]); g.beginPath();
      history.forEach(function (h, i) { g[i ? 'lineTo' : 'moveTo'](X(i + 1), Y(h[q[0]])); }); g.stroke(); g.setLineDash([]);
      history.forEach(function (h, i) { g.beginPath(); g.arc(X(i + 1), Y(h[q[0]]), 3, 0, 7); g.fill(); });
    });
  }
  function drawAnswer() {
    var p = net.forward(current.x), best = 0, i;
    for (i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
    $('answer').innerHTML = C.CLASSES.map(function (c, j) {
      return '<div><div class="flex justify-between text-sm text-gray-800"><span' + (j === best ? ' class="font-semibold"' : '') + '>' + c + '</span><span class="tabular-nums">' + pct(p[j]) + '</span></div><div class="cnn-bar"><div style="width:' + 100 * p[j] + '%"></div></div></div>';
    }).join('') + '<p class="text-sm text-gray-700"><strong>Correct answer:</strong> ' + C.CLASSES[current.y] + '. ' + (net.steps ? (best === current.y ? 'The network is right.' : 'The network is wrong.') : 'The network has not been trained yet, so this is only a guess.') + '</p>';
  }
  function look() {
    if (!net) return;
    drawAnswer(); drawNet(); drawMaps();
    var p = shown[picked]; $('layerTitle').textContent = picked + '. ' + p.name + ': ' + dims(p.out); $('layerText').innerHTML = explain(p);
  }
  function pick(i) { picked = i; $('layerList').querySelectorAll('button').forEach(function (b, j) { b.setAttribute('aria-pressed', j === i); }); look(); }

  // ---- Building and training ----
  function describe(c) {
    if (!c.blocks) return 'No convolution' + (c.dense ? ', dense ' + c.dense : '') + (c.drop ? ', dropout ' + pct(c.drop) : '');
    return c.blocks + ' block' + (c.blocks > 1 ? 's' : '') + ' of ' + c.convs + ', ' + c.filters + ' filters ' + c.kernel + '×' + c.kernel + (c.pad === 'valid' ? ' (edges cut)' : '') + ', ' + { max: 'max pooling', avg: 'average pooling', stride: 'strided', none: 'no shrinking' }[c.down] + ', ' + ACT[c.act] + (usesSkip(c) ? ', skip' : '') + ', ' + (c.head === 'gap' ? 'global average' : 'flatten') + (c.dense ? ', dense ' + c.dense : '') + (c.drop ? ', dropout ' + pct(c.drop) : '');
  }
  function usesSkip(c) { return !!(c.skip && c.blocks && c.convs > 1 && c.pad === 'same'); }
  function stop() { clearTimeout(timer); trainer = null; $('cnnTrain').hidden = false; $('cnnStop').hidden = true; $('cnnProgress').hidden = true; }
  function build() {
    var c = read(), old = shown[picked], none = !c.blocks;
    stop(); history = [];
    ['convs', 'filters', 'kernel', 'pad', 'down', 'head'].forEach(function (k) { inp[k].disabled = none; });
    inp.act.disabled = none && !c.dense;
    inp.skip.disabled = none || c.convs < 2 || c.pad !== 'same';
    $('out-epochs').textContent = c.epochs;
    document.querySelectorAll('[data-preset]').forEach(function (b) {
      var want = Object.assign({}, SMALL, PRESETS[b.getAttribute('data-preset')]), keys = want.blocks ? Object.keys(want) : ['blocks', 'dense', 'drop', 'act'];
      b.setAttribute('aria-pressed', keys.every(function (k) { return c[k] === want[k]; }));
    });
    try { net = new C.Network(c, ++seed); } catch (e) { if (e.message !== 'small') throw e; net = null; }
    $('cnnTrain').disabled = !net; $('cnnView').hidden = !net;
    if (!net) { $('cnnStatus').textContent = 'This design does not fit: the picture shrinks to nothing. Use fewer blocks, smaller filters, or keep the edges.'; $('cnnFacts').textContent = ''; return; }
    shown = steps(); picked = 1;
    if (old) shown.forEach(function (p, i) { if (p.name === old.name) picked = i; });
    var work = net.layers.reduce(function (t, l) { return t + (l.type === 'conv' ? l.nw * l.out.h * l.out.w : l.type === 'dense' ? l.nw : 0); }, 0);
    $('cnnFacts').innerHTML = '<strong>' + num(net.params) + '</strong> numbers to learn · <strong>' + num(work) + '</strong> multiplications for each map';
    $('cnnStatus').textContent = work > 1e6 ? 'This is a large design. Training may take a few minutes.' : 'Ready to train.';
    $('cvNet').setAttribute('aria-label', 'The network, from left to right: ' + shown.map(function (p) { return p.name + ' (' + dims(p.out) + ')'; }).join(', ') + '.');
    drawButtons(); look(); drawCurve();
  }
  function start() {
    var c = read();
    if (!net) return;
    if (net.steps) net = new C.Network(c, ++seed), shown = steps();
    if (!train) { train = C.dataset(600, 11); test = C.dataset(300, 12); }
    history = []; trainer = new C.Trainer(net, train, test, { epochs: c.epochs, rate: c.rate });
    $('cnnTrain').hidden = true; $('cnnStop').hidden = false; $('cnnStop').focus(); $('cnnProgress').hidden = false; $('cnnStatus').textContent = 'Training…';
    var seen = 0, last = 0;
    (function slice() {
      var over = trainer.work(30), now = Date.now();
      $('cnnProgress').value = trainer.progress;
      if (trainer.history.length > seen) { seen = trainer.history.length; history = trainer.history; drawCurve(); }
      if (over || now - last > 400) { last = now; look(); }
      if (over) finish(c); else timer = setTimeout(slice, 0);
    })();
  }
  function finish(c) {
    var h = history[history.length - 1], back = document.activeElement === $('cnnStop');
    stop(); if (back) $('cnnTrain').focus();
    if (!h) { $('cnnStatus').textContent = 'Stopped before the first round was complete.'; return; }
    $('cnnStatus').textContent = 'Done: ' + pct(h.test) + ' of the new maps are correct, and ' + pct(h.train) + ' of the maps it trained on.';
    runs.unshift({ text: describe(c), params: net.params, rounds: history.length, train: h.train, test: h.test }); runs = runs.slice(0, 10);
    $('runs').innerHTML = runs.map(function (r) { return '<tr class="border-t border-gray-200"><td class="py-2 pr-3">' + r.text + '</td><td class="py-2 px-3 text-right tabular-nums">' + num(r.params) + '</td><td class="py-2 px-3 text-right tabular-nums">' + r.rounds + '</td><td class="py-2 px-3 text-right tabular-nums">' + pct(r.train) + '</td><td class="py-2 pl-3 text-right tabular-nums font-semibold">' + pct(r.test) + '</td></tr>'; }).join('');
    $('runsBox').hidden = false;
  }
  function drawTask() {
    var r = C.random(4);
    C.CLASSES.forEach(function (_, i) { var s = T.canvas($('task-' + i)); tile(s.ctx, C.example(i, r).x, 0, C.SIZE, C.SIZE, 0, 0, s.w, -1.3, 1.3); });
  }
  function next() { current = C.example(exampleNo++ ? Math.floor(viewer() * 4) : 1, viewer); }

  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('change', build);
  inp.epochs.addEventListener('input', function () { $('out-epochs').textContent = inp.epochs.value; });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-preset],[data-layer]');
    if (!b) return;
    if (b.hasAttribute('data-layer')) pick(Number(b.getAttribute('data-layer')));
    else { set(Object.assign({}, SMALL, PRESETS[b.getAttribute('data-preset')])); build(); }
  });
  $('cvNet').addEventListener('click', function (e) { var r = this.getBoundingClientRect(); pick(Math.max(0, Math.min(shown.length - 1, Math.floor((e.clientX - r.left - 4) / (r.width - 8) * shown.length)))); });
  $('cnnTrain').addEventListener('click', start);
  $('cnnStop').addEventListener('click', function () { if (trainer) { look(); finish(read()); } });
  $('cnnNext').addEventListener('click', function () { next(); look(); });

  var q = new URLSearchParams(location.search), given = {};
  KEYS.forEach(function (k) { if (q.get(k)) given[k] = q.get(k); });
  set(given); next(); build(); drawTask();
  T.onTheme(function () { drawTask(); if (net) { drawButtons(); look(); drawCurve(); } });
  T.share({
    file: 'cnn-builder.png', params: read,
    picture: function () {
      var h = history[history.length - 1], plots = [];
      if (net) plots = [{ title: 'The network', canvas: $('cvNet') }, { title: $('layerTitle').textContent, canvas: $('cvMaps') }];
      if (net && h) plots.push({ title: 'Correct answers: new maps (solid line), training maps (dashed line)', canvas: $('cvCurve') });
      return { title: 'CNN Builder', notes: [describe(read()), net ? num(net.params) + ' numbers to learn' + (h ? '; ' + pct(h.test) + ' of new maps correct after ' + history.length + ' rounds' : '; not trained yet') : 'This design does not fit'], plots: plots };
    }
  });
})();
