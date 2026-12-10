// URL base do Worker de API do ProtecExtintores, sem barra no final.
// Exemplo: https://nome-do-worker.sua-conta.workers.dev
window.PROTEC_API_BASE_URL = 'https://protecextintores-api.eusouods.workers.dev';

// Multiempresa: a empresa vem do endereço do site (?empresa=nome-da-empresa) e fica guardada neste
// navegador. Sem isso, o site abre a empresa principal, exatamente como sempre foi.
(() => {
  const PRINCIPAL = 'protec';
  const valid = value => /^[a-z0-9][a-z0-9-]{0,40}$/.test(value);
  let slug = PRINCIPAL;
  try {
    const asked = String(new URLSearchParams(location.search).get('empresa') || '').trim().toLowerCase();
    const saved = String(localStorage.getItem('protecextintores_company') || PRINCIPAL);
    slug = valid(asked) ? asked : (valid(saved) ? saved : PRINCIPAL);
    if (slug !== (valid(saved) ? saved : PRINCIPAL)) {
      // Trocou de empresa neste navegador: apaga o acesso anterior para não levar login de uma empresa para outra.
      for (const key of ['protecextintores_session', 'protecextintores_role', 'protecextintores_username', 'protecextintores_customer_session']) {
        localStorage.removeItem(key); sessionStorage.removeItem(key);
      }
    }
    if (slug === PRINCIPAL) localStorage.removeItem('protecextintores_company'); else localStorage.setItem('protecextintores_company', slug);
  } catch { /* navegação privada: usa a empresa principal */ }
  window.PROTEC_COMPANY = slug;
  if (slug !== PRINCIPAL) window.PROTEC_API_BASE_URL = window.PROTEC_API_BASE_URL.replace(/\/$/, '') + '/t/' + slug;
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
window.PROTEC_EMPRESA = {
  // WhatsApp só com números, com país e DDD. Ex.: '5586999999999'.
  // Ao preencher, aparecem o botão fixo no canto, o link no rodapé e o envio do código do pedido.
  whatsapp: '',
  telefone: '',            // Ex.: '(86) 99999-9999'
  email: '',
  endereco: '',            // Ex.: 'Rua Exemplo, 123 — Bairro, Teresina/PI'
  horario: '',             // Ex.: 'Seg. a sex., 8h às 18h'  (aparece também no cartão da página inicial)
  cnpj: '41.243.192/0001-44',
  instagram: '',           // Só o usuário, sem @. Ex.: 'protecextintores'

  // Três fatos curtos logo abaixo do título da página inicial. Só deixe o que for verdade.
  destaques: [
    ['Orçamento sem compromisso', 'enviar o pedido não agenda nem cobra'],
    ['Manutenção de extintores', 'solicite uma avaliação da equipe'],
    ['Acompanhe cada etapa', 'pelo código do seu pedido']
  ],

  // Provas de confiança. Só aparecem quando preenchidas. Use apenas dados reais.
  certificacoes: [],       // Ex.: ['Selo INMETRO', 'Corpo de Bombeiros — alvará 123/2026']
  avaliacoes: [],          // Ex.: [{nome:'Maria S.', empresa:'Padaria X', texto:'Atendimento rápido…'}]

  // "A partir de" por serviço, aparece no cartão do serviço. Ex.: {maintenance:'R$ 45', installation:'R$ 30'}
  // Códigos: maintenance, installation, wall-support, floor-stand, demarcation, safety-signage,
  // hydrant-hose-test, extinguisher-hose, diffuser, hydrant-cabinet, hydrant-accessories,
  // emergency-light, pressure-gauge, valve, extinguisher-wheels, other-work
  precosAPartirDe: {}
};
// Outras empresas não herdam contatos, CNPJ nem avaliações da empresa principal.
if (window.PROTEC_COMPANY !== 'protec') {
  Object.assign(window.PROTEC_EMPRESA, { whatsapp: '', telefone: '', email: '', endereco: '', horario: '', cnpj: '', instagram: '', certificacoes: [], avaliacoes: [], precosAPartirDe: {} });
}
