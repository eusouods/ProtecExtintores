/* Modo só equipe: sem loja, sem área de cliente e sem pedidos públicos.
   Quem abre o endereço da empresa cai direto na entrada de administrador, funcionário e vendedor. */
(() => {
  'use strict';
  if (!window.PROTEC_FEATURES || window.PROTEC_FEATURES.customerArea !== false) return;
  const root = document.documentElement;
  root.classList.add('team-only');
  const hiddenPages = ['products', 'orders', 'warranties', 'reviews']; // existem só por causa do cliente final
  const style = document.createElement('style');
  style.textContent = [
    'html.team-only #store{display:none!important}',
    'html.team-only #login .btn-soft[onclick*="showStore"]{display:none!important}',
    '.brand-mark:empty{display:none!important}',
    ...hiddenPages.map(page => 'html.team-only [data-page="' + page + '"]{display:none!important}')
  ].join('');
  document.head.append(style);

  // Nome e logo que o dono configurou aparecem já na tela de entrada (é só isso que a API entrega sem login).
  let identityRequest;
  window.loadPublicIdentity = () => {
    if (identityRequest) return identityRequest;
    identityRequest = Promise.resolve().then(async () => {
      const session = localStorage.getItem('protecextintores_session');
      const response = await apiCall('/api/public');
      if (!response.ok) throw Error('Identidade indisponível');
      const data = await response.json();
      if (session !== localStorage.getItem('protecextintores_session')) {
        identityRequest = null;
        return;
      }
      db.settings = { ...db.settings, company: String(data.settings?.company || ''), logo: String(data.settings?.logo || '') };
      syncBrand();
      window.protecBrand?.setSettings?.(db.settings);
    }).catch(() => { identityRequest = null; });
    return identityRequest;
  };

  const enter = () => { if (typeof window.showLogin === 'function') window.showLogin(); };
  window.showStore = enter;

  // Páginas do cliente final nunca abrem, nem por link direto ou por estado antigo guardado no aparelho.
  const originalGo = window.go;
  if (typeof originalGo === 'function') window.go = function (name, ...rest) { return originalGo.call(this, hiddenPages.includes(name) ? 'overview' : name, ...rest); };

  const labelsToHide = ['COMERCIAL', 'PÓS-VENDA'];
  const tidy = () => {
    for (const label of document.querySelectorAll('.side-label')) if (labelsToHide.includes(label.textContent.trim().toUpperCase())) label.hidden = true;
  };
  // Se qualquer rotina antiga tentar mostrar a loja, volta para a entrada da equipe.
  const guard = () => {
    const store = document.getElementById('store');
    if (!store || store.classList.contains('hidden')) return;
    const others = ['login', 'dashboard', 'employeePortal'].map(id => document.getElementById(id)).filter(Boolean);
    store.classList.add('hidden');
    if (!others.some(el => !el.classList.contains('hidden'))) enter();
  };
  const start = () => {
    tidy(); guard();
    const store = document.getElementById('store');
    if (store) new MutationObserver(guard).observe(store, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(tidy).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
