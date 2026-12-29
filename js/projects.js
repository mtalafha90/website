// Projects page.
//
// CURATED holds the repositories with hand-written descriptions, in the
// order they appear. `links` adds extra links to a card. Entries marked `private: true` are private on GitHub and
// are not shown; delete that flag once a repository is made public.
// Any other public repository on GitHub is added after them automatically
// (newest first), using its GitHub description, unless it is listed in HIDDEN. If GitHub cannot be reached, only CURATED is shown.
(function () {
  var USER = 'mtalafha90';
  var HIDDEN = ['website', 'rv_code', 'OS', 'rvorbitwebpage', 'Input_tutorials_RV_Orbits', 'CV',
    'CoAtNet-Weights']; // downloads for CoAtNet_Mathematica, linked from its card

  var CURATED = [
    { name: 'NucNetPy', tag: 'Nuclear Astrophysics',
      description: 'A pure-Python nuclear reaction-network package that reproduces the main scientific workflows of the original C/C++ NucNet Tools ecosystem using a Python-native interface and JINA XML data.' },
    { name: 'CoAtNet_Mathematica', tag: 'Deep Learning / Wolfram',
      description: 'A Wolfram Language package that builds, trains and uses CoAtNet networks for images. Convolution finds local detail, and attention links distant parts of the image. It offers six pretrained networks, four of them converted from the PyTorch library timm.',
      links: [
        { text: 'Install from the Wolfram Paclet Repository', url: 'https://resources.wolframcloud.com/PacletRepository/resources/MohammedTalafha/CoAtNet/' },
        { text: 'Pretrained weights', url: 'https://github.com/mtalafha90/CoAtNet-Weights' }
      ] },
    { name: 'PINNS_WSO_SFT', private: true, tag: 'PINNs / Solar Physics',
      description: 'Physics-informed neural-network and source-informed surface flux transport framework for reconstructing, validating, and forecasting large-scale solar surface magnetic-field evolution across Solar Cycles 21–25.' },
    { name: 'PINNs_WSO', tag: 'PINNs / Solar Physics',
      description: 'Physics-informed neural-network models that use WSO magnetic-field data to study solar surface flux transport and polar-field evolution.' },
    { name: 'Algebraic_Nonlin_SFT', tag: 'Solar Cycle Modelling',
      description: 'Python implementation of an algebraic approach to investigate nonlinear suppression effects in the solar dynamo — simulating polar-field build-up through synthetic active-region emergence with tilt quenching (TQ), latitude quenching (LQ), and related nonlinearities.' },
    { name: 'SFT', tag: 'Surface Flux Transport',
      description: 'Surface flux transport modelling tools for simulating the evolution of the Sun’s large-scale photospheric magnetic field.' },
    { name: 'SO-PHI-SDO-HMI', private: true, tag: 'Solar Observations',
      description: 'Baseline workflow for comparing and combining Solar Orbiter/PHI-FDT and SDO/HMI line-of-sight magnetograms and estimating an approximate Carrington-style axial dipole proxy.' },
    { name: 'Sharjah_Criterion', tag: 'Lunar Astronomy',
      description: 'Data-driven lunar crescent visibility project built around a two-step empirical criterion derived from historical crescent-sighting reports.' },
    { name: 'Segmentation', tag: 'Image Processing / Solar',
      description: 'Jupyter notebook applying k-means clustering to segment and analyse sunspot images from solar observational data.' },
    { name: 'YU_WinterSchool_2026', tag: 'Education / Outreach',
      description: 'Hands-on Jupyter notebooks for an undergraduate winter school on space measurements of the Sun — covering solar magnetic field observations, instrument effects, measurement bias, and time-series models of the solar cycle.' },
    { name: 'Binary_Workshop_2026', tag: 'Workshop / Astronomy',
      description: 'Materials and organisational resources for the 2026 workshop on binary and multiple stellar systems, eclipsing binaries, and transiting exoplanets.' },
    { name: 'sft-iterative-map', private: true, tag: 'Solar Cycle / SFT',
      description: 'A reusable Python workflow that connects the parameters of the one-dimensional solar-cycle iterative map to the physics of the Babcock–Leighton dynamo, through surface-flux-transport simulations of observation-constrained active-region emergence.' },
    { name: 'QNN', private: true, tag: 'Quantum Neural Networks',
      description: 'Minimal first-step project for solving the 1D solar surface flux transport equation using a synthetic bipolar magnetic region source, a classical finite-difference SFT solver, a hybrid quantum neural network SFT solver, and diagnostics comparing the QNN solution with the classical reference.' },
    { name: 'Caputo', private: true, tag: 'Fractional Calculus / SFT',
      description: 'A 1-D axisymmetric Surface Flux Transport model of the solar photospheric magnetic field in which the time derivative is replaced by a Caputo fractional derivative of order q ∈ (0, 1], capturing memory effects in magnetic-field evolution.' }
  ];

  var grid = document.getElementById('projectsGrid');
  var status = document.getElementById('projectsStatus');
  if (!grid) return;

  function esc(text) {
    return String(text).replace(/[&<>'"`]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;', '`': '&#96;' }[c];
    });
  }

  function card(p) {
    var url = 'https://github.com/' + USER + '/' + encodeURIComponent(p.name);
    return '<li class="min-w-0 bg-gray-50 rounded-2xl shadow-sm p-6 border border-gray-200 hover:shadow-lg transition flex flex-col">' +
      '<div class="flex items-start justify-between gap-3 mb-4">' +
        '<div class="w-12 h-12 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-2xl" aria-hidden="true"><i class="fa-brands fa-github"></i></div>' +
        '<span class="text-xs font-semibold bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full">' + esc(p.tag || 'GitHub') + '</span>' +
      '</div>' +
      '<h3 class="text-xl font-bold text-gray-900 mb-2 break-words">' + esc(p.name) + '</h3>' +
      '<p class="text-gray-600 mb-5 flex-grow">' + esc(p.description || 'No description yet.') + '</p>' +
      (p.links ? '<ul class="mb-5 space-y-1 text-sm">' + p.links.map(function (l) {
        return '<li><a href="' + esc(l.url) + '" target="_blank" rel="noopener" class="font-semibold text-indigo-700 hover:underline">' + esc(l.text) + '</a></li>';
      }).join('') + '</ul>' : '') +
      '<a href="' + esc(url) + '" target="_blank" rel="noopener" class="inline-flex items-center justify-center gap-2 bg-gray-900 text-white font-semibold px-4 py-3 rounded-xl hover:bg-black transition">' +
        '<span class="min-w-0 break-words">Open ' + esc(p.name) + ' on GitHub</span> <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>' +
    '</li>';
  }

  function render(list) { grid.innerHTML = list.map(card).join(''); }

  var SHOWN = CURATED.filter(function (p) { return !p.private; });
  render(SHOWN);

  var known = {};
  CURATED.concat(HIDDEN.map(function (n) { return { name: n }; })).forEach(function (p) { known[p.name.toLowerCase()] = true; });

  // GitHub allows 60 anonymous requests an hour per visitor, so the answer
  // is kept in the browser for an hour.
  var CACHE_KEY = 'githubRepos', CACHE_MS = 60 * 60 * 1000;

  function cached() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (c && Date.now() - c.time < CACHE_MS) return c.repos;
    } catch (e) { /* storage unavailable */ }
    return null;
  }

  function load() {
    var c = cached();
    if (c) return Promise.resolve(c);
    return fetch('https://api.github.com/users/' + USER + '/repos?per_page=100&type=owner&sort=pushed')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (repos) {
        var slim = repos.map(function (r) {
          return { name: r.name, language: r.language, description: r.description, fork: r.fork, archived: r.archived, private: r.private };
        });
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ time: Date.now(), repos: slim })); } catch (e) { /* ignore */ }
        return slim;
      });
  }

  load()
    .then(function (repos) {
      var extra = repos
        .filter(function (r) { return !r.fork && !r.archived && !r.private && !known[r.name.toLowerCase()]; })
        .map(function (r) { return { name: r.name, tag: r.language || 'GitHub', description: r.description }; });
      if (extra.length) {
        render(SHOWN.concat(extra));
        if (status) status.textContent = extra.length + ' more ' + (extra.length === 1 ? 'repository' : 'repositories') + ' added automatically from GitHub.';
      }
    })
    .catch(function () { /* GitHub unavailable or rate-limited: the curated list is already shown */ });
})();
