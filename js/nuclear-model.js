// Nuclear reaction network in the browser, following NucNetPy.
// Y[i] is the abundance of nuclide i (mass fraction divided by mass number).
// The equations are stiff, so they are solved with RODAS3, an implicit
// (Rosenbrock) method with automatic step control (Sandu et al. 1997).
(function (root) {
  'use strict';
  var FLOOR = 0.01; // GK: the rate fits must not be used below this temperature

  function network(data) {
    var n = data.names.length;
    var R = data.reactions.map(function (r) {
      var count = {}, div = 1, change = {};
      r[0].forEach(function (i) { count[i] = (count[i] || 0) + 1; div *= count[i]; change[i] = (change[i] || 0) - 1; });
      r[1].forEach(function (i) { change[i] = (change[i] || 0) + 1; });
      var ids = Object.keys(change).filter(function (i) { return change[i]; }).map(Number);
      // The heaviest nuclide on each side says where the reaction starts and ends on the chart.
      var big = function (l) { return l.reduce(function (a, b) { return data.A[b] > data.A[a] ? b : a; }); };
      return { in: r[0], sets: r[2], div: div, ids: ids, ch: ids.map(function (i) { return change[i]; }), from: big(r[0]), to: big(r[1]) };
    });

    // Rate of every reaction without the abundances.
    function rates(T9, rho, k) {
      var t3 = Math.cbrt(T9), i3 = 1 / t3, i1 = 1 / T9, t53 = T9 * t3 * t3, ln = Math.log(T9);
      for (var j = 0; j < R.length; j++) {
        var s = R[j].sets, sum = 0;
        for (var m = 0; m < s.length; m++) {
          var a = s[m];
          sum += Math.exp(a[0] + a[1] * i1 + a[2] * i3 + a[3] * t3 + a[4] * T9 + a[5] * t53 + a[6] * ln);
        }
        k[j] = sum * Math.pow(rho, R[j].in.length - 1) / R[j].div;
      }
      return k;
    }
    function flows(k, y, f) {
      for (var j = 0; j < R.length; j++) {
        var v = k[j], l = R[j].in;
        for (var m = 0; m < l.length; m++) v *= y[l[m]];
        f[j] = v;
      }
      return f;
    }
    function derivative(k, y, out) {
      out.fill(0);
      for (var j = 0; j < R.length; j++) {
        var r = R[j], v = k[j], m;
        for (m = 0; m < r.in.length; m++) v *= y[r.in[m]];
        if (v) for (m = 0; m < r.ids.length; m++) out[r.ids[m]] += r.ch[m] * v;
      }
      return out;
    }
    function jacobian(k, y, J) {
      J.fill(0);
      for (var j = 0; j < R.length; j++) {
        var r = R[j], l = r.in;
        for (var a = 0; a < l.length; a++) {
          var v = k[j];
          for (var b = 0; b < l.length; b++) if (b !== a) v *= y[l[b]];
          if (v) for (var m = 0; m < r.ids.length; m++) J[r.ids[m] * n + l[a]] += r.ch[m] * v;
        }
      }
    }
    return { n: n, R: R, rates: rates, flows: flows, derivative: derivative, jacobian: jacobian };
  }

  // Solve M x = b in place, with row swaps. factor() is shared by all stages.
  function factor(M, n, p) {
    for (var c = 0; c < n; c++) {
      var best = c, r, q;
      for (r = c + 1; r < n; r++) if (Math.abs(M[r * n + c]) > Math.abs(M[best * n + c])) best = r;
      p[c] = best;
      if (best !== c) for (q = 0; q < n; q++) { var t = M[c * n + q]; M[c * n + q] = M[best * n + q]; M[best * n + q] = t; }
      for (r = c + 1; r < n; r++) {
        if (!M[r * n + c]) continue;
        var f = M[r * n + c] /= M[c * n + c];
        for (q = c + 1; q < n; q++) if (M[c * n + q]) M[r * n + q] -= f * M[c * n + q];
      }
    }
  }
  function solve(M, n, p, b) {
    var c, q, s;
    for (c = 0; c < n; c++) { s = b[p[c]]; b[p[c]] = b[c]; b[c] = s; }
    for (c = 0; c < n; c++) { s = b[c]; for (q = 0; q < c; q++) s -= M[c * n + q] * b[q]; b[c] = s; }
    for (c = n - 1; c >= 0; c--) { s = b[c]; for (q = c + 1; q < n; q++) s -= M[c * n + q] * b[q]; b[c] = s / M[c * n + c]; }
  }

  // history(t) -> [T9, rho]. Returns every accepted step.
  function evolve(net, start, history, tEnd, opts) {
    opts = opts || {};
    var n = net.n, rtol = opts.rtol || 1e-4, atol = opts.atol || 1e-13, hMax = opts.hMax || function () { return Infinity; };
    var y = Float64Array.from(start), F = function () { return new Float64Array(n); };
    var k = new Float64Array(net.R.length), k2 = new Float64Array(net.R.length);
    var f0 = F(), ft = F(), fn = F(), K = [F(), F(), F(), F()], yn = F(), J = new Float64Array(n * n), M = new Float64Array(n * n), p = new Int32Array(n);
    var t = 0, h = opts.h0 || 1e-9, out = { t: [0], Y: [Float64Array.from(y)], steps: 0, rejected: 0 }, i, s;
    // RODAS3 coefficients: where each stage is evaluated, and how earlier stages enter.
    var A = [[], [0], [2, 0], [2, 0, 1]], C = [[], [4], [1, -1], [1, -1, -8 / 3]], G = [0.5, 1.5, 0, 0], ALPHA = [0, 0, 1, 1], NEW = [1, 0, 1, 1];
    while (t < tEnd && out.steps < 20000) {
      var now = history(t);
      net.rates(now[0], now[1], k); net.derivative(k, y, f0); net.jacobian(k, y, J);
      var dt = Math.max(1e-6 * t, 1e-3 * h), later = history(t + dt);
      net.rates(later[0], later[1], k2); net.derivative(k2, y, ft);
      for (i = 0; i < n; i++) ft[i] = (ft[i] - f0[i]) / dt;
      for (;;) {
        h = Math.min(h, hMax(t), tEnd - t);
        for (i = 0; i < n * n; i++) M[i] = -J[i];
        for (i = 0; i < n; i++) M[i * n + i] += 2 / h;
        factor(M, n, p);
        for (s = 0; s < 4; s++) {
          if (s === 0) fn.set(f0);
          else if (NEW[s]) {
            for (i = 0; i < n; i++) { yn[i] = y[i]; for (var q = 0; q < s; q++) yn[i] += A[s][q] * K[q][i]; }
            var th = history(t + ALPHA[s] * h);
            if (s === 2) net.rates(th[0], th[1], k2); // stages 3 and 4 share the same time
            net.derivative(k2, yn, fn);
          }
          for (i = 0; i < n; i++) { var v = fn[i] + h * G[s] * ft[i]; for (var c = 0; c < s; c++) v += C[s][c] / h * K[c][i]; K[s][i] = v; }
          solve(M, n, p, K[s]);
        }
        var err = 0;
        for (i = 0; i < n; i++) {
          yn[i] = y[i] + 2 * K[0][i] + K[2][i] + K[3][i];
          var e = K[3][i] / (atol + rtol * Math.max(Math.abs(y[i]), Math.abs(yn[i])));
          err += e * e;
        }
        err = Math.sqrt(err / n);
        var grow = Math.min(5, Math.max(0.2, 0.9 * Math.pow(err || 1e-10, -1 / 3)));
        if (err <= 1) break;
        out.rejected++;
        h *= isFinite(grow) ? Math.min(grow, 0.9) : 0.1;
        if (!(h > 1e-20)) throw new Error('The calculation did not converge.');
      }
      t = tEnd - t - h < 1e-12 * tEnd ? tEnd : t + h; h *= grow; y.set(yn); out.steps++;
      out.t.push(t); out.Y.push(Float64Array.from(y));
    }
    return out;
  }

  // Sudden heating, then exponential cooling: density falls on the time scale
  // tau, temperature on 3 tau. Temperatures in GK, density in g/cm3.
  function flash(T9, rho, tau) {
    return function (t) { return [Math.max(T9 * Math.exp(-t / (3 * tau)), FLOOR), Math.max(rho * Math.exp(-t / tau), 1e-30)]; };
  }

  // The benchmark nova history of the Nova_CNO study: 100 s of heating to 418
  // million K, then cooling. Only the peak temperature comes from a published
  // model (S1 of Iliadis et al. 2002); the shape is a formula made for testing.
  function nova(t) {
    var L = function (u) { return 1 / (1 + Math.exp(-16 * (u - 0.86))); };
    if (t <= 100) {
      var s = (L(t / 100) - L(0)) / (L(1) - L(0));
      return [0.07 + 0.348 * s, 22000 * Math.pow(4 / 22, s)];
    }
    return [FLOOR + (0.418 - FLOOR) * Math.exp(-Math.pow((t - 100) / 25, 1.25)),
      Math.max(4000 * Math.exp(-Math.pow((t - 100) / 45, 0.9)), 1e-12)];
  }

  // Abundances at time t, between two steps.
  function at(run, t) {
    var a = 0, b = run.t.length - 1;
    if (t >= run.t[b]) return run.Y[b];
    while (b - a > 1) { var m = (a + b) >> 1; if (run.t[m] <= t) a = m; else b = m; }
    var w = (t - run.t[a]) / (run.t[b] - run.t[a]);
    return run.Y[a].map(function (v, i) { return v + w * (run.Y[b][i] - v); });
  }

  root.NuclearModel = { FLOOR: FLOOR, network: network, evolve: evolve, flash: flash, nova: nova, at: at };
})(typeof window === 'undefined' ? globalThis : window);
