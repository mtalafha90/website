// A small convolutional neural network, written out in full: building,
// forward pass, backward pass and Adam training. No libraries.
(function (root) {
  'use strict';
  var SIZE = 24, CLASSES = ['One spot', 'Pair, white on the right', 'Pair, black on the right', 'Complex group'];

  // Repeatable random numbers
  function random(seed) {
    var a = seed >>> 0, r = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.normal = function () { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); };
    r.range = function (lo, hi) { return lo + (hi - lo) * r(); };
    return r;
  }

  // Made-up magnetic maps of sunspots: white is +1, black is -1.
  function example(label, r) {
    var x = new Float32Array(SIZE * SIZE), spots = [], sign = r() < 0.5 ? 1 : -1, i, j;
    if (label === 0) spots.push([r.range(5, 18), r.range(5, 18), sign]);
    else if (label < 3) {
      var cx = r.range(7, 16), cy = r.range(5, 18), d = r.range(3, 4.5), t = r.range(-0.35, 0.35), right = label === 1 ? 1 : -1;
      spots.push([cx + d * Math.cos(t), cy + d * Math.sin(t), right], [cx - d * Math.cos(t), cy - d * Math.sin(t), -right]);
    } else {
      var n = 4 + Math.floor(r() * 3), gx = r.range(8, 15), gy = r.range(8, 15);
      for (i = 0; i < n; i++) spots.push([gx + r.range(-5, 5), gy + r.range(-4, 4), i % 2 ? sign : -sign]);
    }
    spots.forEach(function (s) {
      var w = r.range(1.3, 2), a = s[2] * r.range(0.7, 1.1);
      for (j = 0; j < SIZE; j++) for (i = 0; i < SIZE; i++) x[j * SIZE + i] += a * Math.exp(-((i - s[0]) * (i - s[0]) + (j - s[1]) * (j - s[1])) / (2 * w * w));
    });
    for (i = 0; i < x.length; i++) x[i] = Math.max(-1.5, Math.min(1.5, x[i] + 0.18 * r.normal()));
    return { x: x, y: label };
  }
  function dataset(n, seed) {
    var r = random(seed), out = [];
    for (var i = 0; i < n; i++) out.push(example(i % CLASSES.length, r));
    return out;
  }

  // c: { blocks, convs, filters, kernel, pad, down, act, skip, head, dense, drop }
  function plan(c) {
    var L = [], s = { c: 1, h: SIZE, w: SIZE }, rf = 1, jump = 1;
    function add(l) {
      l.in = s; l.out = l.out || s; l.params = l.params || 0; l.index = L.length;
      if (l.kernel) { rf += (l.kernel - 1) * jump; jump *= l.stride; }
      l.sees = l.type === 'gap' || l.type === 'dense' || l.whole ? SIZE : Math.min(SIZE, rf); l.whole = l.sees === SIZE && (l.type === 'dense' || l.type === 'gap');
      s = l.out; L.push(l); return l;
    }
    function conv(f, stride, block, role) {
      var k = c.kernel, p = c.pad === 'same' ? (k - 1) / 2 : 0, h = Math.floor((s.h + 2 * p - k) / stride) + 1;
      if (h < 1) throw new Error('small');
      add({ type: 'conv', role: role, block: block, kernel: k, stride: stride, pad: p, out: { c: f, h: h, w: h }, params: f * (s.c * k * k + 1) });
    }
    function act(block) { add({ type: 'act', act: c.act, block: block }); }
    for (var b = 1; b <= c.blocks; b++) {
      var f = c.filters << (b - 1), from;
      conv(f, 1, b); act(b); from = L.length - 1;
      if (c.convs > 1) {
        conv(f, 1, b);
        if (c.skip && c.pad === 'same') add({ type: 'add', from: from, block: b });
        act(b);
      }
      if (c.down === 'stride') { conv(f, 2, b, 'down'); act(b); }
      else if (c.down !== 'none') {
        if (s.h < 2) throw new Error('small');
        add({ type: 'pool', mode: c.down, kernel: 2, stride: 2, block: b, out: { c: s.c, h: s.h >> 1, w: s.w >> 1 } });
      }
    }
    if (c.head === 'gap' && c.blocks) add({ type: 'gap', out: { c: s.c, h: 1, w: 1 } });
    else add({ type: 'flatten', out: { c: s.c * s.h * s.w, h: 1, w: 1 } });
    if (c.dense) { add({ type: 'dense', out: { c: c.dense, h: 1, w: 1 }, params: (s.c + 1) * c.dense }); act(0); }
    if (c.drop) add({ type: 'drop', rate: c.drop });
    add({ type: 'dense', role: 'output', out: { c: CLASSES.length, h: 1, w: 1 }, params: (s.c + 1) * CLASSES.length });
    return L;
  }
  function size(s) { return s.c * s.h * s.w; }

  function Network(config, seed) {
    var r = random(seed || 1), self = this;
    this.config = config; this.layers = plan(config); this.random = r; this.params = 0; this.steps = 0;
    this.layers.forEach(function (l) {
      var n = size(l.out);
      l.o = new Float32Array(n); l.g = new Float32Array(n); self.params += l.params;
      if (l.type === 'pool' && l.mode === 'max') l.pick = new Int32Array(n);
      if (l.type === 'drop') l.mask = new Float32Array(n);
      if (!l.params) return;
      var fan = l.type === 'conv' ? l.in.c * l.kernel * l.kernel : size(l.in), fanOut = l.type === 'conv' ? l.out.c * l.kernel * l.kernel : l.out.c;
      var relu = config.act === 'relu' || config.act === 'leaky', sd = relu && l.role !== 'output' ? Math.sqrt(2 / fan) : Math.sqrt(2 / (fan + fanOut));
      l.p = new Float32Array(l.params); l.dp = new Float32Array(l.params); l.m = new Float32Array(l.params); l.v = new Float32Array(l.params);
      l.nw = l.params - l.out.c; // weights first, then one bias per output
      for (var i = 0; i < l.nw; i++) l.p[i] = sd * r.normal();
    });
    this.prob = new Float32Array(CLASSES.length);
  }

  // One loop for both directions: back = false adds w*x to the output,
  // back = true sends the output's gradient to the weights and the input.
  function convolve(l, x, back, gx) {
    var ic = l.in.c, ih = l.in.h, iw = l.in.w, oc = l.out.c, oh = l.out.h, ow = l.out.w, k = l.kernel, s = l.stride, o = l.o, g = l.g, p = l.p, dp = l.dp, w = 0;
    for (var f = 0; f < oc; f++) for (var c = 0; c < ic; c++) for (var ky = 0; ky < k; ky++) {
      // the rows (and below, columns) where this cell of the filter is inside the picture
      var dy = ky - l.pad, y0 = dy < 0 ? Math.ceil(-dy / s) : 0, y1 = Math.min(oh - 1, Math.floor((ih - 1 - dy) / s));
      for (var kx = 0; kx < k; kx++, w++) {
        var dx = kx - l.pad, x0 = dx < 0 ? Math.ceil(-dx / s) : 0, x1 = Math.min(ow - 1, Math.floor((iw - 1 - dx) / s)), wt = p[w], sum = 0;
        for (var y = y0; y <= y1; y++) {
          var a = (c * ih + y * s + dy) * iw + dx + x0 * s, b = (f * oh + y) * ow + x0, e = b + x1 - x0, v;
          if (!back) for (; b <= e; b++, a += s) o[b] += wt * x[a];
          else for (; b <= e; b++, a += s) { v = g[b]; sum += v * x[a]; if (gx) gx[a] += v * wt; }
        }
        if (back) dp[w] += sum;
      }
    }
  }

  Network.prototype.forward = function (x, training) {
    var L = this.layers, r = this.random, i, j;
    for (var n = 0; n < L.length; n++) {
      var l = L[n], o = l.o, N = o.length, m = l.out.h * l.out.w;
      if (l.type === 'conv') {
        for (i = 0; i < l.out.c; i++) o.fill(l.p[l.nw + i], i * m, (i + 1) * m);
        convolve(l, x, false);
      } else if (l.type === 'dense') {
        weigh(l.p, l.nw, x, o);
      } else if (l.type === 'act') activate(l.act, x, o);
      else if (l.type === 'pool') pool(l, x);
      else if (l.type === 'add') { var q = L[l.from].o; for (i = 0; i < N; i++) o[i] = x[i] + q[i]; }
      else if (l.type === 'gap') { var a = l.in.h * l.in.w; for (i = 0; i < N; i++) { var u = 0; for (j = 0; j < a; j++) u += x[i * a + j]; o[i] = u / a; } }
      else if (l.type === 'drop') { for (i = 0; i < N; i++) { l.mask[i] = !training ? 1 : r() < l.rate ? 0 : 1 / (1 - l.rate); o[i] = x[i] * l.mask[i]; } }
      else o.set(x);
      x = o;
    }
    var top = -Infinity, sum = 0, P = this.prob;
    for (i = 0; i < x.length; i++) top = Math.max(top, x[i]);
    for (i = 0; i < x.length; i++) sum += P[i] = Math.exp(x[i] - top);
    for (i = 0; i < x.length; i++) P[i] /= sum;
    return P;
  };
  function weigh(p, nw, x, o) {
    for (var i = 0, w = 0; i < o.length; i++) { var t = p[nw + i]; for (var j = 0; j < x.length; j++, w++) t += p[w] * x[j]; o[i] = t; }
  }
  function weighBack(p, dp, nw, x, g, gx) {
    for (var i = 0, w = 0; i < g.length; i++) {
      var d = g[i]; dp[nw + i] += d;
      if (d === 0) { w += x.length; continue; }
      for (var j = 0; j < x.length; j++, w++) { dp[w] += d * x[j]; if (gx) gx[j] += d * p[w]; }
    }
  }
  function activate(kind, x, o) {
    var i, n = o.length, low = kind === 'leaky' ? 0.1 : 0;
    if (kind === 'tanh') for (i = 0; i < n; i++) o[i] = Math.tanh(x[i]);
    else if (kind === 'sigmoid') for (i = 0; i < n; i++) o[i] = 1 / (1 + Math.exp(-x[i]));
    else for (i = 0; i < n; i++) { var v = x[i]; o[i] = v > 0 ? v : low * v; }
  }
  function activateBack(kind, x, o, g, gx) {
    var i, n = o.length, low = kind === 'leaky' ? 0.1 : 0;
    if (kind === 'tanh') for (i = 0; i < n; i++) gx[i] += g[i] * (1 - o[i] * o[i]);
    else if (kind === 'sigmoid') for (i = 0; i < n; i++) gx[i] += g[i] * o[i] * (1 - o[i]);
    else for (i = 0; i < n; i++) gx[i] += x[i] > 0 ? g[i] : low * g[i];
  }
  function pool(l, x) {
    var I = l.in, O = l.out, n = 0;
    for (var c = 0; c < O.c; c++) for (var y = 0; y < O.h; y++) for (var i = 0; i < O.w; i++, n++) {
      var a = (c * I.h + 2 * y) * I.w + 2 * i, q = [a, a + 1, a + I.w, a + I.w + 1], best = a;
      if (l.mode === 'max') { for (var j = 1; j < 4; j++) if (x[q[j]] > x[best]) best = q[j]; l.pick[n] = best; l.o[n] = x[best]; }
      else l.o[n] = (x[q[0]] + x[q[1]] + x[q[2]] + x[q[3]]) / 4;
    }
  }

  // Adds this example's gradients; call forward first. Returns the loss.
  Network.prototype.backward = function (x0, label) {
    var L = this.layers, i, j, last = L[L.length - 1];
    L.forEach(function (l) { l.g.fill(0); });
    for (i = 0; i < this.prob.length; i++) last.g[i] = this.prob[i] - (i === label ? 1 : 0);
    for (var n = L.length - 1; n >= 0; n--) {
      var l = L[n], g = l.g, o = l.o, x = n ? L[n - 1].o : x0, gx = n ? L[n - 1].g : null, N = g.length, m = l.out.h * l.out.w;
      if (l.type === 'conv') { for (i = 0; i < l.out.c; i++) { var bias = 0; for (j = i * m; j < (i + 1) * m; j++) bias += g[j]; l.dp[l.nw + i] += bias; } convolve(l, x, true, gx); }
      else if (l.type === 'dense') weighBack(l.p, l.dp, l.nw, x, g, gx);
      else if (!gx) continue;
      else if (l.type === 'act') activateBack(l.act, x, o, g, gx);
      else if (l.type === 'pool') {
        for (i = 0; i < N; i++) if (l.mode === 'max') gx[l.pick[i]] += g[i]; else {
          var a = ((i / m | 0) * l.in.h + 2 * ((i % m) / l.out.w | 0)) * l.in.w + 2 * (i % l.out.w), v = g[i] / 4;
          gx[a] += v; gx[a + 1] += v; gx[a + l.in.w] += v; gx[a + l.in.w + 1] += v;
        }
      } else if (l.type === 'add') { var q = L[l.from].g; for (i = 0; i < N; i++) { gx[i] += g[i]; q[i] += g[i]; } }
      else if (l.type === 'gap') { var A = l.in.h * l.in.w; for (i = 0; i < N * A; i++) gx[i] += g[i / A | 0] / A; }
      else for (i = 0; i < N; i++) gx[i] += l.type === 'drop' ? g[i] * l.mask[i] : g[i];
    }
    return -Math.log(Math.max(1e-12, this.prob[label]));
  };

  // One Adam step from the gradients of `batch` examples
  Network.prototype.update = function (rate, batch) {
    var t = ++this.steps, a = rate * Math.sqrt(1 - Math.pow(0.999, t)) / (1 - Math.pow(0.9, t));
    this.layers.forEach(function (l) {
      if (!l.params) return;
      for (var i = 0; i < l.params; i++) {
        var g = l.dp[i] / batch; l.dp[i] = 0;
        l.m[i] += 0.1 * (g - l.m[i]); l.v[i] += 0.001 * (g * g - l.v[i]);
        l.p[i] -= a * l.m[i] / (Math.sqrt(l.v[i]) + 1e-8);
      }
    });
  };
  Network.prototype.answer = function (x) { var p = this.forward(x), b = 0; for (var i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return b; };

  // Trains in small slices so that the page stays responsive.
  function Trainer(net, train, test, opts) {
    var BATCH = 16, CHECK = Math.min(train.length, 150), r = random(99), order = train.map(function (_, i) { return i; }), at = 0, phase = 'train', loss = 0, right = 0, self = this;
    this.history = []; this.epoch = 0; this.done = false; this.progress = 0;
    function shuffle() { for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; } }
    shuffle();
    this.work = function (ms) {
      var end = Date.now() + ms, e;
      do {
        if (phase === 'train') {
          e = train[order[at]]; net.forward(e.x, true); loss += net.backward(e.x, e.y); at++;
          if (at % BATCH === 0 || at === train.length) net.update(opts.rate, at % BATCH || BATCH);
          if (at === train.length) { phase = 'test'; at = 0; right = 0; self.trainRight = 0; }
        } else {
          e = at < test.length ? test[at] : train[at - test.length];
          var ok = net.answer(e.x) === e.y; if (at < test.length) right += ok; else self.trainRight += ok;
          at++;
          if (at === test.length + CHECK) {
            self.history.push({ loss: loss / train.length, test: right / test.length, train: self.trainRight / CHECK });
            self.epoch++; phase = 'train'; at = 0; loss = 0; shuffle();
            if (self.epoch >= opts.epochs) self.done = true;
          }
        }
      } while (!self.done && Date.now() < end);
      self.progress = (self.epoch + (phase === 'train' ? at / train.length * 0.8 : 0.8 + 0.2 * at / (test.length + CHECK))) / opts.epochs;
      return self.done;
    };
  }

  var api = { SIZE: SIZE, CLASSES: CLASSES, random: random, example: example, dataset: dataset, plan: plan, Network: Network, Trainer: Trainer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CNN = api;
})(this);
