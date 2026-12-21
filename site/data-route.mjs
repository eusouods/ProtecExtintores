// O menu é imediato. A cópia completa só é necessária ao abrir Dados e backup.
export function mountDataTools() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  let lastRequest = 0;
  async function render() {
    if (localStorage.getItem('protecextintores_role') !== 'admin') {
      return window.toast('Acesso exclusivo do administrador.');
    }
    const host = document.getElementById('content');
    const request = ++lastRequest;
    const current = () => lastRequest === request && window.page === 'data-tools'
      && localStorage.getItem('protecextintores_role') === 'admin';
    host.textContent = 'Carregando dados e backup…';
    try {
      const tools = await import('./data-tools.mjs?v=protec-interface-106');
      if (current()) await tools.renderDataTools();
    } catch {
      if (current()) host.textContent = 'Não foi possível carregar o backup. Confira sua conexão e abra a seção novamente.';
    }
  }
  const priorGo = window.go, priorRender = window.renderPage;
  window.go = function(target, ...args) {
    if (target !== 'data-tools') return priorGo.call(this, target, ...args);
    if (localStorage.getItem('protecextintores_role') !== 'admin') return window.toast('Acesso exclusivo do administrador.');
    page = 'data-tools';
    window.page = page;
    document.getElementById('crumb').textContent = 'Dados e backup';
    document.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === target));
    return render();
  };
  window.renderPage = function(target, ...args) {
    if ((target || window.page) === 'data-tools') return render();
    return priorRender.call(this, target, ...args);
  };
  function mount() {
    for (const nav of [document.querySelector('.side-nav'), document.getElementById('mobileAdminNav')]) {
      if (!nav || nav.querySelector('[data-page=data-tools]')) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.page = 'data-tools';
      button.innerHTML = '<span aria-hidden="true">▤</span><span class="navtext">Dados e backup</span>';
      button.onclick = () => window.go('data-tools');
      nav.append(button);
    }
  }
  new MutationObserver(mount).observe(document.body, {childList:true, subtree:true});
  mount();
}
