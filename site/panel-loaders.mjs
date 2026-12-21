// Este módulo entra depois das regras operacionais. Os assistentes só são
// necessários se o administrador abrir Configurações.
const renderSettings = window.settings;
let pending, ready = false, latest = 0;

function style(name) {
  const url = new URL('./' + name + '.css?v=protec-interface-106', import.meta.url);
  const existing = Array.from(document.styleSheets).some(sheet => sheet.href === url.href);
  if (existing) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    link.onload = resolve;
    link.onerror = () => { link.remove(); reject(Error('Estilo indisponível')); };
    document.head.append(link);
  });
}

async function loadSettings() {
  // O hub reúne inclusive os cartões da área fiscal. Carregue-o por último.
  await Promise.all([
    ...['fiscal-wizard','pix-provider-wizard','settings-hub'].map(style),
    import('./fiscal-wizard.mjs?v=protec-interface-106'),
    import('./pix-provider-wizard.mjs?v=protec-interface-106')
  ]);
  await import('./settings-hub.mjs?v=protec-interface-106');
  ready = true;
}

if (typeof renderSettings === 'function') {
  window.settings = function (container) {
    if (ready) return renderSettings.apply(this, arguments);
    const request = ++latest;
    const current = () => request === latest && container.isConnected &&
      window.page === 'settings' && !document.querySelector('#dashboard.hidden');
    container.textContent = 'Carregando configurações…';
    pending ??= loadSettings().catch(error => { pending = null; throw error; });
    return pending.then(() => {
      if (current()) return window.settings(container);
    }).catch(() => {
      if (!current()) return;
      container.textContent = 'Não foi possível carregar as configurações. ';
      const retry = document.createElement('button');
      retry.className = 'btn btn-soft';
      retry.textContent = 'Tentar novamente';
      retry.onclick = () => window.settings(container);
      container.append(retry);
    });
  };
  if (window.page === 'settings' && !document.querySelector('#dashboard.hidden')) {
    window.settings(document.getElementById('content'));
  }
}
