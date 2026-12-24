// How strongly a solar cycle rebuilds the polar field, and what that does to
// the cycles after it. A JavaScript version of
// https://github.com/mtalafha90/reducedSFT (MIT licence): a one-dimensional
// surface flux transport model, and the short formula ("reduced theory") that
// stands in for it. No page code here, so it can be tested on its own.
(function (root) {
  'use strict';
  var N = 181, YEAR = 365.25 * 86400, DT = 86400, PERIOD = 11, STEPS = Math.ceil(PERIOD * 365.25 + 1);
  var R = 6.96e10, U0 = 1200, ETA = 500e10, WIDTH = 5, SEP = 5, BASE = 15, DRIFT = 12, PEAK = 4.5, SPREAD = 2.2, RANGE = 20;
  var RAD = Math.PI / 180, dmu = 2 / N, mu = [], lat = [], i;
  for (i = 0; i < N; i++) { mu.push(-1 + (i + 0.5) * dmu); lat.push(Math.asin(mu[i]) / RAD); }

  // Flow at the cell edges: up[i] carries field north from cell i-1, down[i] south from cell i.
  var up = new Float64Array(N + 1), down = new Float64Array(N + 1);
  for (i = 1; i < N; i++) {
    var m = -1 + i * dmu, f = U0 * Math.sin(2 * Math.asin(m)) * Math.sqrt(1 - m * m) * DT / (R * dmu);
    if (f >= 0) up[i] = f; else down[i] = f;
  }
  // Spreading is solved implicitly: a tridiagonal system, factorised once.
  var gamma = DT * ETA / (R * R) / (dmu * dmu), off = new Float64Array(N + 1), mult = new Float64Array(N), piv = new Float64Array(N);
  for (i = 1; i < N; i++) off[i] = -gamma * (1 - Math.pow(-1 + i * dmu, 2));
  for (i = 0; i < N; i++) {
    piv[i] = 1 - off[i] - off[i + 1];
    if (i) { mult[i] = off[i] / piv[i - 1]; piv[i] -= mult[i] * off[i]; }
  }

  function belt(t) { return BASE + DRIFT * (1 - Math.min(1, t / PERIOD)); }
  function envelope(t) { var x = (t - PEAK) / SPREAD; return Math.exp(-0.5 * x * x); }

  // Two rings of opposite sign in each hemisphere, each carrying the same flux.
  function rings(lat0, sep) {
    var out = new Float64Array(N), at = [lat0 + sep / 2, lat0 - sep / 2, -lat0 - sep / 2, -lat0 + sep / 2], sign = [1, -1, -1, 1], g = [], sums = [], all = 0, q, i;
    for (q = 0; q < 4; q++) {
      g[q] = new Float64Array(N); sums[q] = 0;
      for (i = 0; i < N; i++) { var x = (lat[i] - at[q]) / WIDTH; if (x * x < 100) sums[q] += g[q][i] = Math.exp(-0.5 * x * x); }
      all += sums[q] / 4;
    }
    var mean = 0;
    for (i = 0; i < N; i++) { for (q = 0; q < 4; q++) out[i] += sign[q] * g[q][i] * all / sums[q]; mean += out[i] / N; }
    for (i = 0; i < N; i++) out[i] -= mean;
    return out;
  }
  var plain = [];
  function plainRings(k) { return plain[k] || (plain[k] = rings(belt(k / 365.25), SEP)); }

  function dipole(B) {
    var s = 0;
    for (var i = 0; i < N; i++) s += B[i] * mu[i] * (i === 0 || i === N - 1 ? 0.5 : 1);
    return 1.5 * s * dmu;
  }

  // One full 11-year cycle, one day at a time. `o`: feedback strengths and decay time in years.
  function cycle(B, T, sign, o) {
    B = Float64Array.from(B);
    var decay = o.decay ? DT / (o.decay * YEAR) : 0, tilt = 1 / (1 + o.tilt * T * T), delta = o.latitude * T * T;
    var fixed = sign * T / (1 + o.inflow * T * T) * DT / YEAR, W = new Float64Array(N);
    for (var k = 0; k < STEPS; k++) {
      var t = k / 365.25, s = o.tilt ? null : plainRings(k), amp = 0, i;
      if (T) {
        if (!s) s = rings(belt(t), SEP * tilt);
        amp = fixed * envelope(t) * Math.exp(-(2 * belt(t) * delta + delta * delta) / (2 * RANGE * RANGE));
      }
      for (i = 0; i < N; i++) {
        var inn = i ? up[i] * B[i - 1] + down[i] * B[i] : 0, out = i < N - 1 ? up[i + 1] * B[i] + down[i + 1] * B[i + 1] : 0;
        W[i] = B[i] * (1 - decay) + inn - out + (amp ? amp * s[i] : 0);
      }
      for (i = 1; i < N; i++) W[i] -= mult[i] * W[i - 1];
      B[N - 1] = W[N - 1] / piv[N - 1];
      for (i = N - 2; i >= 0; i--) B[i] = (W[i] - off[i + 1] * B[i + 1]) / piv[i];
      var mean = 0;
      for (i = 0; i < N; i++) mean += B[i];
      mean /= N;
      for (i = 0; i < N; i++) B[i] -= mean;
    }
    return B;
  }

  // The short formula for how well a cycle of strength T builds polar field.
  var MEAN = BASE + DRIFT * (1 - PEAK / PERIOD), EPS = Math.pow(DRIFT * SPREAD / (RANGE * PERIOD), 2);
  function efficiency(T, o) {
    var d = o.latitude * T * T;
    return Math.exp(-(2 * MEAN * d + (1 - EPS) * d * d) / (2 * RANGE * RANGE)) / (1 + o.tilt * T * T) / (1 + o.inflow * T * T);
  }

  // Yield of a weak cycle, and the share of the old polar field that survives one cycle.
  function constants(o) {
    var c = { tilt: 0, latitude: 0, inflow: 0, decay: o.decay }, B = cycle(new Float64Array(N), 1, 1, c), a = dipole(B);
    return { a: a, r: dipole(cycle(B, 0, 1, c)) / a };
  }

  // The formula, cycle after cycle. Strengths are T; `gain` is the growth of a weak cycle.
  function map(gain, count, r, o, T) {
    var out = [], D = 0, sign = 1;
    T = T || 1;
    for (var n = 0; n < count; n++) {
      out.push(T);
      D = sign * gain * T * efficiency(T, o) + r * D;
      T = Math.abs(D); sign = D ? -Math.sign(D) : -sign;
    }
    return out;
  }

  root.CycleModel = { N: N, lat: lat, cycle: cycle, dipole: dipole, efficiency: efficiency, constants: constants, map: map,
    empty: function () { return new Float64Array(N); }, REFERENCE: { tilt: 0.15, latitude: 2.4, inflow: 0.2, decay: 0 } };
})(typeof window !== 'undefined' ? window : globalThis);
