// A coupled "2x2D" Babcock-Leighton solar dynamo in the browser, after
// Lemerle, Charbonneau & Carignan-Dugas (2015) and Lemerle & Charbonneau (2017).
//
// Two calculations feed each other:
//  - the Sun's surface, where sunspot regions emerge and their field spreads;
//  - a slice through the Sun, where rotation stretches the field into strong bands.
// The slice only needs the surface field averaged around the Sun. That average
// obeys an exact equation of its own, so longitude does not have to be stored.
//
// Units: solar radius, seconds, gauss.
(function (root) {
  'use strict';
  var R_SUN = 6.96e10, DAY = 86400, YEAR = 365.25 * DAY, PI = Math.PI;
  var NR = 48, NT = 64, R0 = 0.5, DR = (1 - R0) / (NR - 1), DT = PI / (NT - 1), N = NR * NT;
  var SFT_STEP = 4 * DAY, PER_STEP = 10, STEP = SFT_STEP * PER_STEP; // 4 days on the surface, 40 inside
  // Best-fit values of Lemerle & Charbonneau (2017), Table 1, except the emergence
  // rate, which is set here so that the cycles keep going at this mesh size.
  var BEST = { flow: 17, rate: 3, spread: Math.pow(10, 2.78), scatter: 1 };
  var FLOW_V = 7, FLOW_W = 1, FLOW_P = Math.pow(10, -0.7), RB = 0.6, FLOW_M = 1.5;
  var DELTA = 0.05, ETA_C = 1e8 / (R_SUN * R_SUN), ETA_T = 1e12 / (R_SUN * R_SUN), TAU = 10 * YEAR;
  var OMEGA0 = 2.894e-6, OMEGAC = 2.724e-6, A2 = -0.1264, A4 = -0.1591, RC = 0.7;
  var POWER = 1.5, THRESHOLD = Math.pow(200, 1.5), REFERENCE = Math.pow(1587, 1.5), LAT_CUT = 70, QUENCH = 500;
  var SIGMA = 4 * PI / 180;
  var theta = new Float64Array(NT), sin = new Float64Array(NT), cos = new Float64Array(NT), lat = new Float64Array(NT);
  for (var j0 = 0; j0 < NT; j0++) { theta[j0] = j0 * DT; sin[j0] = Math.sin(theta[j0]); cos[j0] = Math.cos(theta[j0]); lat[j0] = 90 - theta[j0] * 180 / PI; }

  function erf(x) {
    var a = Math.abs(x), v;
    if (a > 6) v = 1;
    else if (a < 2.5) { var term = a, sum = a; for (var n = 1; n < 60; n++) { term *= -a * a / n; sum += term / (2 * n + 1); } v = 2 / Math.sqrt(PI) * sum; }
    else { var f = 0; for (var k = 60; k > 0; k--) f = k / 2 / (a + f); v = 1 - Math.exp(-a * a) / Math.sqrt(PI) / (a + f); }
    return x < 0 ? -v : v;
  }

  var GX = [-Math.sqrt(0.6), 0, Math.sqrt(0.6)], GW = [5 / 9, 8 / 9, 5 / 9];

  // ---- Flow, rotation and magnetic spreading ----
  function shape(t) { return erf(FLOW_V * Math.sin(t)) * erf(FLOW_W * Math.cos(t)); }
  var PEAK = (function () { var m = 0; for (var i = 0; i <= 20000; i++) m = Math.max(m, shape(i / 20000 * PI / 2)); return m; })();
  var XB = 1 / RB - 1, C1 = (2 * FLOW_M + 1) * (FLOW_M + FLOW_P) / ((FLOW_M + 1) * FLOW_P) * Math.pow(XB, -FLOW_M);
  var C2 = (2 * FLOW_M + FLOW_P + 1) * FLOW_M / ((FLOW_M + 1) * FLOW_P) * Math.pow(XB, -(FLOW_M + FLOW_P));
  function atTheta(t, u0) {
    var s = Math.sin(t), c = Math.cos(t), e1 = erf(FLOW_V * s), e2 = erf(FLOW_W * c), g = 2 / Math.sqrt(PI), k = -u0 / PEAK, c2 = c * c;
    var d = g * Math.exp(-Math.pow(FLOW_V * s, 2)) * FLOW_V * c * e2 - e1 * g * Math.exp(-Math.pow(FLOW_W * c, 2)) * FLOW_W * s;
    var overSin = k * e1 / s * e2;
    return { s: s, c: c, u: k * e1 * e2, overSin: overSin, div: k * d + c * overSin,
      om: OMEGA0 * (1 + A2 * c2 + A4 * c2 * c2), dom: OMEGA0 * (-2 * A2 * c * s - 4 * A4 * c2 * c * s) };
  }
  function atRadius(r) {
    var x = (r - RC) / (DELTA / 2), up = 0.5 * (1 + erf(x)), dup = Math.exp(-x * x) / (Math.sqrt(PI) * DELTA / 2), m = FLOW_M, p = FLOW_P;
    var o = { r: r, up: up, dup: dup, eta: ETA_C + ETA_T * up, deta: ETA_T * dup, h: 0, fr: 0, fd: 0 };
    if (r >= RB) { // the flow closes at RB
      var xi = 1 / r - 1, K = -1 / (m + 1) + C1 * Math.pow(xi, m) / (2 * m + 1) - C2 * Math.pow(xi, m + p) / (2 * m + p + 1);
      o.h = Math.pow(r, -3) * (1 - C1 * Math.pow(xi, m) + C2 * Math.pow(xi, m + p));
      o.fr = -xi * K / (r * r); o.fd = -m * K / Math.pow(r, 4);
    }
    return o;
  }

  // ---- Surface: three diagonals of a finite-element matrix ----
  function assembleSurface(P) {
    var M = [0, 1, 2].map(function () { return new Float64Array(NT); }), L = [0, 1, 2].map(function () { return new Float64Array(NT); });
    for (var e = 0; e < NT - 1; e++) for (var q = 0; q < 3; q++) {
      var f = atTheta(theta[e] + DT * (1 + GX[q]) / 2, P.u0), w = GW[q] * DT / 2, S = [(1 - GX[q]) / 2, (1 + GX[q]) / 2], D = [-1 / DT, 1 / DT];
      for (var a = 0; a < 2; a++) for (var b = 0; b < 2; b++) {
        M[b - a + 1][e + a] += w * f.s * S[a] * S[b];
        L[b - a + 1][e + a] += w * f.s * (D[a] * f.u * S[b] - P.etaR * D[a] * D[b] - S[a] * S[b] / TAU);
      }
    }
    return { M: M, L: L };
  }

  // ---- Interior: nine diagonals (bilinear elements), stored as [node][neighbour] ----
  function assembleInterior(P) {
    var names = ['M', 'A', 'B', 'S'], out = {}, rq = [], tq = [], i, j, q;
    names.forEach(function (n) { out[n] = new Float64Array(N * 9); });
    for (i = 0; i < NR - 1; i++) for (q = 0; q < 3; q++) rq.push(atRadius(R0 + DR * (i + (1 + GX[q]) / 2)));
    for (j = 0; j < NT - 1; j++) for (q = 0; q < 3; q++) tq.push(atTheta(DT * (j + (1 + GX[q]) / 2), P.u0));
    var LX = [0, 1, 1, 0], LY = [0, 0, 1, 1];
    for (i = 0; i < NR - 1; i++) for (j = 0; j < NT - 1; j++) for (var q1 = 0; q1 < 3; q1++) for (var q2 = 0; q2 < 3; q2++) {
      var R = rq[3 * i + q1], T = tq[3 * j + q2], r = R.r, w = GW[q1] * GW[q2] * DR * DT / 4, v = r * r * T.s;
      var ur = R.fr * T.div, ut = R.h * T.u, stretch = (ur + R.h * T.overSin * T.c) / r, div = R.fd * T.div;
      // Extra spreading along the flow only, where the mesh is too coarse for it.
      var tau = 0, up = ut / r, speed = Math.sqrt(ur * ur + ut / r * ut / r);
      if (speed > 0) {
        var hs = 1 / Math.sqrt(Math.pow(ur / (speed * DR), 2) + Math.pow(up / (speed * r * DT), 2)), pe = speed * hs / (2 * R.eta);
        tau = hs * (pe < 1e-3 ? pe / 3 : 1 / Math.tanh(pe) - 1 / pe) / (2 * speed);
      }
      var gxx = -R.eta * v - tau * v * ur * ur, gyy = -R.eta * T.s - tau * v * up * up, gxy = -tau * v * ur * up;
      var mA = -stretch * v - R.eta / T.s, mB = (stretch - div + R.deta / r) * v - R.eta / T.s;
      var xA = -(ur + R.deta) * v, xB = -ur * v, y = -ut * r * T.s;
      var dor = (T.om - OMEGAC) * R.dup, dot = R.up * T.dom;
      var mS = (T.c * dor - T.s * dot / (r * r)) * v, yS = T.s * dor * v, xS = -T.s * dot / r * v;
      for (var a = 0; a < 4; a++) {
        var sxa = LX[a] ? (1 + GX[q1]) / 2 : (1 - GX[q1]) / 2, sya = LY[a] ? (1 + GX[q2]) / 2 : (1 - GX[q2]) / 2;
        var Na = sxa * sya, Xa = (LX[a] ? 1 : -1) / DR * sya, Ya = sxa * (LY[a] ? 1 : -1) / DT, at = ((i + LX[a]) * NT + j + LY[a]) * 9;
        for (var b = 0; b < 4; b++) {
          var sxb = LX[b] ? (1 + GX[q1]) / 2 : (1 - GX[q1]) / 2, syb = LY[b] ? (1 + GX[q2]) / 2 : (1 - GX[q2]) / 2;
          var Nb = sxb * syb, Xb = (LX[b] ? 1 : -1) / DR * syb, Yb = sxb * (LY[b] ? 1 : -1) / DT;
          var k = at + (LX[b] - LX[a] + 1) * 3 + LY[b] - LY[a] + 1, second = gxx * Xa * Xb + gyy * Ya * Yb + gxy * (Xa * Yb + Ya * Xb);
          out.M[k] += w * v * Na * Nb;
          out.A[k] += w * (mA * Na * Nb + xA * Na * Xb + y * Na * Yb + second);
          out.B[k] += w * (mB * Na * Nb + xB * Na * Xb + y * Na * Yb + second);
          out.S[k] += w * (mS * Na * Nb + xS * Na * Xb + yS * Na * Yb);
        }
      }
    }
    return out;
  }
  function apply(K, x, out) {
    for (var i = 1; i < NR - 1; i++) for (var j = 1; j < NT - 1; j++) {
      var n = i * NT + j, s = 0, k = n * 9;
      for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) s += K[k++] * x[n + di * NT + dj];
      out[n] = s;
    }
  }
  // Banded elimination over the inner nodes, radius running fastest.
  var IR = NR - 2, IT = NT - 2, BW = IR + 1, ROW = 2 * BW + 1, IN = IR * IT;
  function factor(K) {
    var a = new Float64Array(IN * ROW), n, i, j;
    for (j = 0; j < IT; j++) for (i = 0; i < IR; i++) {
      n = j * IR + i;
      for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) {
        if (i + di < 0 || i + di >= IR || j + dj < 0 || j + dj >= IT) continue;
        a[n * ROW + BW + dj * IR + di] = K[((i + 1) * NT + j + 1) * 9 + (di + 1) * 3 + dj + 1];
      }
    }
    for (n = 0; n < IN; n++) for (var m = n + 1; m <= Math.min(n + BW, IN - 1); m++) {
      var at = m * ROW + BW + n - m;
      if (!a[at]) continue;
      var f = a[at] /= a[n * ROW + BW];
      for (var c = 1; c <= BW && n + c < IN; c++) a[at + c] -= f * a[n * ROW + BW + c];
    }
    return a;
  }
  var work = new Float64Array(IN);
  function solve(a, rhs, out) {
    var n, m, s;
    for (n = 0; n < IN; n++) {
      s = rhs[(n % IR + 1) * NT + (n / IR | 0) + 1];
      for (m = Math.max(0, n - BW); m < n; m++) s -= a[n * ROW + BW + m - n] * work[m];
      work[n] = s;
    }
    for (n = IN - 1; n >= 0; n--) {
      s = work[n];
      for (m = Math.min(IN - 1, n + BW); m > n; m--) s -= a[n * ROW + BW + m - n] * work[m];
      work[n] = s / a[n * ROW + BW];
      out[(n % IR + 1) * NT + (n / IR | 0) + 1] = work[n];
    }
  }

  function random(seed) { // mulberry32
    var a = seed >>> 0;
    return function () { a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  // settings: flow (m/s), rate (dynamo number K), spread (km2/s), scatter (1 = as observed), seed
  function create(settings) {
    var P = { u0: settings.flow / (R_SUN / 100), etaR: settings.spread * 1e10 / (R_SUN * R_SUN), K: settings.rate, scatter: settings.scatter };
    var rand = random(settings.seed || 1), i, j, k;
    function normal() { return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * PI * rand()); }
    var surf = assembleSurface(P), weights = new Float64Array(NT), lo = [], hi = [];
    for (k = 0; k < 3; k++) {
      lo.push(surf.M[k].map(function (m, n) { return m + SFT_STEP / 2 * surf.L[k][n]; }));
      hi.push(surf.M[k].map(function (m, n) { return m - SFT_STEP / 2 * surf.L[k][n]; }));
      for (j = 0; j < NT; j++) weights[j] += surf.M[k][j];
    }
    var inner = assembleInterior(P);
    function mix(L, s) { return inner.M.map(function (m, n) { return m + s * STEP / 2 * L[n]; }); }
    var leftA = mix(inner.A, -1), rightA = mix(inner.A, 1), rightB = mix(inner.B, 1), luA = factor(leftA), luB = factor(mix(inner.B, -1));

    var self = { time: 0, surface: new Float64Array(NT), A: new Float64Array(N), B: new Float64Array(N), deep: new Float64Array(NT), F: new Float64Array(NT), weights: weights };
    for (j = 0; j < NT; j++) self.surface[j] = 8.5 * Math.pow(Math.abs(cos[j]), 7) * cos[j];

    function potential() {
      var a = new Float64Array(NT), sum = 0;
      for (var j = 1; j < NT; j++) { sum += 0.5 * (self.surface[j] * sin[j] + self.surface[j - 1] * sin[j - 1]) * DT; if (j < NT - 1) a[j] = sum / sin[j]; }
      return a;
    }
    var a0 = potential();
    for (i = 1; i < NR; i++) for (j = 1; j < NT - 1; j++) {
      self.A[i * NT + j] = i / (NR - 1) * a0[j];
      if (i < NR - 1) self.B[i * NT + j] = 300 * Math.exp(-Math.pow((R0 + i * DR - 0.7) / 0.05, 2)) * Math.sin(2 * lat[j] * PI / 180);
    }

    // Where sunspot regions may appear: the field near the base of the convection zone.
    var shell = [];
    for (i = 0; i < NR; i++) { var r = R0 + i * DR; if (r >= 0.68 - 1e-12 && r <= 0.70 + 1e-12) shell.push(i); }
    function refresh() {
      for (var j = 0; j < NT; j++) {
        var b = 0; shell.forEach(function (i) { b += self.B[i * NT + j]; }); b /= shell.length;
        var mixed = Math.pow(Math.abs(b), POWER), l = Math.abs(lat[j]);
        self.deep[j] = b;
        self.F[j] = (b < 0 ? -1 : b > 0 ? 1 : 0) * 0.5 * (1 + erf((mixed - THRESHOLD) / (0.1 * THRESHOLD))) * mixed / REFERENCE *
          (0.5 * l / 90 + 0.5) * 0.5 * (1 - erf((l - LAT_CUT) / 3));
      }
    }
    refresh();

    // Add one pole of a region: a Gaussian spot, averaged around the Sun.
    var ring = new Float64Array(NT);
    function pole(sinLat, flux) {
      var ct = sinLat, st = Math.sqrt(Math.max(0, 1 - ct * ct)), tc = Math.acos(Math.max(-1, Math.min(1, ct))), total = 0, R = 6 * SIGMA;
      var a = Math.max(0, Math.floor((tc - R) / DT)), b = Math.min(NT - 1, Math.ceil((tc + R) / DT)), n = 10;
      for (var j = a; j <= b; j++) {
        var x = sin[j] * st, reach = x > 1e-9 ? Math.min(PI, R / Math.sqrt(x) * 1.1) : PI, sum = 0;
        for (var q = 0; q < n; q++) {
          // Angle squared from its cosine: a series that is exact enough within the spot.
          var c = 1 - cos[j] * ct - x * Math.cos((q + 0.5) / n * reach), d2 = c * (2 + c * (1 / 3 + c * (4 / 45 + c / 35)));
          sum += Math.exp(-0.5 * d2 / (SIGMA * SIGMA));
        }
        ring[j] = sum * reach / n / PI; total += weights[j] * 2 * PI * ring[j];
      }
      if (total > 0) for (j = a; j <= b; j++) self.surface[j] += flux / total * ring[j];
    }
    function add(region) { // latitude, separation and tilt in degrees, flux in maxwell
      var la = region.lat * PI / 180, s = region.sep * PI / 360, flux = region.flux / (R_SUN * R_SUN) * region.sign;
      [90, 270].forEach(function (turn, n) {
        var beta = (turn + region.tilt) * PI / 180;
        pole(Math.sin(la) * Math.cos(s) + Math.cos(la) * Math.sin(s) * Math.cos(beta), n ? -flux : flux);
      });
    }
    // Polarity: a rising loop of field that points in the direction of rotation
    // leaves the Sun at its trailing end and re-enters at its leading end, so the
    // leading spots are negative. This is what makes the polar field reverse.
    function draw() {
      var total = 0, j, list = [];
      for (j = 0; j < NT; j++) total += Math.abs(self.F[j]);
      var mean = Math.min(2000, P.K * total * 128 / NT), n = Math.floor(rand() * (Math.floor(2 * mean) + 1));
      for (var q = 0; q < n; q++) {
        var pick = rand() * total; j = 0;
        while (j < NT - 1 && (pick -= Math.abs(self.F[j])) > 0) j++;
        var la = Math.max(-89.9, Math.min(89.9, lat[j] + (rand() - 0.5) * DT * 180 / PI));
        var logFlux = Math.max(20, Math.min(22.85, 21.3 + 0.5 * normal()));
        list.push({ lat: la, flux: Math.pow(10, logFlux), sign: self.F[j] >= 0 ? -1 : 1,
          sep: Math.pow(10, 0.46 + 0.42 * (logFlux - 21) + 0.16 * normal()),
          tilt: 0.5 * la / (1 + Math.pow(self.deep[j] / QUENCH, 2)) + P.scatter * (8.5 + 12 * Math.exp(-(logFlux - 21) / 0.8)) * normal() });
      }
      return list;
    }

    var tri = new Float64Array(NT), rhs = new Float64Array(NT);
    function surfaceStep() {
      var b = self.surface, j;
      for (j = 0; j < NT; j++) rhs[j] = lo[1][j] * b[j] + (j ? lo[0][j] * b[j - 1] : 0) + (j < NT - 1 ? lo[2][j] * b[j + 1] : 0);
      tri[0] = hi[2][0] / hi[1][0]; rhs[0] /= hi[1][0];
      for (j = 1; j < NT; j++) { var m = hi[1][j] - hi[0][j] * tri[j - 1]; tri[j] = hi[2][j] / m; rhs[j] = (rhs[j] - hi[0][j] * rhs[j - 1]) / m; }
      b[NT - 1] = rhs[NT - 1];
      for (j = NT - 2; j >= 0; j--) b[j] = rhs[j] - tri[j] * b[j + 1];
    }
    var x1 = new Float64Array(N), x2 = new Float64Array(N), old = new Float64Array(N);
    function interiorStep() {
      var top = potential(), last = (NR - 1) * NT, n, i, j;
      old.set(self.A);
      apply(rightA, old, x1);
      for (j = 0; j < NT; j++) self.A[last + j] = top[j];
      for (j = 1; j < NT - 1; j++) for (var dj = -1; dj <= 1; dj++) x1[last - NT + j] -= leftA[(last - NT + j) * 9 + 7 + dj] * top[j + dj];
      solve(luA, x1, self.A);
      for (n = 0; n < N; n++) old[n] = 0.5 * (old[n] + self.A[n]);
      apply(rightB, self.B, x1); apply(inner.S, old, x2);
      for (n = 0; n < N; n++) x1[n] += STEP * x2[n];
      solve(luB, x1, self.B);
    }

    // One step of 40 days. "given" (ten lists of regions) replaces the random draw.
    self.step = function (given) {
      interiorStep(); refresh();
      var born = [];
      for (var s = 0; s < PER_STEP; s++) {
        var list = given ? given[s] : draw();
        list.forEach(add); born = born.concat(list);
        surfaceStep(); self.time += SFT_STEP;
      }
      return born;
    };
    self.dipole = function () { var d = 0; for (var j = 0; j < NT; j++) d += 1.5 * weights[j] * self.surface[j] * cos[j]; return d; };
    return self;
  }

  root.DynamoModel = { create: create, BEST: BEST, NR: NR, NT: NT, R0: R0, STEP_YEARS: STEP / YEAR, lat: lat };
})(typeof window === 'undefined' ? globalThis : window);
