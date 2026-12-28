// A small physics-informed neural network, written out in full.
// The network u(a, b) also returns its exact slopes u_a, u_aa and u_b, so an
// equation of the form  c0 u + c1 u_a + c2 u_aa + c3 u_b = 0  can be used as a
// training target. No libraries.
(function (root) {
  'use strict';

  function random(seed) { // repeatable random numbers
    var a = seed >>> 0, r = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.normal = function () { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); };
    return r;
  }

  // ---- Problems ----
  // Spring: u'' + 2 d u' + w^2 u = 0 (divided by w^2), a = time.
  var W = 2, SPRING = {
    a: [0, 10], b: null, unknown: { name: 'damping', truth: 0.2, guess: 0.6 },
    exact: function (t) { var d = 0.2, w = Math.sqrt(W * W - d * d); return Math.exp(-d * t) * (Math.cos(w * t) + d / w * Math.sin(w * t)); },
    coef: function (t, b, k, c, dc) { c[0] = 1; c[1] = 2 * k / (W * W); c[2] = 1 / (W * W); c[3] = 0; dc[0] = 0; dc[1] = 2 / (W * W); dc[2] = 0; }
  };
  // Sun: field B(latitude, time) carried by the flow v = k sin(2 lat) and spread
  // by diffusion. Written with cos(lat) in front, so nothing blows up at the poles.
  // Lengths in solar radii, time in years: 1 m/s = 0.04534 radii a year.
  var MS = 3.15576e7 / 6.957e8, ETA = 5e8 * 3.15576e7 / Math.pow(6.957e8, 2), HALF = Math.PI / 2;
  var SUN = {
    a: [-HALF, HALF], b: [0, 4], unknown: { name: 'flow speed', truth: 10, guess: 4 },
    start: function (x) { var g = function (c, w) { return Math.exp(-Math.pow((x - c) / w, 2)); }, D = Math.PI / 180; return g(26 * D, 0.16) - 0.85 * g(12 * D, 0.14) - g(-26 * D, 0.16) + 0.85 * g(-12 * D, 0.14); },
    coef: function (x, t, k, c, dc) {
      var C = Math.cos(x), S = Math.sin(x), s2 = Math.sin(2 * x), m = MS;
      dc[0] = m * (2 * Math.cos(2 * x) * C - s2 * S); dc[1] = m * s2 * C; dc[2] = 0;
      c[0] = k * dc[0]; c[1] = k * dc[1] + ETA * S; c[2] = -ETA * C; c[3] = C;
    }
  };
  // Reference solution for the Sun: small finite-volume steps on a fine grid.
  function solveSun(k) {
    var n = 180, h = Math.PI / n, keep = 80, dt = 4 / 8000, B = new Float64Array(n), F = new Float64Array(n + 1), out = [], i, s;
    for (i = 0; i < n; i++) B[i] = SUN.start(-HALF + (i + 0.5) * h);
    for (s = 0; s <= 8000; s++) {
      if (s % (8000 / keep) === 0) out.push(Float64Array.from(B));
      for (i = 1; i < n; i++) { var x = -HALF + i * h; F[i] = Math.cos(x) * (k * MS * Math.sin(2 * x) * (B[i - 1] + B[i]) / 2 - ETA * (B[i] - B[i - 1]) / h); }
      for (i = 0; i < n; i++) B[i] -= dt * (F[i + 1] - F[i]) / (Math.sin(-HALF + (i + 1) * h) - Math.sin(-HALF + i * h));
    }
    return function (x, t) {
      var p = Math.max(0, Math.min(n - 1.0001, (x + HALF) / h - 0.5)), q = Math.max(0, Math.min(keep - 1e-4, t / 4 * keep)), i = p | 0, j = q | 0; p -= i; q -= j;
      return (1 - q) * ((1 - p) * out[j][i] + p * out[j][i + 1]) + q * ((1 - p) * out[j + 1][i] + p * out[j + 1][i + 1]);
    };
  }
  var PROBLEMS = { spring: SPRING, sun: SUN };
  function exact(name) { if (name === 'sun' && !SUN.exact) SUN.exact = solveSun(SUN.unknown.truth); return PROBLEMS[name].exact; }

  // ---- Network ----
  function Network(problem, layers, width, act, seed) {
    var r = random(seed), L = this.layers = [], n = problem.b ? 2 : 1;
    this.problem = problem; this.act = act; this.steps = 0; this.params = 0; this.first = act === 'sine' ? 3 : 1;
    for (var i = 0; i <= layers; i++) {
      var o = i === layers ? 1 : width, N = (n + 1) * o, l = { n: n, o: o, p: new Float64Array(N), g: new Float64Array(N), m: new Float64Array(N), v: new Float64Array(N) };
      for (var j = 0; j < n * o; j++) l.p[j] = Math.sqrt(2 / (n + o)) * r.normal();
      if (i === 0) for (; j < N; j++) l.p[j] = 2 * r() - 1; // spread the first layer over the domain
      L.push(l); this.params += N; n = o;
    }
    this.k = problem.unknown.truth; this.kg = 0; this.km = 0; this.kv = 0;
  }
  // points: Float64Array [a, b, a, b, ...]; ch = 1 (value only) or 4 (value and slopes)
  Network.prototype.forward = function (pts, ch) {
    var N = pts.length / 2, P = this.problem, d = P.b ? 2 : 1, x = [], c, q, i, j, sa = 2 / (P.a[1] - P.a[0]) * this.first, sb = P.b ? 2 / (P.b[1] - P.b[0]) * this.first : 0;
    for (c = 0; c < ch; c++) x.push(new Float64Array(N * d));
    for (q = 0; q < N; q++) {
      x[0][q * d] = (pts[2 * q] - P.a[0]) * sa - this.first;
      if (d > 1) x[0][q * d + 1] = (pts[2 * q + 1] - P.b[0]) * sb - this.first;
      if (ch > 1) { x[1][q * d] = sa; if (d > 1) x[3][q * d + 1] = sb; }
    }
    var tape = this.tape = { N: N, ch: ch, x: [x], z: [], s: [] };
    for (var k = 0; k < this.layers.length; k++) {
      var l = this.layers[k], n = l.n, o = l.o, p = l.p, z = [];
      for (c = 0; c < ch; c++) {
        var X = x[c], Z = new Float64Array(N * o);
        for (q = 0; q < N; q++) {
          var zq = q * o;
          if (c === 0) for (j = 0; j < o; j++) Z[zq + j] = p[n * o + j];
          for (i = 0; i < n; i++) { var v = X[q * n + i]; if (v !== 0) for (j = 0, w = i * o; j < o; j++) Z[zq + j] += v * p[w + j]; }
        }
        z.push(Z);
      }
      var w;
      tape.z.push(z);
      if (k === this.layers.length - 1) return z;
      x = this.activate(z, N * o, ch, tape); tape.x.push(x);
    }
  };
  Network.prototype.activate = function (z, M, ch, tape) {
    var s = [new Float64Array(M), new Float64Array(M), new Float64Array(M), new Float64Array(M)], x = [s[0]], c, i, sine = this.act === 'sine', sig = this.act === 'sigmoid', z0 = z[0];
    for (i = 0; i < M; i++) {
      var a;
      if (sine) { a = Math.sin(z0[i]); var e = Math.cos(z0[i]); s[0][i] = a; s[1][i] = e; s[2][i] = -a; s[3][i] = -e; }
      else if (sig) { a = 1 / (1 + Math.exp(-z0[i])); var f = a * (1 - a); s[0][i] = a; s[1][i] = f; s[2][i] = f * (1 - 2 * a); s[3][i] = f * (1 - 6 * f); }
      else { a = Math.tanh(z0[i]); var g = 1 - a * a; s[0][i] = a; s[1][i] = g; s[2][i] = -2 * a * g; s[3][i] = g * (6 * a * a - 2); }
    }
    for (c = 1; c < ch; c++) x.push(new Float64Array(M));
    if (ch > 1) for (i = 0; i < M; i++) {
      var za = z[1][i];
      x[1][i] = s[1][i] * za; x[2][i] = s[2][i] * za * za + s[1][i] * z[2][i]; x[3][i] = s[1][i] * z[3][i];
    }
    tape.s.push(s); return x;
  };
  // bar: gradient of the loss with respect to each output channel
  Network.prototype.backward = function (bar) {
    var T = this.tape, N = T.N, ch = T.ch, c, q, i, j;
    for (var k = this.layers.length - 1; k >= 0; k--) {
      var l = this.layers[k], n = l.n, o = l.o, p = l.p, g = l.g, x = T.x[k], down = [];
      for (c = 0; c < ch; c++) {
        var X = x[c], G = bar[c], D = new Float64Array(k ? N * n : 0);
        for (q = 0; q < N; q++) {
          var zq = q * o;
          if (c === 0) for (j = 0; j < o; j++) g[n * o + j] += G[zq + j];
          for (i = 0; i < n; i++) { var v = X[q * n + i], w = i * o, t = 0; for (j = 0; j < o; j++) { var b = G[zq + j]; g[w + j] += v * b; t += b * p[w + j]; } if (k) D[q * n + i] = t; }
        }
        down.push(D);
      }
      if (!k) return;
      var s = T.s[k - 1], z = T.z[k - 1], M = N * n;
      bar = down;
      for (i = 0; i < M; i++) {
        if (ch === 1) { bar[0][i] *= s[1][i]; continue; }
        var y0 = down[0][i], y1 = down[1][i], y2 = down[2][i], y3 = down[3][i], za = z[1][i], s1 = s[1][i], s2 = s[2][i];
        bar[0][i] = s1 * y0 + s2 * za * y1 + (s[3][i] * za * za + s2 * z[2][i]) * y2 + s2 * z[3][i] * y3;
        bar[1][i] = s1 * y1 + 2 * s2 * za * y2; bar[2][i] = s1 * y2; bar[3][i] = s1 * y3;
      }
    }
  };
  // Mean squared miss at the measurements
  Network.prototype.dataLoss = function (pts, y, weight) {
    var u = this.forward(pts, 1)[0], N = y.length, bar = new Float64Array(N), sum = 0;
    for (var q = 0; q < N; q++) { var e = u[q] - y[q]; sum += e * e; bar[q] = 2 * weight * e / N; }
    if (weight) this.backward([bar]);
    return sum / N;
  };
  // Mean squared miss of the equation at the check points
  Network.prototype.physicsLoss = function (pts, weight) {
    var u = this.forward(pts, 4), N = pts.length / 2, bar = [0, 1, 2, 3].map(function () { return new Float64Array(N); }), c = [0, 0, 0, 0], d = [0, 0, 0], sum = 0;
    for (var q = 0; q < N; q++) {
      this.problem.coef(pts[2 * q], pts[2 * q + 1], this.k, c, d);
      var r = c[0] * u[0][q] + c[1] * u[1][q] + c[2] * u[2][q] + c[3] * u[3][q], f = 2 * weight * r / N;
      sum += r * r; for (var j = 0; j < 4; j++) bar[j][q] = f * c[j];
      this.kg += f * (d[0] * u[0][q] + d[1] * u[1][q] + d[2] * u[2][q]);
    }
    if (weight) this.backward(bar);
    return sum / N;
  };
  Network.prototype.update = function (rate, learnK) { // one Adam step
    var t = ++this.steps, a = rate * Math.sqrt(1 - Math.pow(0.999, t)) / (1 - Math.pow(0.9, t));
    this.layers.forEach(function (l) {
      for (var i = 0; i < l.p.length; i++) { var g = l.g[i]; l.g[i] = 0; l.m[i] += 0.1 * (g - l.m[i]); l.v[i] += 0.001 * (g * g - l.v[i]); l.p[i] -= a * l.m[i] / (Math.sqrt(l.v[i]) + 1e-10); }
    });
    if (learnK) { this.km += 0.1 * (this.kg - this.km); this.kv += 0.001 * (this.kg * this.kg - this.kv); this.k -= a * this.problem.unknown.truth * this.km / (Math.sqrt(this.kv) + 1e-10); }
    this.kg = 0;
  };

  // c: { problem, data, noise, cover, physics, find, points, layers, width, act, steps, rate }
  function measurements(c) {
    var r = random(31), P = PROBLEMS[c.problem], f = exact(c.problem), pts = new Float64Array(2 * c.data), y = new Float64Array(c.data), clean = new Float64Array(c.data);
    for (var i = 0; i < c.data; i++) {
      if (P.b) { pts[2 * i] = Math.asin(2 * r() - 1); pts[2 * i + 1] = P.b[1] * c.cover * (i % 4 ? r() : 0); } // one in four at the start
      else pts[2 * i] = P.a[1] * c.cover * (c.data > 1 ? i / (c.data - 1) : 0);
      clean[i] = f(pts[2 * i], pts[2 * i + 1]); y[i] = clean[i] + c.noise * r.normal();
    }
    return { pts: pts, y: y };
  }
  function Trainer(c, seed) {
    var P = PROBLEMS[c.problem], data = measurements(c), net = new Network(P, c.layers, c.width, c.act, seed), r = random(seed + 500), f = exact(c.problem), self = this, pts = new Float64Array(2 * c.points), grid = [], truth;
    if (c.find) net.k = P.unknown.guess;
    this.net = net; this.data = data; this.history = []; this.done = false; this.step = 0;
    if (P.b) for (var j = 0; j < 16; j++) for (var i = 0; i < 40; i++) grid.push(Math.asin(-1 + (i + 0.5) / 20), P.b[1] * (j + 0.5) / 16);
    else for (i = 0; i < 200; i++) grid.push(P.a[1] * i / 199, 0);
    grid = Float64Array.from(grid); truth = new Float64Array(grid.length / 2); var size = 0;
    for (i = 0; i < truth.length; i++) { truth[i] = f(grid[2 * i], grid[2 * i + 1]); size += truth[i] * truth[i]; }
    this.error = function () { var u = net.forward(grid, 1)[0], s = 0; for (var i = 0; i < u.length; i++) s += (u[i] - truth[i]) * (u[i] - truth[i]); return Math.sqrt(s / size); };
    this.one = function () {
      for (var i = 0; i < c.points; i++) { // new check points every step, spread evenly
        pts[2 * i] = P.a[0] + (P.a[1] - P.a[0]) * (i + r()) / c.points; pts[2 * i + 1] = P.b ? P.b[1] * r() : 0;
      }
      var d = net.dataLoss(data.pts, data.y, 1), e = net.physicsLoss(pts, c.physics), t = self.step / c.steps;
      net.update(c.rate * (t < 0.5 ? 1 : Math.pow(0.05, 2 * t - 1)), c.find && c.physics > 0);
      if (self.step % Math.max(1, Math.round(c.steps / 100)) === 0 || self.step === c.steps - 1) self.history.push({ step: self.step + 1, data: d, physics: e, error: self.error(), k: net.k });
      self.step++; self.done = self.step >= c.steps;
    };
    this.work = function (ms) { var end = Date.now() + ms; do self.one(); while (!self.done && Date.now() < end); return self.done; };
  }

  var api = { PROBLEMS: PROBLEMS, exact: exact, solveSun: solveSun, random: random, Network: Network, Trainer: Trainer, measurements: measurements };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PINN = api;
})(this);
