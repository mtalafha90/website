// Home page: keep the "at a glance" numbers in step with the other pages.
// The numbers written in index.html are used if a page cannot be read.
(function () {
  function count(url, selector, key) {
    var el = document.querySelector('[data-count="' + key + '"]');
    if (!el || !window.fetch || !window.DOMParser) return;
    fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (html) {
        var n = new DOMParser().parseFromString(html, 'text/html').querySelectorAll(selector).length;
        if (n > 0) el.textContent = n;
      })
      .catch(function () { /* keep the number already shown */ });
  }
  count('Publications.html', '#pubs-journal .pub-card', 'papers');
  count('Activities.html', '.badge-talk, .badge-poster, .badge-online', 'talks');
})();
