// Shared behaviour for every page: the light/dark theme button and the
// mobile menu.
(function () {
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function isDark() {
    var chosen = root.getAttribute('data-theme');
    if (chosen) return chosen === 'dark';
    return !!(media && media.matches);
  }

  function updateButtons() {
    var dark = isDark();
    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
      btn.setAttribute('aria-label', root.lang === 'ar'
        ? (dark ? 'التبديل إلى المظهر الفاتح' : 'التبديل إلى المظهر الداكن')
        : (dark ? 'Switch to light theme' : 'Switch to dark theme'));
      var icon = btn.querySelector('i');
      if (icon) icon.className = dark ? 'fas fa-sun' : 'fas fa-moon';
    });
  }

  function setTheme(theme) {
    root.setAttribute('data-theme', theme);
    try { localStorage.setItem('theme', theme); } catch (e) { /* private mode: the choice lasts for this page only */ }
    updateButtons();
  }

  document.addEventListener('DOMContentLoaded', function () {
    updateButtons();
    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () { setTheme(isDark() ? 'light' : 'dark'); });
    });
    if (media && media.addEventListener) media.addEventListener('change', updateButtons);

    // Close the mobile menu with Escape or a click elsewhere.
    var menu = document.querySelector('.mobile-menu');
    if (menu) {
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); }
      });
      document.addEventListener('click', function (e) {
        if (menu.open && !menu.contains(e.target)) menu.open = false;
      });
    }
  });
})();
