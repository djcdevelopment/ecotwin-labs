// Lightweight public-only Microsoft Clarity interaction tagging (no-op on localhost).
(function () {
  if (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) return;
  function tag(k, v) {
    if (typeof window.clarity === 'function') {
      try { window.clarity('set', k, String(v)); } catch (_) {}
    }
  }
  const page = location.pathname.includes('cold-test')
    ? 'cold_test'
    : (location.pathname.includes('crisis')
      ? 'crisis'
      : (location.pathname.includes('cliff') ? 'cliffs' : 'trade'));
  tag('lab', page);
  document.addEventListener('click', (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('button, a') : null;
    if (!btn) return;
    const id = btn.id || '';
    if (id === 'btn-lens-command' || id === 'btn-lens-atlas') tag('lens', btn.dataset.lens || id);
    else if (id === 'btn-xray') tag('used_xray', '1');
    else if (id === 'btn-envoy') tag('used_envoy', '1');
    else if (id === 'btn-towers') tag('used_towers', '1');
    else if (id === 'btn-debt-trap') tag('used_debt_trap', '1');
    else if (id === 'btn-fork-ghost') tag('used_ghost_fork', '1');
    else if (btn.dataset && btn.dataset.scale !== undefined) tag('scale', btn.dataset.scale);
    else if (btn.dataset && btn.dataset.era !== undefined) tag('era', btn.dataset.era);
    else if (btn.dataset && btn.dataset.monetary !== undefined) tag('monetary', btn.dataset.monetary);
    else if (btn.dataset && btn.dataset.arch !== undefined) tag('archetype', btn.dataset.arch);
  }, { passive: true });
})();
