// Keplerian orbit of a binary star. Same equations as eph() in backend.py of
// https://github.com/mtalafha90/PySVOrbit (MIT licence).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OrbitModel = factory();
})(this, function () {
  'use strict';
  var RAD = Math.PI / 180;

  function kepler(M, e) { // M = E - e sin E
    var E = e > 0.8 ? Math.PI : M;
    for (var i = 0; i < 100; i++) {
      var d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= d;
      if (Math.abs(d) < 1e-12) break;
    }
    return E;
  }

  // el: {P, T, e, a, W, w, i, K1, K2, V0}, angles in degrees.
  // Returns north and east offsets of star 2 from star 1 (arcsec), position
  // angle and separation, and the radial velocities of both stars (km/s).
  function at(el, t) {
    var ph = ((t - el.T) / el.P) % 1; if (ph < 0) ph += 1;
    var E = kepler(ph * 2 * Math.PI, el.e), cE = Math.cos(E), X = cE - el.e, Y = Math.sqrt(1 - el.e * el.e) * Math.sin(E);
    var cW = Math.cos(el.W * RAD), sW = Math.sin(el.W * RAD), cw = Math.cos(el.w * RAD), sw = Math.sin(el.w * RAD), ci = Math.cos(el.i * RAD);
    var north = el.a * ((cw * cW - sw * sW * ci) * X + (-sw * cW - cw * sW * ci) * Y);
    var east = el.a * ((cw * sW + sw * cW * ci) * X + (-sw * sW + cw * cW * ci) * Y);
    var f = el.e * cw + (X * cw - Y * sw) / (1 - el.e * cE);
    return {
      phase: ph, north: north, east: east, sep: Math.hypot(north, east), pa: (Math.atan2(east, north) / RAD + 360) % 360,
      rv1: el.V0 + el.K1 * f, rv2: el.V0 - el.K2 * f
    };
  }

  // Change the shape or tilt but keep the stars' masses and the size of the
  // orbit: the velocities then scale as sin i / sqrt(1 - e^2).
  function reshape(fit, change) {
    var el = Object.assign({}, fit, change);
    var s = Math.sin(el.i * RAD) / Math.sin(fit.i * RAD) * Math.sqrt((1 - fit.e * fit.e) / (1 - el.e * el.e));
    el.K1 = fit.K1 * s; el.K2 = fit.K2 * s;
    return el;
  }

  return { at: at, reshape: reshape };
});
