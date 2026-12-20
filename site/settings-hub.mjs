// Organize os formulários já existentes sem recriá-los: seus handlers e rascunhos permanecem intactos.
const groups = [
  { id: 'empresa', title: 'Empresa e presença', description: 'Identidade, contatos e disponibilidade.', icon: '◈', match: /empresa e identidade|contato da página inicial|disponibilidade do site/i },
  { id: 'acesso', title: 'Acesso e segurança', description: 'Credenciais e proteção do painel.', icon: '◉', match: /privacidade e acesso/i },
  { id: 'fiscal', title: 'Preparação fiscal', description: 'Dados para a futura emissão de notas.', icon: '▤', match: /preparação fiscal/i },
  { id: 'pagamentos', title: 'Pagamentos', description: 'Chave Pix e integração de pagamentos.', icon: '◇', match: /pagamento via pix|verificação automática de pix/i },
  { id: 'operacao', title: 'Operação e catálogo', description: 'Tipos de extintor, preços e etapas.', icon: '⚙', match: /tipos de extintor|etapas do serviço|avanço das etapas|preços sugeridos da equipe|extintores novos e seminovos|serviços complementares do registro/i },
  { id: 'dados', title: 'Dados e segurança', description: 'Cópia de segurança e trabalho sem internet.', icon: '▧', match: /backup dos dados|trabalho sem internet/i },
  { id: 'outros', title: 'Outras configurações', description: 'Mais opções da empresa.', icon: '⋯', match: /./ },
];
let selected = null;

export function organizeSettings(container) {
  if (!container || container.querySelector('[data-settings-hub]')) return;
  const cards = Array.from(container.querySelectorAll('.config-card'));
  if (!cards.length) return;
  const hub = document.createElement('div');
  hub.dataset.settingsHub = '';
  hub.className = 'settings-hub';
  const heading = container.querySelector('.page-title');
  const grid = document.createElement('div');
  grid.className = 'settings-hub-grid';
  grid.setAttribute('aria-label', 'Áreas de configurações');
  const detail = document.createElement('div');
  detail.className = 'settings-hub-detail';
  const buckets = new Map(groups.map(group => [group.id, []]));
  for (const card of cards) {
    const title = card.querySelector('h2,h3,h4')?.textContent?.trim() || '';
    const group = groups.find(item => item.match.test(title)) || groups.at(-1);
    buckets.get(group.id).push(card);
  }
  for (const group of groups) {
    const elements = buckets.get(group.id);
    if (!elements.length) continue;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'settings-hub-button';
    button.dataset.settingsOpen = group.id;
    button.setAttribute('aria-controls', `settings-section-${group.id}`);
    button.innerHTML = `<span class="settings-hub-icon" aria-hidden="true">${group.icon}</span><span><strong>${group.title}</strong><small>${group.description}</small></span><span class="settings-hub-arrow" aria-hidden="true">→</span>`;
    button.addEventListener('click', () => show(group.id));
    grid.append(button);
    const section = document.createElement('section');
    section.className = 'settings-hub-section'; section.id = `settings-section-${group.id}`; section.dataset.settingsSection = group.id; section.hidden = true;
    const back = document.createElement('button'); back.type = 'button'; back.className = 'settings-hub-back'; back.textContent = '← Todas as configurações';
    back.addEventListener('click', () => show(null));
    const sectionHeading = document.createElement('h2'); sectionHeading.textContent = group.title; sectionHeading.tabIndex = -1;
    const body = document.createElement('div'); body.className = 'settings-hub-cards'; body.append(...elements);
    section.append(back, sectionHeading, body); detail.append(section);
  }
  container.querySelectorAll('.config-grid').forEach(element => { if (!element.children.length) element.remove(); });
  hub.append(grid, detail); container.append(hub);
  const description = heading?.querySelector('p');
  if (description) description.textContent = 'Escolha uma área para gerenciar as configurações da empresa.';
  function show(id, focus = true) {
    const previousSelection = selected;
    selected = id;
    const section = id && detail.querySelector(`[data-settings-section="${id}"]`);
    if (id && !section) { selected = null; id = null; }
    grid.hidden = Boolean(id);
    detail.querySelectorAll('[data-settings-section]').forEach(item => { item.hidden = item !== section; });
    if (focus) (section?.querySelector('h2') || grid.querySelector(`[data-settings-open="${previousSelection}"]`) || grid.querySelector('button'))?.focus({preventScroll:true});
  }
  show(selected, false);
}

if (typeof window !== 'undefined' && typeof window.settings === 'function') {
  const previous = window.settings;
  window.settings = function (container) { const result = previous.apply(this, arguments); organizeSettings(container); return result; };
}
