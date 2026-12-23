// Shared by the labs: theme colours, "copy link", "download picture" and
// embedding. A lab calls LabTools.share({...}) once it is ready.
(function () {
  'use strict';

  function rgb(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(/\s+/).map(Number);
  }
  function css(name) { return 'rgb(' + rgb(name).join(',') + ')'; }

  function onTheme(redraw) {
    new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    var mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
    if (mq && mq.addEventListener) mq.addEventListener('change', redraw);
    var timer;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(redraw, 150); });
  }

  // Size a canvas for the screen and return a cleared context.
  function canvas(cv) {
    var dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    var W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = '11px system-ui, sans-serif';
    return { ctx: ctx, w: w, h: h };
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return Promise.reject(new Error('no clipboard'));
  }

  // Numbers from the address (?flow=12&...), limited to each slider's range.
  function readInputs(inputs) {
    var q = new URLSearchParams(location.search), found = false;
    Object.keys(inputs).forEach(function (k) {
      if (!q.has(k) || q.get(k) === '') return;
      var v = Number(q.get(k));
      if (isFinite(v)) { inputs[k].value = v; found = true; } // a range input clamps the value itself
    });
    return found;
  }

  function link(params, embed) {
    var u = new URL(location.href), q = new URLSearchParams();
    Object.keys(params).forEach(function (k) { q.set(k, params[k]); });
    if (embed) q.set('embed', '1');
    u.search = q.toString(); u.hash = '';
    return u.href;
  }

  // One picture from several canvases, with titles and a source line.
  function picture(opts) {
    var S = 2, pad = 20, W = 0, H = pad + 34;
    opts.plots.forEach(function (p) { W = Math.max(W, p.canvas.clientWidth); H += p.canvas.clientHeight + 30; });
    W += 2 * pad; H += 26 + (opts.notes || []).length * 18;
    var out = document.createElement('canvas');
    out.width = W * S; out.height = H * S;
    var c = out.getContext('2d'), y = pad;
    c.scale(S, S);
    c.fillStyle = css('--c-white'); c.fillRect(0, 0, W, H);
    c.fillStyle = css('--c-gray-900'); c.textBaseline = 'top';
    c.font = 'bold 18px system-ui, sans-serif'; c.fillText(opts.title, pad, y); y += 30;
    c.font = '12px system-ui, sans-serif'; c.fillStyle = css('--c-gray-700');
    (opts.notes || []).forEach(function (n) { c.fillText(n, pad, y, W - 2 * pad); y += 18; });
    opts.plots.forEach(function (p) {
      c.font = 'bold 13px system-ui, sans-serif'; c.fillStyle = css('--c-gray-900');
      c.fillText(p.title, pad, y + 6, W - 2 * pad); y += 26;
      c.drawImage(p.canvas, pad, y, p.canvas.clientWidth, p.canvas.clientHeight); y += p.canvas.clientHeight + 4;
    });
    c.font = '11px system-ui, sans-serif'; c.fillStyle = css('--c-gray-600');
    c.fillText('Mohammed H. Talafha · ' + location.origin + location.pathname, pad, H - 22, W - 2 * pad);
    return out;
  }

  // opts: { params(): object, picture(): options for picture(), file: name }
  function share(opts) {
    var box = document.getElementById('labShare');
    if (!box) return;
    box.innerHTML =
      '<button type="button" class="lab-chip" data-do="link"><i class="fas fa-link" aria-hidden="true"></i> <span>Copy link to these settings</span></button>' +
      '<button type="button" class="lab-chip" data-do="png"><i class="fas fa-file-arrow-down" aria-hidden="true"></i> <span>Download picture</span></button>' +
      '<button type="button" class="lab-chip lab-extra" data-do="embed"><i class="fas fa-code" aria-hidden="true"></i> <span>Copy embed code</span></button>' +
      '<p class="sr-only" role="status"></p>' +
      '<textarea class="lab-copy" rows="3" readonly hidden aria-label="Text to copy"></textarea>';
    var status = box.querySelector('[role=status]'), area = box.querySelector('textarea');
    function say(btn, msg) {
      var s = btn.querySelector('span'), old = btn.getAttribute('data-label') || s.textContent;
      btn.setAttribute('data-label', old); s.textContent = msg; status.textContent = msg;
      setTimeout(function () { s.textContent = old; }, 2000);
    }
    box.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var what = btn.getAttribute('data-do');
      if (what === 'png') {
        picture(opts.picture()).toBlob(function (blob) {
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = opts.file; a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
          say(btn, 'Downloaded');
        });
        return;
      }
      var text = what === 'link' ? link(opts.params())
        : '<iframe src="' + link(opts.params(), true).replace(/&/g, '&amp;') + '" title="' + document.title.split(' | ')[0] + '" width="100%" height="900" style="border:0" loading="lazy"></iframe>';
      copy(text).then(function () { area.hidden = true; say(btn, 'Copied'); }, function () {
        area.value = text; area.hidden = false; area.focus(); area.select();
      });
    });
  }

  window.LabTools = { css: css, rgb: rgb, onTheme: onTheme, canvas: canvas, readInputs: readInputs, share: share };
})();
