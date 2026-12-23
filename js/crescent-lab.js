// Crescent checker: choose a new moon, an evening and a place.
(function () {
  'use strict';
  var form = document.getElementById('moonForm');
  if (!form) return;
  var M = window.CrescentModel, T = window.LabTools, DAY = 86400000;
  var $ = function (id) { return document.getElementById(id); };

  var CITIES = [
    ['Sharjah', 25.3463, 55.4209, 'Asia/Dubai'], ['Amman', 31.95, 35.93, 'Asia/Amman'], ['Baghdad', 33.31, 44.37, 'Asia/Baghdad'],
    ['Budapest', 47.5, 19.04, 'Europe/Budapest'], ['Cairo', 30.04, 31.24, 'Africa/Cairo'], ['Cape Town', -33.92, 18.42, 'Africa/Johannesburg'],
    ['Dhaka', 23.81, 90.41, 'Asia/Dhaka'], ['Irbid', 32.56, 35.85, 'Asia/Amman'], ['Istanbul', 41.01, 28.98, 'Europe/Istanbul'],
    ['Jakarta', -6.21, 106.85, 'Asia/Jakarta'], ['Jerusalem', 31.78, 35.22, 'Asia/Jerusalem'], ['Karachi', 24.86, 67.0, 'Asia/Karachi'],
    ['Khartoum', 15.5, 32.56, 'Africa/Khartoum'], ['Kuala Lumpur', 3.14, 101.69, 'Asia/Kuala_Lumpur'], ['Lagos', 6.52, 3.38, 'Africa/Lagos'],
    ['London', 51.51, -0.13, 'Europe/London'], ['Makkah', 21.42, 39.83, 'Asia/Riyadh'], ['Muscat', 23.59, 58.38, 'Asia/Muscat'],
    ['New York', 40.71, -74.01, 'America/New_York'], ['Rabat', 34.02, -6.84, 'Africa/Casablanca'], ['Riyadh', 24.71, 46.68, 'Asia/Riyadh'],
    ['São Paulo', -23.55, -46.63, 'America/Sao_Paulo'], ['Sydney', -33.87, 151.21, 'Australia/Sydney'], ['Tehran', 35.69, 51.39, 'Asia/Tehran'],
    ['Tunis', 36.81, 10.18, 'Africa/Tunis']
  ];
  // Same colours as the maps in the paper, best first.
  var BANDS = [
    { k: 'A', name: 'Naked-eye sighting likely', say: 'The crescent should be detectable, and if it is seen, the naked eye is likely to be enough.', c: '#0d366b' },
    { k: 'B', name: 'Borderline for the naked eye', say: 'The crescent should be detectable, but seeing it with the naked eye is borderline.', c: '#1c5cab' },
    { k: 'C', name: 'Binoculars or a telescope likely needed', say: 'The crescent is likely to be seen only with binoculars or a telescope.', c: '#3987e5' },
    { k: 'D', name: 'Marginal', say: 'Seeing the crescent is doubtful, even with optical aid.', c: '#86b6ef' },
    { k: 'E', name: 'Not detectable', say: 'The crescent is not expected to be seen.', c: '#cde2fb' }
  ];
  // Smallest and largest values in the 4,470 sighting records.
  var RANGE = { arcv: [-5.4, 25.4], arcl: [0.3, 30.1], lag: [-39.3, 170.1] };

  var place = null, moon = null, day = null, moons = [], grid = null, eph = {};
  function iso(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function ephFor(d) { return eph[d] || (eph[d] = M.ephemeris(d)); }
  function longDay(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); }
  function clock(ms) {
    return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: place.tz || 'UTC' }) + (place.tz ? '' : ' UT');
  }
  function islamicMonth(ms) {
    try {
      var p = new Intl.DateTimeFormat('en-GB-u-ca-islamic-umalqura', { month: 'long', year: 'numeric', timeZone: 'UTC' }).formatToParts(new Date(ms + 5 * DAY));
      var g = function (t) { return (p.find(function (x) { return x.type === t; }) || {}).value; };
      return /^\d+$/.test(g('month')) ? '' : g('month') + ' ' + g('year');
    } catch (e) { return ''; }
  }

  // ---------------------------------------------------------- choices
  CITIES.forEach(function (c, i) { $('moonCity').add(new Option(c[0], i)); });
  function setCity(i) { var c = CITIES[i]; place = { name: c[0], lat: c[1], lon: c[2], tz: c[3] }; $('moonCity').value = i; }
  function setPoint(lat, lon, name, tz) {
    place = { name: name || (Math.abs(lat).toFixed(1) + '°' + (lat < 0 ? 'S' : 'N') + ', ' + Math.abs(lon).toFixed(1) + '°' + (lon < 0 ? 'W' : 'E')), lat: lat, lon: lon, tz: tz };
    $('moonCity').value = '';
  }

  function listMoons(around) {
    moons = [];
    var t = M.newMoonNear(around);
    for (var i = -2; i <= 12; i++) moons.push(M.newMoonNear(t + i * 29.530588 * DAY));
    $('moonMonth').innerHTML = '';
    moons.forEach(function (ms) {
      var name = islamicMonth(ms);
      $('moonMonth').add(new Option(new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) + (name ? ' (' + name + ')' : ''), ms));
    });
    return t;
  }
  function setMoon(ms, d) {
    moon = ms; $('moonMonth').value = ms;
    var first = iso(ms);
    day = d && d >= first && d <= iso(ms + 2 * DAY) ? d : iso(ms + DAY);
  }

  // ---------------------------------------------------------- output
  function percent(p) { return p < 0.01 ? 'under 1%' : p > 0.99 ? 'over 99%' : Math.round(100 * p) + '%'; }
  function duration(min) {
    var m = Math.round(Math.abs(min)), h = Math.floor(m / 60);
    return (h ? h + ' h ' : '') + (m % 60) + ' min';
  }

  function drawEvenings() {
    var box = $('moonEvenings');
    box.innerHTML = '';
    [0, 1, 2].forEach(function (k) {
      var d = iso(moon + k * DAY), r = M.evening(ephFor(d), place.lat, place.lon), b = r ? BANDS[r.band] : null;
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'moon-evening'; btn.setAttribute('aria-pressed', String(d === day));
      btn.innerHTML = '<span class="moon-swatch" style="background:' + (b ? b.c : 'transparent') + ';color:' + (r && r.band > 2 ? '#0b0b0b' : '#fff') + '">' + (b ? b.k : '–') + '</span>' +
        '<span><strong>' + longDay(d) + '</strong><br>' + (b ? b.name : 'No sunset or moonset') + '</span>';
      btn.addEventListener('click', function () { day = d; update(); $('moonEvenings').children[k].focus(); });
      box.appendChild(btn);
    });
  }

  function drawResult() {
    var r = M.evening(ephFor(day), place.lat, place.lon), box = $('moonResult');
    if (!r) {
      box.innerHTML = '<p class="font-semibold text-gray-900">' + place.name + ', ' + longDay(day) + '</p><p class="text-gray-700 mt-2">The Sun or the Moon does not set here on this date, so the criterion cannot be used.</p>';
      return;
    }
    var b = BANDS[r.band], age = (r.sunset - moon) / 3600000, down = r.lag < 0;
    var out = ['arcv', 'arcl', 'lag'].some(function (k) { return r[k] < RANGE[k][0] || r[k] > RANGE[k][1]; });
    var bar = function (label, p) {
      return '<div><div class="flex justify-between text-sm gap-3"><span class="text-gray-700">' + label + '</span><strong class="text-gray-900">' + percent(p) + '</strong></div>' +
        '<div class="moon-bar" aria-hidden="true"><span style="width:' + (100 * p).toFixed(1) + '%"></span></div></div>';
    };
    var row = function (a, v) { return '<div class="flex justify-between gap-3 py-1 border-b border-gray-200"><dt class="text-gray-600">' + a + '</dt><dd class="font-semibold text-gray-900 tabular-nums text-right">' + v + '</dd></div>'; };
    box.innerHTML =
      '<div class="flex items-center gap-4"><span class="moon-swatch moon-swatch-lg" style="background:' + b.c + ';color:' + (r.band > 2 ? '#0b0b0b' : '#fff') + '">' + b.k + '</span>' +
      '<div><p class="text-sm text-gray-600">' + place.name + ' · evening of ' + longDay(day) + '</p><p class="text-lg font-bold text-gray-900">' + b.name + '</p></div></div>' +
      '<p class="text-gray-700 mt-3">' + (down ? 'The Moon has already set at sunset. ' : '') + b.say + '</p>' +
      '<div class="space-y-3 mt-4">' + bar('Chance that it is seen at all', r.pDet) + bar('If seen, chance that the naked eye is enough', r.pEye) + '</div>' +
      '<dl class="text-sm mt-4 grid sm:grid-cols-2 gap-x-6">' +
      row('Sunset', clock(r.sunset)) + row('Moonset', clock(r.moonset)) +
      row(down ? 'Moon sets before the Sun by' : 'Moon stays up after sunset', duration(r.lag)) +
      row('Moon’s age', age < 0 ? 'new moon not yet reached' : age.toFixed(1) + ' hours') +
      row('Moon above the Sun (ARCV)', r.arcv.toFixed(1) + '°') + row('Moon–Sun angle (ARCL)', r.arcl.toFixed(1) + '°') + '</dl>' +
      (out ? '<p class="text-sm text-gray-700 mt-3"><strong>Take care:</strong> this case lies outside the range of the sightings the criterion was built from.</p>' : '');
  }

  var cv = $('moonMap'), LATMAX = 60;
  function drawMap() {
    var s = T.canvas(cv), c = s.ctx, X = function (lon) { return (lon + 180) / 360 * s.w; }, Y = function (lat) { return (LATMAX - lat) / (2 * LATMAX) * s.h; };
    var img = document.createElement('canvas'); img.width = grid.nx; img.height = grid.ny;
    var ic = img.getContext('2d'), id = ic.createImageData(grid.nx, grid.ny), none = T.rgb('--c-gray-300');
    for (var i = 0; i < grid.bands.length; i++) {
      var b = grid.bands[i], col = b === 255 ? none : [1, 3, 5].map(function (k) { return parseInt(BANDS[b].c.substr(k, 2), 16); });
      id.data[4 * i] = col[0]; id.data[4 * i + 1] = col[1]; id.data[4 * i + 2] = col[2]; id.data[4 * i + 3] = 255;
    }
    ic.putImageData(id, 0, 0);
    c.imageSmoothingEnabled = false; c.drawImage(img, 0, 0, s.w, s.h);
    var path = new Path2D();
    window.LAND_OUTLINES.forEach(function (r) {
      for (var k = 0; k < r.length; k += 2) { // do not join points across the date line
        path[k && Math.abs(r[k] - r[k - 2]) < 180 ? 'lineTo' : 'moveTo'](X(r[k]), Y(r[k + 1]));
      }
    });
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2.4; c.stroke(path);
    c.strokeStyle = '#0b0b0b'; c.lineWidth = 0.8; c.stroke(path);
    var x = X(place.lon), y = Y(Math.max(-59, Math.min(59, place.lat)));
    c.beginPath(); c.arc(x, y, 6, 0, 2 * Math.PI); c.fillStyle = '#eda100'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#0b0b0b'; c.stroke();
  }

  function update(sameDay) {
    if (!sameDay) grid = M.map(ephFor(day), 1.5, LATMAX);
    drawEvenings(); drawResult(); drawMap();
    var n = [0, 0, 0, 0, 0]; grid.bands.forEach(function (b) { if (b < 5) n[b]++; });
    $('moonMapTitle').textContent = 'evening of ' + longDay(day);
    cv.setAttribute('aria-label', 'World map of the Sharjah criterion for the evening of ' + longDay(day) + '. ' +
      (n[0] ? 'Naked-eye sighting is likely in ' + Math.max(1, Math.round(100 * n[0] / grid.bands.length)) + '% of the area shown.' : 'Naked-eye sighting is not likely anywhere shown.') +
      ' Use the place menu to check a city.');
    $('moonInfo').textContent = 'New moon: ' + new Date(moon).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UT';
  }

  // ---------------------------------------------------------- events
  $('moonMonth').addEventListener('change', function () { setMoon(+this.value); update(); });
  $('moonCity').addEventListener('change', function () { setCity(+this.value); update(true); });
  $('moonDate').addEventListener('change', function () {
    var ms = Date.parse(this.value + 'T18:00:00Z');
    if (!(ms > Date.UTC(1900, 0, 1) && ms < Date.UTC(2101, 0, 1))) return;
    eph = {}; setMoon(listMoons(ms), this.value); update();
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  cv.addEventListener('click', function (e) {
    var b = cv.getBoundingClientRect();
    setPoint(LATMAX - (e.clientY - b.top) / b.height * 2 * LATMAX, (e.clientX - b.left) / b.width * 360 - 180);
    update(true);
  });
  if (!navigator.geolocation) $('moonHere').hidden = true;
  $('moonHere').addEventListener('click', function () {
    var st = $('moonStatus'); st.textContent = 'Finding your location…';
    navigator.geolocation.getCurrentPosition(function (p) {
      st.textContent = 'Using your location. It stays in your browser.';
      // One decimal (about 10 km) is plenty, and keeps the exact spot out of shared links.
      setPoint(+p.coords.latitude.toFixed(1), +p.coords.longitude.toFixed(1), 'Your location', Intl.DateTimeFormat().resolvedOptions().timeZone);
      update(true);
    }, function () { st.textContent = 'Your location is not available. Choose a city or click the map instead.'; });
  });

  $('moonLegend').innerHTML = BANDS.map(function (b, i) {
    return '<li class="flex items-center gap-2"><span class="moon-swatch" style="background:' + b.c + ';color:' + (i > 2 ? '#0b0b0b' : '#fff') + '">' + b.k + '</span>' + b.name + '</li>';
  }).join('');

  // ---------------------------------------------------------- start
  var q = new URLSearchParams(location.search), d0 = q.get('date'), la = parseFloat(q.get('lat')), lo = parseFloat(q.get('lon'));
  var asked = /^\d{4}-\d\d-\d\d$/.test(d0 || '') ? Date.parse(d0 + 'T18:00:00Z') : NaN;
  if (Math.abs(la) <= 66 && Math.abs(lo) <= 180) {
    var i = CITIES.findIndex(function (c) { return Math.abs(c[1] - la) < 0.02 && Math.abs(c[2] - lo) < 0.02; });
    if (i >= 0) setCity(i); else setPoint(la, lo);
  } else setCity(0);
  if (asked > Date.UTC(1900, 0, 1) && asked < Date.UTC(2101, 0, 1)) setMoon(listMoons(asked), d0);
  else {
    listMoons(Date.now()); // the current new moon until three days after it, then the next one
    setMoon(moons.find(function (m) { return m > Date.now() - 3 * DAY; }));
  }
  update();
  T.onTheme(drawMap);
  T.share({
    file: 'crescent-visibility.png',
    params: function () { return { date: day, lat: +place.lat.toFixed(2), lon: +place.lon.toFixed(2) }; },
    picture: function () {
      var r = M.evening(ephFor(day), place.lat, place.lon);
      return {
        title: 'Crescent visibility, evening of ' + longDay(day),
        notes: [r ? place.name + ': band ' + r.letter + ', ' + BANDS[r.band].name.toLowerCase() + ' (seen at all ' + percent(r.pDet) + '; naked eye, if seen ' + percent(r.pEye) + ')' : place.name,
          BANDS.map(function (b) { return b.k + ' ' + b.name.toLowerCase(); }).join(' · ') + ' (dark to light)'],
        plots: [{ title: 'Sharjah criterion at local sunset', canvas: cv }]
      };
    }
  });
})();
