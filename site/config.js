// URL base do Worker de API, sem barra no final.
// Exemplo: https://nome-do-worker.sua-conta.workers.dev
window.PROTEC_API_BASE_URL = 'https://protecextintores-api.eusouods.workers.dev';

// A empresa pertence ao endereço desta aba, nunca à última empresa aberta no navegador.
(() => {
  const PRINCIPAL = 'protec';
  const valid = value => /^[a-z0-9][a-z0-9-]{0,40}$/.test(value);
  const params = new URLSearchParams(location.search);
  const requested = params.getAll('empresa');
  const asked = (requested[0] || '').trim().toLowerCase();
  const root = requested.length === 0;
  const slug = root ? PRINCIPAL : requested.length === 1 && valid(asked) ? asked : '__invalid__';
  window.PROTEC_COMPANY = slug;
  const scope = root ? '__principal__' : slug;
  window.PROTEC_STORAGE_SCOPE = scope;
  window.protecStorageKey = key => 'protec-company:' + scope + ':' + key;
  if (root) { try { const canonical = localStorage.getItem(window.protecStorageKey('canonical-slug')); if (valid(canonical || '')) window.PROTEC_COMPANY = canonical; } catch {} }
  if (slug === '__invalid__') window.PROTEC_API_BASE_URL = '';
  else if (!root) window.PROTEC_API_BASE_URL = window.PROTEC_API_BASE_URL.replace(/\/$/, '') + '/t/' + slug;
})();
// Client ID OAuth público do Google. Preencha após criar o cliente OAuth Web.
window.PROTEC_GOOGLE_CLIENT_ID = '';

// O painel nunca deve usar o modo local legado: ele precisa de uma API HTTPS.
// Este listener em captura é registrado antes do script principal e bloqueia o
// formulário caso alguém abra uma cópia local ou remova a configuração da API.
(() => {
  const configured = /^https:\/\//i.test(String(window.PROTEC_API_BASE_URL || ''));
  document.getElementById('loginForm')?.addEventListener('submit', event => {
    if (configured) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const error = document.getElementById('loginError');
    if (error) {
      error.textContent = 'O painel exige uma API HTTPS configurada. Confira PROTEC_API_BASE_URL em config.js.';
      error.classList.remove('hidden');
    }
  }, true);
})();

// ─────────────────────────────────────────────────────────────
// DADOS DA EMPRESA — preencha o que tiver. O que ficar vazio ('' ou [])
// simplesmente não aparece no site (nada de texto "preencher aqui" na vitrine).
// ─────────────────────────────────────────────────────────────
// Nenhuma empresa tem identidade embutida no site: nome, logo, CNPJ e contatos são configurados
// pelo próprio dono dentro do painel. Estes campos ficam vazios de propósito.
window.PROTEC_EMPRESA = {
  whatsapp: '', telefone: '', email: '', endereco: '', horario: '', cnpj: '', instagram: '',
  destaques: [], certificacoes: [], avaliacoes: [], precosAPartirDe: {}
};

// Recursos por empresa. O sistema é só para administrador, funcionário e vendedor: sem loja,
// sem área de cliente e sem pedidos públicos (a API também recusa essas rotas).
window.PROTEC_FEATURES = { customerArea: false };
