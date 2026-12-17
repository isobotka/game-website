// The seasonal background behind the pages: Spooky (../img/spooky.svg), Christmas (../img/christmas.svg) or none.
// Sets theme-spooky / theme-christmas / theme-off on <html> (the CSS is in theme.css).
// Loaded in <head> so the wrong theme never flashes on. The choice is remembered for every page; with no choice
// yet, December is Christmas and other months Spooky. The picker (radio buttons named site-theme) is on the homepage
// and in the games' banner. Fires 'themechange' on document when the theme changes (fun-facts.js listens).
(function () {
  var KEY = 'theme';
  var THEMES = ['spooky', 'christmas', 'off'];
  var root = document.documentElement;

  function saved() {
    var t = null;
    try { t = localStorage.getItem(KEY); } catch (e) { /* ignore */ }
    if (THEMES.indexOf(t) >= 0) return t;
    return new Date().getMonth() === 11 ? 'christmas' : 'spooky';
  }

  function radios() { return document.querySelectorAll('input[name="site-theme"]'); }

  function apply(theme) {
    THEMES.forEach(function (t) { root.classList.toggle('theme-' + t, t === theme); });
    radios().forEach(function (r) { r.checked = r.value === theme; });
    document.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
  }

  apply(saved());

  document.addEventListener('DOMContentLoaded', function () {
    apply(saved());
    radios().forEach(function (r) {
      r.addEventListener('change', function () {
        try { localStorage.setItem(KEY, r.value); } catch (e) { /* ignore */ }
        apply(r.value);
      });
    });
  });
})();
