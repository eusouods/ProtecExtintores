// Organize os formulários já existentes sem recriá-los: seus handlers e rascunhos permanecem intactos.
const groups = [
  { id: 'empresa', title: 'Empresa e presença', description: 'Marca, contatos e disponibilidade.', icon: 'M3 21h18M5 21V5l10-2v18m0-13h4v13M9 8h2m-2 4h2m-2 4h2', match: /empresa e identidade|contato da página inicial|disponibilidade do site/i },
  { id: 'acesso', title: 'Acesso e segurança', description: 'Usuário e senha do administrador.', icon: 'M12 2 4 5v6c0 5 3 9 8 11 5-2 8-6 8-11V5L12 2Zm-3.5 10 2.5 2.5L16 9', match: /privacidade e acesso/i },
  { id: 'fiscal', title: 'Preparação fiscal', description: 'Cadastro da empresa para notas fiscais.', icon: 'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21V3Zm4 5h6m-6 4h6m-6 4h3', match: /preparação fiscal/i },
  { id: 'pagamentos', title: 'Pagamentos', description: 'Chave Pix e confirmação automática.', icon: 'M19 8V5a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v11H6a3 3 0 0 1-3-3V6m17 6h-4a2.5 2.5 0 0 0 0 5h4', match: /pagamento via pix|verificação automática de pix/i },
  { id: 'operacao', title: 'Operação e catálogo', description: 'Extintores, preços e etapas do serviço.', icon: 'M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5V14', match: /tipos de extintor|etapas do serviço|avanço das etapas|preços sugeridos da equipe|extintores novos e seminovos|serviços complementares do registro/i },
  { id: 'dados', title: 'Dados e backup', description: 'Cópia de segurança dos registros.', icon: 'M4 6a8 3.5 0 1 0 16 0 8 3.5 0 1 0-16 0v12a8 3.5 0 0 0 16 0V6m-16 6a8 3.5 0 0 0 16 0', match: /backup dos dados|trabalho sem internet/i },
  { id: 'outros', title: 'Outras configurações', description: 'Mais opções da empresa.', icon: 'M4 7h9m4 0h3M4 17h3m4 0h9M13 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0', match: /./ },
];
const icon = path => `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
let selected = null;

// Em áreas longas, o atalho usa os próprios títulos dos cartões, inclusive
// aqueles acrescentados pela área de operações depois da montagem.
function addJump(section, body) {
  const label = document.createElement('label');
  label.className = 'settings-hub-jump';
  const select = document.createElement('select');
  const reset = () => {
    const headings = [...body.querySelectorAll(':scope > .config-card')].map(card => card.querySelector('h3')).filter(Boolean);
    select.replaceChildren(new Option('Ir para um formulário', ''));
    headings.forEach((heading, index) => select.add(new Option(heading.textContent.trim(), String(index))));
    select.onchange = () => {
      if (!select.value) return;
      const heading = headings[Number(select.value)];
      select.value = '';
      heading.tabIndex = -1;
      heading.focus({preventScroll:true});
      heading.scrollIntoView?.({block:'start'});
    };
  };
  reset();
  select.addEventListener('focus', reset);
  label.append(select);
  select.setAttribute('aria-label', 'Ir para um formulário');
  section.append(label);
}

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
  grid.setAttribute('role', 'group');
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
    const description = group.id === 'dados' && elements.some(card => card.hasAttribute('data-offline-policy'))
      ? 'Cópia de segurança e trabalho sem internet.' : group.description;
    button.innerHTML = `<span class="settings-hub-icon">${icon(group.icon)}</span><span class="settings-hub-copy"><strong>${group.title}</strong><small>${description}</small></span><span class="settings-hub-arrow">${icon('m9 5 7 7-7 7')}</span>`;
    button.addEventListener('click', () => show(group.id));
    grid.append(button);
    const section = document.createElement('section');
    section.className = 'settings-hub-section'; section.id = `settings-section-${group.id}`; section.dataset.settingsSection = group.id; section.hidden = true;
    const back = document.createElement('button'); back.type = 'button'; back.className = 'settings-hub-back';
    back.innerHTML = `${icon('M20 12H4m7-7-7 7 7 7')} Todas as configurações`;
    back.addEventListener('click', () => show(null));
    const sectionHeading = document.createElement('h1'); sectionHeading.textContent = group.title; sectionHeading.tabIndex = -1;
    sectionHeading.id = `${section.id}-title`;
    section.setAttribute('aria-labelledby', sectionHeading.id);
    const body = document.createElement('div'); body.className = 'settings-hub-cards'; body.append(...elements);
    section.append(back, sectionHeading);
    if (elements.length >= 3) addJump(section, body);
    section.append(body); detail.append(section);
  }
  container.querySelectorAll('.config-grid').forEach(element => { if (!element.children.length) element.remove(); });
  hub.append(grid, detail); container.append(hub);
  const description = heading?.querySelector('p');
  if (description) description.textContent = 'Escolha o que deseja configurar.';
  function show(id, focus = true) {
    const previousSelection = selected;
    selected = id;
    const section = id && detail.querySelector(`[data-settings-section="${id}"]`);
    if (id && !section) { selected = null; id = null; }
    grid.hidden = Boolean(id);
    if (heading) heading.hidden = Boolean(id);
    detail.querySelectorAll('[data-settings-section]').forEach(item => { item.hidden = item !== section; });
    if (!focus) return;
    const target = section?.querySelector('h1') || grid.querySelector(`[data-settings-open="${previousSelection}"]`) || grid.querySelector('button');
    target?.focus({preventScroll:true});
    (section || target)?.scrollIntoView?.({block:section ? 'start' : 'nearest'});
    window.protecMotion?.transition(section || grid, {axis:'X', direction:section ? 1 : -1, duration:300});
  }
  show(selected, false);
}

if (typeof window !== 'undefined' && typeof window.settings === 'function') {
  const previous = window.settings;
  window.settings = function (container) { const result = previous.apply(this, arguments); organizeSettings(container); return result; };
}
