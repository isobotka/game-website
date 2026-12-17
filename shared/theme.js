// The seasonal background behind the pages: Spooky (../img/spooky.svg) or Christmas (../img/christmas.svg), or none.
// Sets theme-spooky / theme-christmas / theme-off on <html> (the CSS is in theme.css).
// Loaded in <head> so the wrong theme never flashes on. The choice is remembered for every page; with no choice
// yet, December is Christmas and other months Spooky. The switches are on the homepage and in the games' banner; turning one on turns
// the other off. Fires 'themechange' on document when the theme changes (fun-facts.js listens).
(function () {
  var KEY = 'theme';
  var SWITCHES = { spooky: 'btnSpooky', christmas: 'btnChristmas' };
  var root = document.documentElement;

  function saved() {
    var t = null;
    try { t = localStorage.getItem(KEY); } catch (e) { /* ignore */ }
    if (t === 'off' || SWITCHES[t]) return t;
    return new Date().getMonth() === 11 ? 'christmas' : 'spooky';
  }

  function apply(theme) {
    root.classList.remove('theme-spooky', 'theme-christmas', 'theme-off');
    root.classList.add('theme-' + theme);
    Object.keys(SWITCHES).forEach(function (t) {
      var btn = document.getElementById(SWITCHES[t]);
      if (btn) btn.setAttribute('aria-checked', String(t === theme));
    });
    document.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
  }

  apply(saved());

  document.addEventListener('DOMContentLoaded', function () {
    apply(saved());
    Object.keys(SWITCHES).forEach(function (t) {
      var btn = document.getElementById(SWITCHES[t]);
      if (!btn) return;
      btn.addEventListener('click', function () {
        var theme = root.classList.contains('theme-' + t) ? 'off' : t;
        try { localStorage.setItem(KEY, theme); } catch (e) { /* ignore */ }
        apply(theme);
      });
    });
  });
})();
