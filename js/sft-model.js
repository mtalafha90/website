// One-dimensional surface flux transport (SFT) model of the Sun's
// longitude-averaged surface magnetic field.
//
// A line-by-line JavaScript port of the teaching notebook SFT_Lecture.ipynb
// in https://github.com/mtalafha90/SFT (GPL-3.0), which adapts the
// research code transp.py. Same grid, flow profile 2, synthetic source,
// quenching and inflow options, and the same explicit scheme. The only
// change is that the time step shrinks automatically when the chosen
// diffusivity or flow would make the notebook's 1-day step unstable.
//
// It is a teaching model with a synthetic source, not a reconstruction of
// real cycles or a forecast.
(function (root) {
  'use strict';

  var R_SUN = 695.7;            // Mm
  var DAYS_PER_YEAR = 365.25;
  var N_LAT = 181;
  var SAMPLE_EVERY_DAYS = 30;
  var SOURCE_NORM_TAU_YEARS = 8; // fixed, so changing the decay time does not rescale the source
  var INITIAL_DIPOLE_G = 1.5;

  var DEFAULTS = {
    cycles: 6,
    cycleYears: 11,
    flow: 11,            // meridional-flow amplitude, m/s
    eta: 250,            // turbulent diffusivity, km^2/s
    tauYears: 8,         // decay time; Infinity switches decay off
    scatterDex: 0.13,    // cycle-to-cycle scatter of strengths, in dex
    seed: 2026,
    latitudeQuenching: 0,
    tiltQuenching: 0,
    inflow: 0            // converging inflows towards the activity belts, m/s
  };

  // Small seeded random generator (mulberry32) and a normal deviate.
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function normal(rand) {
    var u = 1 - rand(), v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function trapz(y, x, from, to) {
    var s = 0;
    for (var i = from; i < to; i++) s += 0.5 * (y[i] + y[i + 1]) * (x[i + 1] - x[i]);
    return s;
  }

  function run(options) {
    var p = {};
    for (var k in DEFAULTS) p[k] = (options && options[k] !== undefined) ? options[k] : DEFAULTS[k];

    var cycleDays = p.cycleYears * DAYS_PER_YEAR;
    var U0 = p.flow * 0.0864;              // m/s -> Mm/day
    var ETA = p.eta * 0.0864;              // km^2/s -> Mm^2/day
    var tauDays = isFinite(p.tauYears) ? p.tauYears * DAYS_PER_YEAR : Infinity;

    // Grid: theta is colatitude, from the north pole (0) to the south pole (pi).
    var theta = new Float64Array(N_LAT), lat = new Float64Array(N_LAT), sinT = new Float64Array(N_LAT);
    var dtheta = Math.PI / (N_LAT - 1);
    for (var i = 0; i < N_LAT; i++) {
      theta[i] = i * dtheta;
      lat[i] = 90 - theta[i] * 180 / Math.PI;
      sinT[i] = Math.sin(theta[i]);
    }
    var sinPlus = new Float64Array(N_LAT), sinMinus = new Float64Array(N_LAT);
    for (var h = 0; h < N_LAT; h++) {
      sinPlus[h] = Math.sin(theta[h] + 0.5 * dtheta);
      sinMinus[h] = Math.sin(theta[h] - 0.5 * dtheta);
    }
    var NORTH_END = (N_LAT - 1) / 2;       // index of the equator; north is 0..NORTH_END

    // Time step: the notebook's 1 day, or smaller if needed for stability.
    var dx = R_SUN * dtheta;
    var maxSpeed = (p.flow + 2 * p.inflow) * 0.0864;
    var dtMax = 1;
    if (ETA > 0) dtMax = Math.min(dtMax, 0.2 * dx * dx / ETA);
    if (maxSpeed > 0) dtMax = Math.min(dtMax, 0.5 * dx / maxSpeed);
    var subSteps = Math.ceil(1 / dtMax - 1e-9);
    var DT = 1 / subSteps;

    // Cycle strengths: 10^(normal * scatter), as in the notebook.
    var rand = rng(p.seed);
    var factors = [];
    for (var c = 0; c < p.cycles; c++) factors.push(Math.pow(10, normal(rand) * p.scatterDex));
    var baseScale = 0.0015 * Math.exp(7 / SOURCE_NORM_TAU_YEARS);

    function activityShape(phase) {
      var m = 12 * p.cycleYears * phase;
      return 0.00185 * m * m * m / (Math.exp(m * m / (48.7 * 48.7)) - 0.71);
    }
    var activityPeak = 0;
    for (var j = 0; j <= 1000; j++) activityPeak = Math.max(activityPeak, activityShape(j / 1000));

    function sourceProperties(t) {
      var cycle = Math.min(Math.floor(t / cycleDays), p.cycles - 1);
      var phase = Math.min(Math.max((t - cycle * cycleDays) / cycleDays, 0), 1);
      var f = factors[cycle];
      var lambdaI = 26.4 - 34.2 * phase + 16.1 * phase * phase;
      return {
        phase: phase,
        lat0: lambdaI * (14.6 + p.latitudeQuenching * (f - 1)) / 14.6,
        width: (0.14 + 1.05 * phase - 0.78 * phase * phase) * lambdaI,
        joy: 1.5 * (1 - p.tiltQuenching * (f - 1)),
        amplitude: baseScale * f * activityShape(phase),
        polarity: cycle % 2 === 0 ? -1 : 1
      };
    }

    var nh = new Float64Array(N_LAT), nl = new Float64Array(N_LAT),
        sh = new Float64Array(N_LAT), sl = new Float64Array(N_LAT),
        w1 = new Float64Array(N_LAT), w2 = new Float64Array(N_LAT);

    function source(t, out) {
      var s = sourceProperties(t);
      var width = Math.max(s.width, 1e-8);
      var delta = s.joy * Math.sin(s.lat0 * Math.PI / 180);
      var A = s.amplitude, P = s.polarity;
      var c1 = s.lat0 + delta, c2 = s.lat0 - delta, c3 = -s.lat0 - delta, c4 = -s.lat0 + delta;
      var k2 = -0.5 / (width * width);
      for (var i = 0; i < N_LAT; i++) {
        var L = lat[i], z1 = L - c1, z2 = L - c2, z3 = L - c3, z4 = L - c4;
        nh[i] = P * A * Math.exp(k2 * z1 * z1);
        nl[i] = -P * A * Math.exp(k2 * z2 * z2);
        sh[i] = -P * A * Math.exp(k2 * z3 * z3);
        sl[i] = P * A * Math.exp(k2 * z4 * z4);
        w1[i] = (nh[i] + sh[i]) * sinT[i];
        w2[i] = (nl[i] + sl[i]) * sinT[i];
      }
      // Balance the flux in each hemisphere, including cross-equatorial tails.
      var flux1 = trapz(w1, theta, 0, NORTH_END), flux2 = trapz(w2, theta, 0, NORTH_END);
      var corr = Math.abs(flux2) > 1e-30 ? -flux1 / flux2 : 1;
      for (var k = 0; k < N_LAT; k++) out[k] = nh[k] + corr * nl[k] + sh[k] + corr * sl[k];
      return out;
    }

    function flow(t, out) {
      var s = sourceProperties(t);
      var beltLat = 15 - 7 * s.phase * p.cycleYears / 13;
      var envelope = activityShape(s.phase) / activityPeak;
      for (var i = 0; i < N_LAT; i++) {
        var v = Math.abs(lat[i]) <= 75 ? p.flow * Math.sin(2.4 * lat[i] * Math.PI / 180) : 0;
        if (p.inflow > 0) {
          for (var c = -1; c <= 1; c += 2) {
            var off = lat[i] - c * beltLat;
            if (Math.abs(off) <= 15) v += -p.inflow * envelope * Math.sin(Math.PI * off / 15);
          }
        }
        out[i] = v;
      }
      return out;
    }

    function dipole(B) {
      var y = new Float64Array(N_LAT);
      for (var i = 0; i < N_LAT; i++) y[i] = B[i] * Math.cos(theta[i]) * sinT[i];
      return 1.5 * trapz(y, theta, 0, N_LAT - 1);
    }

    var B = new Float64Array(N_LAT), W = new Float64Array(N_LAT);
    for (var a = 0; a < N_LAT; a++) {
      B[a] = INITIAL_DIPOLE_G * Math.sin(lat[a] * Math.PI / 180);
      W[a] = R_SUN * sinT[a] * B[a];
    }
    W[0] = 0; W[N_LAT - 1] = 0;

    var S = new Float64Array(N_LAT), V = new Float64Array(N_LAT), F = new Float64Array(N_LAT),
        dW = new Float64Array(N_LAT);
    var totalDays = Math.round(p.cycles * cycleDays);
    var times = [0], fields = [Float64Array.from(B)], sources = [Float64Array.from(source(0, S))],
        dipoles = [dipole(B)];
    var cycleEnd = [];
    var nextCycle = 1;

    for (var day = 0; day < totalDays; day++) {
      for (var sub = 0; sub < subSteps; sub++) {
        var t = day + sub * DT;
        source(t, S);
        flow(t, V);
        for (var q = 0; q < N_LAT; q++) F[q] = V[q] * 0.0864 * W[q] / R_SUN;
        for (var n = 1; n < N_LAT - 1; n++) {
          var adv = (F[n + 1] - F[n - 1]) / (2 * dtheta);
          var right = sinPlus[n] * (B[n + 1] - B[n]) / dtheta;
          var left = sinMinus[n] * (B[n] - B[n - 1]) / dtheta;
          var diff = (ETA / R_SUN) * (right - left) / dtheta;
          var decay = isFinite(tauDays) ? -W[n] / tauDays : 0;
          dW[n] = adv + diff + decay + R_SUN * sinT[n] * S[n];
        }
        for (var m = 1; m < N_LAT - 1; m++) {
          W[m] += DT * dW[m];
          B[m] = W[m] / (R_SUN * sinT[m]);
        }
        W[0] = 0; W[N_LAT - 1] = 0;
        B[0] = B[2] + 0.5 * (B[1] - B[3]);
        B[N_LAT - 1] = B[N_LAT - 3] + 0.5 * (B[N_LAT - 2] - B[N_LAT - 4]);
      }
      if (!isFinite(B[NORTH_END])) throw new Error('The field became unstable.');
      var tNext = day + 1;
      if (tNext % SAMPLE_EVERY_DAYS === 0 || tNext === totalDays) {
        times.push(tNext);
        fields.push(Float64Array.from(B));
        sources.push(Float64Array.from(source(tNext, new Float64Array(N_LAT))));
        dipoles.push(dipole(B));
      }
      if (nextCycle <= p.cycles && tNext >= Math.round(nextCycle * cycleDays)) {
        cycleEnd.push({ cycle: nextCycle, strength: factors[nextCycle - 1], year: tNext / DAYS_PER_YEAR, dipole: dipole(B) });
        nextCycle++;
      }
    }

    return {
      params: p,
      latitude: Array.from(lat),
      years: times.map(function (d) { return d / DAYS_PER_YEAR; }),
      field: fields,
      source: sources,
      dipole: dipoles,
      initialDipole: dipoles[0],
      cycles: cycleEnd,
      subSteps: subSteps
    };
  }

  var api = { run: run, DEFAULTS: DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SFTModel = api;
})(this);
