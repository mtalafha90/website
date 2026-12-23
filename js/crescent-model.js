// The Sharjah criterion for lunar crescent visibility, in JavaScript.
//
// Follows analysis/visibility_maps.py and the two fitted models in
// https://github.com/mtalafha90/Sharjah_Criterion (MIT licence):
//   sunset  Sun's centre at altitude -0:50, no atmosphere, sea level;
//   ARCV    Moon altitude minus Sun altitude at sunset (degrees);
//   ARCL    angle between the Sun and the Moon at sunset (degrees);
//   lag     moonset minus sunset (minutes). Moonset is the upper limb with
//           standard refraction, rounded down to the whole minute; the lag
//           is negative if the Moon has already set.
// Sun and Moon positions come from Astronomy Engine (js/vendor, MIT licence).
// They are tabulated every hour and interpolated, so a world map is quick.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('astronomy-engine'));
  else root.CrescentModel = factory(root.Astronomy);
})(typeof self !== 'undefined' ? self : this, function (A) {
  'use strict';

  var RAD = Math.PI / 180, HOUR = 3600000, MIN = 60000;
  var AU_KM = 149597870.7, MOON_KM = 1737.4;
  var SUN_ALT = -50 / 60;         // Sun's centre at sunset
  var MOON_REFRACTION = 0.62;   // at the horizon: 1010 hPa, 15 C, as in PyEphem

  // Final models, fitted on all 4,470 records (models/*.joblib).
  // Predictors: ARCV, ARCL, lag.
  var STAGE1 = { // P_det: seen by any means
    mean: [9.339400449932436, 12.513869459600299, 48.43574727601044],
    sd: [5.024706093541591, 5.373570395036817, 26.904094126365248],
    coef: [0.462084059727099, 0.8009833943076041, 0.9098578570059158], intercept: -0.08942048619787905
  };
  var STAGE2 = { // P_eye: if seen, seen with the naked eye
    mean: [12.46188912274473, 15.780840847756407, 65.35749364917093],
    sd: [4.03333741850258, 4.3134130373086945, 21.982386122308135],
    coef: [1.674311505378044, 0.9114619107635995, 0.9648270704360471], intercept: 2.6877330106896107
  };
  function logistic(m, x) {
    var z = m.intercept;
    for (var i = 0; i < 3; i++) z += m.coef[i] * (x[i] - m.mean[i]) / m.sd[i];
    return 1 / (1 + Math.exp(-z));
  }
  var BANDS = 'ABCDE';
  function classify(arcv, arcl, lag) {
    var x = [arcv, arcl, lag], pDet = logistic(STAGE1, x), pEye = logistic(STAGE2, x);
    var b = pDet < 0.3 ? 4 : pDet < 0.5 ? 3 : pEye < 0.3 ? 2 : pEye < 0.6 ? 1 : 0;
    return { pDet: pDet, pEye: pEye, band: b, letter: BANDS[b] };
  }

  // ---------------------------------------------------------------- sky
  // Sun and Moon (km, true equator of date) and sidereal time around the
  // evening of a date, for every longitude.
  function ephemeris(day) {
    var t0 = Date.parse(day + 'T00:00:00Z') - 18 * HOUR, n = 18 + 78;
    var tab = new Float64Array(n * 7), prev = null;
    for (var k = 0; k < n; k++) {
      var t = A.MakeTime(new Date(t0 + k * HOUR)), rot = A.Rotation_EQJ_EQD(t);
      var s = A.RotateVector(rot, A.GeoVector('Sun', t, true)), m = A.RotateVector(rot, A.GeoVector('Moon', t, true));
      var g = A.SiderealTime(t) * 15 * RAD;
      if (prev !== null) while (g < prev) g += 2 * Math.PI;
      prev = g;
      tab.set([s.x * AU_KM, s.y * AU_KM, s.z * AU_KM, m.x * AU_KM, m.y * AU_KM, m.z * AU_KM, g], k * 7);
    }
    return { day: day, t0: t0, n: n, tab: tab };
  }
  var P = new Float64Array(7);
  function at(e, ms) { // cubic interpolation in the hourly table, into P
    var u = (ms - e.t0) / HOUR, k = Math.max(1, Math.min(e.n - 3, Math.floor(u))), f = u - k, T = e.tab;
    var a = -f * (f - 1) * (f - 2) / 6, b = (f + 1) * (f - 1) * (f - 2) / 2, c = -(f + 1) * f * (f - 2) / 2, d = (f + 1) * f * (f - 1) / 6;
    for (var j = 0; j < 7; j++) P[j] = a * T[(k - 1) * 7 + j] + b * T[k * 7 + j] + c * T[(k + 1) * 7 + j] + d * T[(k + 2) * 7 + j];
  }
  function site(lat, lon) { // WGS84, sea level
    var phi = lat * RAD, f = 1 / 298.257223563, e2 = f * (2 - f), N = 6378.137 / Math.sqrt(1 - e2 * Math.sin(phi) * Math.sin(phi));
    return { lon: lon * RAD, lonDeg: lon, s: Math.sin(phi), c: Math.cos(phi), r: N * Math.cos(phi), z: N * (1 - e2) * Math.sin(phi) };
  }
  // Topocentric altitude, azimuth (degrees), unit vector and distance of the
  // Sun (o = 0) or Moon (o = 3), without refraction. Call at() first.
  function look(p, o) {
    var th = P[6] + p.lon, ct = Math.cos(th), st = Math.sin(th);
    var x = P[o] - p.r * ct, y = P[o + 1] - p.r * st, z = P[o + 2] - p.z, d = Math.sqrt(x * x + y * y + z * z);
    x /= d; y /= d; z /= d;
    var h = x * ct + y * st, east = -x * st + y * ct;
    return { alt: Math.asin(h * p.c + z * p.s) / RAD, az: Math.atan2(east, z * p.c - h * p.s) / RAD, x: x, y: y, z: z, d: d };
  }

  function sunset(e, p) {
    var noon = Date.parse(e.day + 'T12:00:00Z') - p.lonDeg / 15 * HOUR, t = noon + 6 * HOUR, s0 = Math.sin(SUN_ALT * RAD);
    for (var i = 0; i < 8; i++) {
      at(e, t);
      var v = look(p, 0), dec = Math.asin(v.z), cosH = (s0 - p.s * v.z) / (p.c * Math.cos(dec));
      if (!(Math.abs(cosH) < 1)) return NaN; // the Sun does not set, or does not rise
      var H = P[6] + p.lon - Math.atan2(v.y, v.x), dt = Math.acos(cosH) - Math.atan2(Math.sin(H), Math.cos(H));
      dt = Math.atan2(Math.sin(dt), Math.cos(dt)) / (2 * Math.PI) * 23.9345 * HOUR;
      t += dt;
      if (Math.abs(dt) < 20) break;
    }
    return t;
  }
  function limb(e, p, t) { // height of the Moon's upper limb above the visible horizon
    at(e, t);
    var v = look(p, 3);
    return v.alt + Math.asin(MOON_KM / v.d) / RAD + MOON_REFRACTION;
  }
  function moonset(e, p, t) {
    var up = limb(e, p, t) > 0, step = (up ? 1 : -1) * 15 * MIN, a = t, b = t, i = 0;
    do { a = b; b += step; if (++i > 104) return NaN; } while ((limb(e, p, b) > 0) === up);
    var lo = Math.min(a, b), hi = Math.max(a, b); // up at lo, down at hi
    while (hi - lo > 200) { var m = (lo + hi) / 2; if (limb(e, p, m) > 0) lo = m; else hi = m; }
    return hi;
  }

  function evening(e, lat, lon) {
    var p = site(lat, lon), t = sunset(e, p);
    if (isNaN(t)) return null;
    at(e, t);
    var s = look(p, 0), m = look(p, 3), set = moonset(e, p, t);
    if (isNaN(set)) return null;
    var cross = Math.hypot(s.y * m.z - s.z * m.y, s.z * m.x - s.x * m.z, s.x * m.y - s.y * m.x);
    var daz = Math.abs(((m.az - s.az) % 360 + 540) % 360 - 180);
    var out = {
      sunset: t, moonset: set, arcv: m.alt - s.alt, daz: daz, moonAlt: m.alt,
      arcl: Math.atan2(cross, s.x * m.x + s.y * m.y + s.z * m.z) / RAD,
      lag: (Math.floor(set / MIN) * MIN - t) / MIN
    };
    var c = classify(out.arcv, out.arcl, out.lag);
    for (var k in c) out[k] = c[k];
    return out;
  }

  // Bands on a grid; 255 where there is no sunset or moonset.
  function map(e, step, latMax) {
    var nx = Math.round(360 / step), ny = Math.round(2 * latMax / step), g = new Uint8Array(nx * ny);
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var r = evening(e, latMax - (j + 0.5) * step, -180 + (i + 0.5) * step);
      g[j * nx + i] = r ? r.band : 255;
    }
    return { nx: nx, ny: ny, step: step, latMax: latMax, bands: g };
  }

  function newMoonNear(ms) { // the new moon closest to a time
    var a = A.SearchMoonPhase(0, new Date(ms - 32 * 24 * HOUR), 40), best = null;
    for (var i = 0; i < 4 && a; i++) {
      var t = a.date.getTime();
      if (best === null || Math.abs(t - ms) < Math.abs(best - ms)) best = t;
      a = A.SearchMoonPhase(0, new Date(t + 20 * 24 * HOUR), 40);
    }
    return best;
  }

  return { ephemeris: ephemeris, evening: evening, map: map, classify: classify, newMoonNear: newMoonNear };
});
