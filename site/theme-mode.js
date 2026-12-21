/* Alternância global e persistente de tema claro/escuro. */
(() => {
  'use strict';
  const key = 'protec-theme-mode';
  const animationKey = 'protec-theme-animation';
  let animationOverride = false;
  try { animationOverride = localStorage.getItem(animationKey) === 'on'; } catch {}
  try {
    const url = new URL(window.location.href);
    const option = url.searchParams.get('animacao-tema');
    if (option === 'ativada' || option === 'padrao') {
      animationOverride = option === 'ativada';
      try {
        if (animationOverride) localStorage.setItem(animationKey, 'on');
        else localStorage.removeItem(animationKey);
      } catch {}
      url.searchParams.delete('animacao-tema');
      try { window.history.replaceState(window.history.state, '', url.href); } catch {}
    }
  } catch {}
  if (animationOverride) {
    document.documentElement.dataset.themeAnimation = 'on';
  } else delete document.documentElement.dataset.themeAnimation;
  const assetRoot=new URL('./',document.currentScript.src);
  const systemTheme=window.matchMedia('(prefers-color-scheme: dark)');
  const validMode = value => value === 'dark' || value === 'light' ? value : null;
  const defaultMode = () => systemTheme.matches ? 'dark' : 'light';
  let savedMode = null;
  try { savedMode = validMode(localStorage.getItem(key)); } catch {}
  let mode = savedMode ?? defaultMode();
  let themeTransitionRunning = false;
  let colorTransitionTimer = null;

  function setMode(nextMode, smooth = false) {
    mode = nextMode;
    savedMode = mode;
    try { localStorage.setItem(key, savedMode); } catch {}
    apply(smooth);
  }

  function transitionColors(nextMode) {
    const root = document.documentElement;
    clearTimeout(colorTransitionTimer);
    root.classList.remove('theme-changing');
    root.classList.add('theme-color-transition');
    // Establish the current colors before changing the theme attribute.
    void getComputedStyle(root).color;
    setMode(nextMode, true);
    colorTransitionTimer = setTimeout(() => {
      root.classList.remove('theme-color-transition');
      colorTransitionTimer = null;
    }, 350);
  }

  function toggleFrom(button) {
    if (themeTransitionRunning) return;
    const nextMode = mode === 'dark' ? 'light' : 'dark';
    const reduce = !animationOverride && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return setMode(nextMode);
    if (typeof document.startViewTransition !== 'function' || !button?.getBoundingClientRect) return transitionColors(nextMode);
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const root = document.documentElement;
    root.style.setProperty('--theme-reveal-x', x + 'px');
    root.style.setProperty('--theme-reveal-y', y + 'px');
    root.style.setProperty('--theme-reveal-radius', radius + 'px');
    root.classList.add(nextMode === 'light' ? 'theme-reveal-expanding' : 'theme-reveal-contracting');
    themeTransitionRunning = true;
    button.setAttribute('aria-busy', 'true');
    const cleanup = () => {
      themeTransitionRunning = false;
      button.removeAttribute('aria-busy');
      root.classList.remove('theme-reveal-expanding', 'theme-reveal-contracting');
      root.style.removeProperty('--theme-reveal-x'); root.style.removeProperty('--theme-reveal-y'); root.style.removeProperty('--theme-reveal-radius');
    };
    try {
      const transition = document.startViewTransition(() => setMode(nextMode));
      Promise.resolve(transition.finished).then(cleanup, () => {
        cleanup();
        if (mode !== nextMode) transitionColors(nextMode);
      });
    } catch {
      cleanup();
      transitionColors(nextMode);
    }
  }

  function host() {
    const selectors = [
      '#modalRoot .customer-panel-tabs',
      '#dashboard.app:not(.hidden) .admin-top-right',
      '.employee-portal:not(.hidden) .ops-team-header',
      '.employee-portal:not(.hidden) .employee-header-actions',
      '.employee-portal:not(.hidden) .employee-top',
      '#employeePortal:not(.hidden) .seller-top .employee-header-actions',
      '#employeePortal:not(.hidden) .seller-top',
      '#login.admin-entry:not(.hidden) .login-main',
      '#store:not(.hidden) .topbar'
    ];
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (element && element.getClientRects().length) return element;
    }
    return document.body;
  }

  function apply(smooth = false) {
    if(document.documentElement.dataset.theme!==mode){if(!smooth)document.documentElement.classList.add('theme-changing');document.documentElement.dataset.theme = mode;if(!smooth)requestAnimationFrame(()=>requestAnimationFrame(()=>document.documentElement.classList.remove('theme-changing')));}
    document.documentElement.style.colorScheme=mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = mode === 'dark' ? '#1b1e23' : '#edf2fa';
    const appleBar=document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');if(appleBar)appleBar.content=mode==='dark'?'black-translucent':'default';
    document.querySelectorAll('link[rel=icon],link[rel=apple-touch-icon]').forEach(link=>{const icon=link.rel==='apple-touch-icon'?'icon-192':link.sizes.value==='16x16'?'favicon-16':'favicon-32';const href=new URL('./icons/'+icon+'.png?v=protec-interface-106',assetRoot).href;if(link.href!==href)link.href=href;});
    const manifest = document.querySelector('link[rel=manifest]');
    if (manifest && window.PROTEC_COMPANY !== '__invalid__') {
      const slug = window.PROTEC_COMPANY || 'protec';
      const url = new URL('./manifest'+(mode==='dark'?'-dark':'')+'.webmanifest?v=protec-interface-106', assetRoot);
      if (slug !== 'protec') {
        // A URL de instalação precisa ser estável inclusive após atualização do navegador.
        const scoped = new URL(window.PROTEC_API_BASE_URL+'/api/manifest.webmanifest');
        scoped.searchParams.set('site', assetRoot.origin);
        scoped.searchParams.set('theme', mode);
        if (manifest.href !== scoped.href) manifest.href = scoped.href;
      } else if (manifest.href !== url.href) manifest.href = url.href;
    }
    const button = document.querySelector('.theme-toggle');
    if (!button) return;
    const dark = mode === 'dark';
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? 'Ativar tema claro' : 'Ativar tema escuro');
    button.title = dark ? 'Ativar tema claro' : 'Ativar tema escuro';
    if (button.dataset.themePresentation === mode) return;
    const symbol = dark
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>'
      : '<path d="M20.7 14.2A8.6 8.6 0 0 1 9.8 3.3 9 9 0 1 0 20.7 14.2Z"/>';
    button.dataset.themePresentation = mode;
    button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">${symbol}</svg>`;
  }

  function mount() {
    if (!document.body) return;
    const parent = host();
    let button = document.querySelector('.theme-toggle');
    if (button && button.parentElement !== parent) {
      if (parent === document.body) return;
      button.remove();
      button = null;
    }
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'theme-toggle';
      button.addEventListener('click', () => toggleFrom(button));
      parent.append(button);
    }
    apply();
  }

  function start() {
    apply();
    mount();
    if (document.body) new MutationObserver(() => mount()).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });
    window.addEventListener('storage', event => {
      if (event.key !== key && event.key !== null) return;
      savedMode = validMode(event.newValue);
      mode = savedMode ?? defaultMode();
      apply();
    });
    systemTheme.addEventListener?.('change', () => {
      if (savedMode) return;
      mode = defaultMode();
      apply();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
