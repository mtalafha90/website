// Publications page: search, "first author" filter and BibTeX export.
// Everything is read from the cards on the page, so it keeps working when
// the lists are regenerated from the CV.
(function () {
  'use strict';

  var ME = 'Talafha';

  function text(el, sel) { var n = el.querySelector(sel); return n ? n.textContent.replace(/\s+/g, ' ').trim() : ''; }
  // Venue text without the "Accepted …" badge.
  function venueText(card) {
    var v = card.querySelector('.pub-venue');
    if (!v) return '';
    var c = v.cloneNode(true);
    c.querySelectorAll('span').forEach(function (s) { s.remove(); });
    return c.textContent.replace(/\s+/g, ' ').trim();
  }

  // "Talafha, M. H., Al-Wardat, M. A., & Al-Naimiy, H. M. K." -> ["Talafha, M. H.", ...]
  function authors(card) {
    var parts = text(card, '.pub-authors').split(/,\s*/), out = [];
    for (var i = 0; i + 1 < parts.length; i += 2) out.push(parts[i].replace(/^&\s*/, '') + ', ' + parts[i + 1]);
    return out;
  }

  function tex(s) {
    return s.replace(/\\/g, '\\textbackslash{}').replace(/([&%$#_])/g, '\\$1')
      .replace(/–/g, '--').replace(/—/g, '---');
  }

  function bibtex(card) {
    var section = card.closest('section[data-bib]');
    var type = section ? section.getAttribute('data-bib') : 'misc';
    var a = authors(card), title = text(card, '.pub-title'), year = text(card, '.pub-year'), venue = venueText(card);
    var doiLink = card.querySelector('a[href*="doi.org/"]');
    var url = card.querySelector('a.pub-link');
    var f = [['author', a.join(' and ')], ['title', '{' + title + '}'], ['year', year]];
    var entry = 'misc';

    if (type === 'article') {
      entry = 'article';
      var inPress = / · /.test(venue);
      var bits = venue.split(' · ')[0].split(/,\s*/);
      f.push(['journal', bits[0]]);
      if (bits[1]) {
        var vol = bits[1].match(/^(\d+)\((\d+)\)$/);
        if (vol) { f.push(['volume', vol[1]]); f.push(['number', vol[2]]); }
        else if (/^\d+$/.test(bits[1]) && bits[2]) f.push(['volume', bits[1]]);
        else f.push(['pages', bits[1]]); // article number only
      }
      if (bits[2]) f.push(['pages', bits[2].replace(/–/g, '--')]);
      if (inPress) f.push(['note', 'In press']);
    } else if (type === 'unpublished') {
      entry = 'unpublished';
      f.push(['note', venue]);
    } else if (type === 'inproceedings') {
      entry = 'inproceedings';
      f.push(['booktitle', venue]);
    } else if (type === 'thesis') {
      var tb = venue.split(' · ');
      entry = /^PhD/i.test(tb[0]) ? 'phdthesis' : 'mastersthesis';
      if (tb[1]) f.push(['school', tb[1]]);
    }
    if (doiLink) f.push(['doi', doiLink.getAttribute('href').replace(/^https?:\/\/(dx\.)?doi\.org\//, '')]);
    else if (url) f.push(['url', url.getAttribute('href')]);

    var first = (a[0] || 'anon').split(',')[0].normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase();
    var word = (title.split(/\s+/).filter(function (w) { return w.length > 3; })[0] || 'paper').normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase();
    var lines = f.map(function (kv) {
      var v = kv[0] === 'title' ? '{' + tex(title) + '}' : tex(kv[1]);
      return '  ' + kv[0] + ' = {' + v + '}';
    });
    return '@' + entry + '{' + first + year + word + ',\n' + lines.join(',\n') + '\n}';
  }

  function copy(str) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(str);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = str; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); }
      ta.remove();
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.pub-card'));
    if (!cards.length) return;

    // BibTeX buttons
    cards.forEach(function (card) {
      var body = card.querySelector('.pub-title').parentNode;
      var row = body.querySelector('.pub-actions');
      if (!row) {
        row = document.createElement('div');
        row.className = 'pub-actions';
        body.querySelectorAll(':scope > a.pub-link').forEach(function (a) { row.appendChild(a); });
        body.appendChild(row);
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pub-link';
      btn.innerHTML = '<i class="fas fa-quote-right" aria-hidden="true"></i> <span>BibTeX</span>';
      btn.setAttribute('aria-label', 'Copy BibTeX for “' + text(card, '.pub-title') + '”');
      btn.addEventListener('click', function () {
        var label = btn.querySelector('span');
        copy(bibtex(card)).then(function () {
          label.textContent = 'Copied';
        }, function () {
          window.prompt('Copy the BibTeX below:', bibtex(card));
        }).then(function () { setTimeout(function () { label.textContent = 'BibTeX'; }, 2000); });
      });
      row.appendChild(btn);
    });

    // Citation counts and free versions (data/publications.json, refreshed
    // weekly by tools/update_metrics.py). Without the file, nothing is shown.
    function norm(t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
    function pill(href, icon, label) {
      var a = document.createElement('a');
      a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.className = 'pub-link';
      a.innerHTML = '<i class="fas ' + icon + '" aria-hidden="true"></i> ';
      a.appendChild(document.createTextNode(label));
      return a;
    }
    fetch('data/publications.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (data) {
      cards.forEach(function (card) {
        var key = norm(text(card, '.pub-title')), d = data[key], row = card.querySelector('.pub-actions');
        if (!d) return;
        delete data[key]; // a conference paper with the same title comes later on the page
        if (d.free) row.insertBefore(pill(d.free, 'fa-book-open', 'Free version'), row.lastChild);
        if (d.cited) {
          row.insertBefore(pill(d.cited_url, 'fa-quote-left', 'Cited by ' + d.cited), row.lastChild);
          document.getElementById('pubSource').hidden = false;
        }
      });
    }).catch(function () { /* the page works without it */ });

    // Every entry that is showing, as one .bib file
    document.getElementById('pubExport').addEventListener('click', function () {
      var seen = {};
      var all = cards.filter(function (c) { return !c.hidden; }).map(function (c) {
        return bibtex(c).replace(/^(@\w+\{)([^,]+)/, function (m, a, k) { // keys must be unique
          seen[k] = (seen[k] || 0) + 1;
          return a + k + (seen[k] > 1 ? String.fromCharCode(96 + seen[k]) : '');
        });
      });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([all.join('\n\n') + '\n'], { type: 'application/x-bibtex' }));
      a.download = 'talafha-publications.bib'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    });

    // Search and filter
    var tools = document.querySelector('.pub-tools');
    var search = document.getElementById('pubSearch');
    var countEl = document.getElementById('pubCount');
    var buttons = document.querySelectorAll('[data-filter]');
    var mode = 'all';
    if (tools) tools.hidden = false;

    var index = cards.map(function (c) {
      return {
        card: c,
        text: c.textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
        first: text(c, '.pub-authors').indexOf(ME) === 0
      };
    });

    function apply() {
      var q = (search.value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      var words = q ? q.split(/\s+/) : [];
      var shown = 0;
      index.forEach(function (it) {
        var ok = (mode === 'all' || it.first) && words.every(function (w) { return it.text.indexOf(w) !== -1; });
        it.card.hidden = !ok;
        if (ok) shown++;
      });
      document.querySelectorAll('section[data-bib]').forEach(function (s) {
        s.hidden = !s.querySelector('.pub-card:not([hidden])');
      });
      countEl.textContent = (q || mode !== 'all')
        ? (shown === 0 ? 'No publications match.' : 'Showing ' + shown + ' of ' + index.length + ' publications.')
        : '';
    }

    search.addEventListener('input', apply);
    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        mode = b.getAttribute('data-filter');
        buttons.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        apply();
      });
    });
  });
})();
