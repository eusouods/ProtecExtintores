import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const root = resolve(import.meta.dirname, '../site');
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + sep)) { response.writeHead(404).end(); return; }
  try {
    const content = await readFile(file);
    response.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' }).end(content);
  } catch { response.writeHead(404).end(); }
});
const profilePrefix = join(resolve(tmpdir()), 'protec-nav-');
const profile = await mkdtemp(profilePrefix);
let browser, socket;

async function until(check, description) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  assert.fail(description);
}

function contrastRatio(foreground, background) {
  const luminance = color => {
    const values = color.match(/[\d.]+/g)?.slice(0,3).map(Number);
    assert.equal(values?.length, 3, `Cor inválida: ${color}`);
    const [r,g,b] = values.map(value => {
      const channel = value / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return .2126*r + .7152*g + .0722*b;
  };
  const a=luminance(foreground),b=luminance(background);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  const chrome = process.env.PROTEC_TEST_CHROME || (process.platform === 'win32'
    ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'google-chrome');
  browser = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let browserError = '';
  browser.stderr.on('data', chunk => { browserError = (browserError + chunk.toString()).slice(-4000); });
  await once(browser, 'spawn');
  let port = '';
  for (let attempt = 0; attempt < 300 && !port; attempt++) {
    port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split(/\r?\n/)[0];
    if (!port && browser.exitCode !== null) throw new Error('Chrome encerrou antes de iniciar: ' + browserError);
    if (!port) await delay(100);
  }
  assert.ok(port, 'Chrome não abriu sua porta local em 30 segundos. ' + browserError);
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(result => result.json());
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open', { signal: AbortSignal.timeout(10000) });
  let id = 0;
  const calls = new Map();
  socket.addEventListener('message', event => { const message = JSON.parse(event.data); calls.get(message.id)?.(message); calls.delete(message.id); });
  async function send(method, params = {}) {
    const next = ++id;
    const response = await new Promise(done => { calls.set(next, done); socket.send(JSON.stringify({ id: next, method, params })); });
    assert.ok(!response.error, JSON.stringify(response.error));
    return response.result;
  }
  async function evaluate(fn, ...args) {
    const response = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
  }
  const show = selector => evaluate(sel => Boolean(document.querySelector(sel)?.getClientRects().length), selector);
  async function click(selector) {
    await until(() => show(selector), `Controle invisível: ${selector}`);
    await evaluate(sel => document.querySelector(sel).click(), selector);
  }
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', {urls:['https://*']});
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    const networkFetch = window.fetch;
    window.testPublicRequests = [];
    window.fetch = (input, options) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href), path = url.pathname;
      if (path.startsWith('/api/public')) window.testPublicRequests.push(path);
      if (path === '/api/public/track') return Promise.resolve(Response.json({ order: { code: url.searchParams.get('code'), kind: 'Manutenção', status: 'Recebido' } }));
      if (path.startsWith('/api/')) return Promise.resolve(Response.json({ counts: {}, services: [], balanceCents: 0 }));
      return networkFetch(input, options);
    };` });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await send('Page.navigate', { url });
  await until(() => evaluate(() => document.readyState === 'complete' && Boolean(window.protecOfflineLoaded && window.openServiceDetails && window.protecClientView)), 'Módulos do site não iniciaram');
  assert.equal(await evaluate(() => typeof window.protecMotionFX?.enter), 'function', 'Componente local de movimento não abriu');
  const skipTarget = () => evaluate(() => {
    const link = document.querySelector('.skip-link');
    link.focus();
    link.click();
    return document.activeElement.id;
  });
  if (await evaluate(() => window.PROTEC_FEATURES?.customerArea === false)) {
    assert.equal(await skipTarget(), 'loginForm', 'Atalho da entrada aponta para um formulário visível');
    assert.deepEqual(await evaluate(() => window.testPublicRequests), ['/api/public'], 'A entrada deve pedir uma só identidade, sem avaliações');
    assert.equal(await evaluate(() => performance.getEntriesByType('resource').some(entry =>
      /\/(fiscal-wizard|pix-provider-wizard|settings-hub)\.(css|mjs)/.test(entry.name))), false,
    'Os assistentes são carregados ao abrir Configurações');
  }

  const offlineCheck = await evaluate(async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    try {
      const response = await window.apiCall('/api/profile', 'POST', {});
      return { status: response.status, message: (await response.json()).error, adminReady: window.adminOffline.ready };
    } finally { delete navigator.onLine; }
  });
  assert.equal(offlineCheck.status, 503);
  assert.match(offlineCheck.message, /internet/i);
  assert.equal(offlineCheck.adminReady, false);

  const roles = await evaluate(async () => {
    const original = { modal: window.openModal, save: window.save, render: window.renderPage, toast: window.toast, employees: db.employees, sellers: db.sellers };
    try {
      let markup, submit;
      window.openModal = (_title, body, callback) => { markup = body; submit = callback; };
      window.save = async () => true; window.renderPage = () => {}; window.toast = () => {};
      db.employees = []; db.sellers = [];
      window.openEmployee();
      const data = new FormData(); data.set('name', 'Teste Vendedor'); data.set('role', 'Vendedor');
      await submit(data);
      return { markup, sellers: db.sellers.length, employees: db.employees.length };
    } finally {
      window.openModal = original.modal; window.save = original.save; window.renderPage = original.render; window.toast = original.toast;
      db.employees = original.employees; db.sellers = original.sellers;
    }
  });
  assert.match(roles.markup, /<select name="role"/);
  assert.match(roles.markup, /Técnico de manutenção/);
  assert.match(roles.markup, /Vendedor/);
  assert.equal(roles.sellers, 1); assert.equal(roles.employees, 0);

  if (await evaluate(() => window.PROTEC_FEATURES?.customerArea !== false)) {
  await evaluate(() => {
    const prior = window.apiCall;
    window.apiCall = (path, ...args) => {
      const url = new URL(path, location.href);
      if (url.pathname === '/api/public/track') return Promise.resolve(Response.json({ order: { code: url.searchParams.get('code'), kind: 'Manutenção', status: 'Recebido' } }));
      return prior(path, ...args);
    };
  });
  await evaluate(() => window.openPublicTracking('FS-DEMO'));
  const visibleTracking = () => evaluate(() => {
    const tracking = document.getElementById('publicTracking'), code = document.getElementById('trackCode').value;
    return { code, shown: tracking.getClientRects().length, content: tracking.textContent, active: document.getElementById('acompanhar').className };
  });
  try { await until(async () => { const state = await visibleTracking(); return state.code.startsWith('FS-') && state.shown && state.content.includes(state.code); }, 'O botão não abriu o rastreio'); }
  catch (error) { console.error(await visibleTracking()); throw error; }
  }

  await evaluate(() => {
    localStorage.setItem('protecextintores_role', 'admin');
    db.clients = [{ id:'c1', name:'Condomínio Aurora', phone:'11911111111' }, { id:'c2', name:'Condomínio Aurora', phone:'11922222222' }];
    const unit = { type:'Pó ABC', kg:'6', serial:'ABC-01', status:'Concluído', history:[] };
    db.services = [
      { id:'s1', clientId:'c1', clientName:'Condomínio Aurora', code:'OS-001', date:'2026-11-22', closed:true, price:100, items:[unit, { ...unit, kg:'6 kg', serial:'ABC-02' }], soldExtinguishers:[{type:'Pó ABC',kg:'6',condition:'new',quantity:1},{type:'Pó ABC',kg:'6',condition:'new',quantity:2}], finance:{revenueCents:10000, payment:{status:'pending'}}, history:[] },
      { id:'s2', clientId:'c1', clientName:'Condomínio Aurora', code:'OS-002', date:'2026-10-12', employeeCompletedAt:'2026-10-12', items:[unit], history:[] },
      { id:'s3', clientId:'c2', clientName:'Condomínio Aurora', code:'OS-003', date:'2026-11-15', status:'Cancelado', cancelledAt:'2026-11-16', items:[], history:[] }
    ];
    const now = new Date();
    db.services[1].date = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
    db.services[1].nextMaintenanceMonth = db.services[1].date.slice(0,7);
  });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 860, deviceScaleFactor: 1, mobile: false });
  const motion = await evaluate(async () => {
    showDashboard();
    const payment = document.querySelector('.protec-summary-card[data-tone=payment]');
    const amount = payment.querySelector('strong');
    const start = Number(amount.dataset.currentValue);
    // Sample inside the page so a busy test runner cannot miss a short transition.
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const delays = [...document.querySelectorAll('.protec-summary-card')].map(card =>
      card.getAnimations().find(animation => animation.effect.getTiming().duration === 400)?.effect.getTiming().delay);
    await new Promise(done => setTimeout(done, 115));
    return { start, delays, intermediate:Number(amount.dataset.currentValue), label: payment.getAttribute('aria-label') };
  });
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.material-overview-card strong')].map(element => element.textContent)), ['0', '1', '2', '2'], 'Os cartões devem refletir equipamentos, serviços, clientes e alertas reais');
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.material-recent-row')].map(row => row.dataset.opsOrder).sort()), ['s1', 's2'], 'Serviços recentes devem excluir ordens canceladas');
  assert.equal(await evaluate(() => document.querySelector('.material-due-row')?.dataset.opsOrder), 's2', 'O vencimento deve levar à ordem correspondente');
  assert.match(await evaluate(() => document.querySelector('.material-alerts-panel').textContent), /1 Manutenção/);
  assert.equal(motion.start, 0);
  assert.match(motion.label, /R\$\s100,00/);
  assert.ok(motion.delays[0] < motion.delays[2] && motion.delays[0] <= motion.delays[1] && motion.delays[1] <= motion.delays[2], JSON.stringify(motion));
  assert.ok(motion.intermediate>0 && motion.intermediate<10000,'Nenhum valor intermediário apareceu na contagem');
  await until(() => evaluate(() => document.querySelector('.protec-summary-card[data-tone=payment] strong').dataset.currentValue === '10000'), 'Contador não chegou ao valor correto');
  await until(() => show('#adminNav .panel-nav-marker'), 'Marcador do menu lateral não apareceu');
  const navColors = await evaluate(() => {
    const button=document.querySelector('#adminNav [aria-current=page]');
    const marker=document.querySelector('#adminNav .panel-nav-marker');
    const bounds=marker.getBoundingClientRect(), target=button.getBoundingClientRect();
    return [getComputedStyle(button).color,getComputedStyle(marker).backgroundColor,Math.abs(bounds.top-target.top)];
  });
  assert.ok(navColors[2]<2 && contrastRatio(...navColors)>=4.5,'Destaque lateral fora do lugar ou sem contraste: '+navColors);
  assert.equal(await evaluate(() => {
    window.overview(document.getElementById('content'));
    return document.querySelector('.protec-summary-card[data-tone=payment] strong').dataset.currentValue;
  }), undefined, 'Uma atualização da tela reiniciou a contagem');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await click('.protec-search-toggle');
  await evaluate(() => { const input = document.querySelector('#adminSearch input'); input.value = 'condominio aurora'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.equal(await evaluate(() => document.querySelectorAll('#adminSearch [data-open-client-record]').length), 2, 'homônimos precisam de cadastros separados');
  assert.equal(await evaluate(() => document.querySelectorAll('#adminSearch [data-client-order]').length), 0, 'a busca deve escolher o cliente primeiro');
  await click('#adminSearch [data-open-client-record="id:c1"]');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  await until(() => evaluate(() => {
    const dialog = document.querySelector('.client-record-dialog').getBoundingClientRect();
    return dialog.left >= 0 && dialog.right <= innerWidth + 1 && dialog.bottom <= innerHeight + 1;
  }), 'Histórico do cliente não coube em 320 px');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.record-subsection [data-client-order]')].map(button => button.dataset.clientOrder).sort()), ['s1', 's2']);
  await click('.record-equipment > summary');
  assert.match(await evaluate(() => document.querySelector('.record-series > summary').textContent), /ABC-01.*2 registros/);
  await click('.record-subsection [data-client-order=s1]');
  assert.equal(await evaluate(() => document.querySelectorAll('.order-group:first-child li').length), 1);
  await click('[data-ops-receipt]');
  assert.match(await evaluate(() => document.querySelector('.receipt-table tbody').textContent), /Extintores em manutenção.*Pó ABC · 6 kg2.*Fornecimento de extintores.*Novo lacrado · sem argola3/s);
  await evaluate(() => closeModal());

  await click('#adminTabbar [data-go=services]');
  await until(() => evaluate(() => window.page==='services' && document.querySelector('#adminTabbar [data-go=services]').getAttribute('aria-current')==='page'), 'Navegação móvel não destacou os serviços');
  assert.ok(await evaluate(() => {
    const bar = document.querySelector('#adminTabbar').getBoundingClientRect();
    return bar.left >= 0 && bar.right <= innerWidth && Math.abs(bar.left + bar.right - innerWidth) <= 2;
  }), 'Menu inferior deve estar centralizado');
  await evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'k',bubbles:true})));
  await until(()=>show('#adminSearch input'), 'Ctrl+K não abriu a busca');
  assert.equal(await evaluate(()=>window.page), 'services','Busca não deve tirar o usuário da tela atual');
  await evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(await show('#adminSearch input'), false, 'Escape não fechou a busca');
  await click('#pageTabs [data-go=service-clients]');
  await until(() => evaluate(() => location.pathname.endsWith('/servicos-por-cliente')), 'A rota Serviços por cliente não foi atualizada');
  await evaluate(() => { window.testBackCalls = 0; const prior = window.go; window.go = (...args) => { window.testBackCalls++; return prior(...args); }; history.back(); });
  await until(() => evaluate(() => window.page === 'services' && window.testBackCalls === 1), 'Voltar repetiu ou perdeu a navegação');

  await evaluate(() => go('alerts'));
  await click('[data-alert-key=s2]');
  assert.equal(await evaluate(() => document.querySelector('.ops-order-detail').dataset.opsDetail), 's2');
  await evaluate(() => { closeModal(); go('reports'); });
  const report = await evaluate(async () => {
    const original = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
    let file;
    URL.createObjectURL = blob => { file = blob; return original.call(URL, blob); };
    HTMLAnchorElement.prototype.click = () => {};
    try { document.querySelector('[data-report-export]').click(); }
    finally { URL.createObjectURL = original; HTMLAnchorElement.prototype.click = click; }
    return [(await file.text()).trim().split('\n').length - 1, document.querySelectorAll('[data-report-results] [data-alert-kind=order]').length];
  });
  assert.deepEqual(report, [2, 2]);
  await evaluate(() => { const status = document.querySelector('[name=status]'); status.value='Cancelado'; status.dispatchEvent(new Event('change', { bubbles:true })); });
  assert.equal(await evaluate(() => document.querySelector('[data-report-results] [data-alert-kind=order]').dataset.alertKey), 's3');

  await evaluate(() => go('finance'));
  await until(() => show('.record-finance-layout'), 'Recebimentos não carregou');
  await click('[data-mobile-receipt="s1"]');
  assert.equal(await evaluate(() => document.querySelector('.ops-order-detail').dataset.opsDetail), 's1');
  await evaluate(() => closeModal());
  await click('#adminTabbar [data-go=overview]');
  await evaluate(() => { localStorage.setItem('protecextintores_session', 'test-admin'); db.__registrationProtocol = 8; });
  await click('#opsNewService');
  await until(() => show('.maintenance-registration-form [aria-current=step]'), 'Registrar serviço não abriu');
  const registrationLayout = () => evaluate(() => {
    const modal=document.querySelector('.maintenance-registration-form'),nav=modal.querySelector('.registration-step-nav');
    const rect=modal.getBoundingClientRect(), buttons=[...nav.querySelectorAll('button')].map(button=>button.getBoundingClientRect());
    return { x:rect.x,y:rect.y,width:rect.width,height:rect.height,viewportWidth:innerWidth,viewportHeight:innerHeight,
      columns:getComputedStyle(nav).gridTemplateColumns.split(' ').length, buttons:buttons.length,
      inside:buttons.every(button=>button.left>=rect.left-1&&button.right<=rect.right+1),
      surface:getComputedStyle(modal).backgroundColor,body:getComputedStyle(modal.querySelector('.modal-body')).backgroundColor,
      steps:[...modal.querySelectorAll('section.registration-step')].map(step=>getComputedStyle(step).backgroundColor) };
  });
  await until(()=>evaluate(()=>Boolean(document.querySelector('link[href*="registration-material.css"]')?.sheet)), 'Estilos do cadastro não carregaram');
  await until(()=>evaluate(()=>document.querySelector('.maintenance-registration-form').getAnimations().every(animation=>animation.playState!=='running')), 'Animação do cadastro não terminou');
  await until(async()=> (await registrationLayout()).columns===4, 'Estilos das etapas não carregaram');
  let layout=await registrationLayout();
  assert.equal(layout.buttons,4);assert.equal(layout.inside,true);
  assert.ok(Math.abs(layout.x+layout.width/2-layout.viewportWidth/2)<2, 'Cadastro deve ficar centralizado no celular');
  assert.ok(Math.abs(layout.y+layout.height/2-layout.viewportHeight/2)<2, 'Cadastro deve ficar centralizado verticalmente no celular: '+JSON.stringify(layout));
  assert.ok(layout.surface===layout.body||layout.body==='rgba(0, 0, 0, 0)', 'Superfícies do cadastro devem ser consistentes: '+JSON.stringify(layout));
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await until(()=>evaluate(()=>document.querySelector('.maintenance-registration-form').getAnimations().every(animation=>animation.playState!=='running')), 'Animação do cadastro no desktop não terminou');
  layout=await registrationLayout();
  assert.ok(layout.width<=761&&Math.abs(layout.x+layout.width/2-layout.viewportWidth/2)<2, 'Cadastro deve ficar centralizado e com largura limitada no desktop');
  assert.ok(Math.abs(layout.y+layout.height/2-layout.viewportHeight/2)<2, 'Cadastro deve ficar centralizado verticalmente no desktop: '+JSON.stringify(layout));
  const originalTheme=await evaluate(()=>document.documentElement.dataset.theme || '');
  // Siga o fluxo real e crie uma linha como a exibida na tela do usuário.
  await evaluate(()=>{
    const form=document.querySelector('.maintenance-registration-form');
    form.elements.clientChoice.value='__self__';
    form.elements.clientChoice.dispatchEvent(new Event('change',{bubbles:true}));
    form.querySelector('.registration-step-nav button:nth-child(2)').click();
    if(!form.querySelector('[data-equipment-row]')) form.querySelector('[data-add-row]').click();
    const type=form.querySelector('[data-equipment-row] [data-type]');
    if(type && !type.value){
      type.value=[...type.options].find(option=>option.value)?.value||'';
      type.dispatchEvent(new Event('change',{bubbles:true}));
    }
    const weight=form.querySelector('[data-equipment-row] [data-kg]');
    if(weight && !weight.disabled && !weight.value){
      weight.value=[...weight.options].find(option=>option.value)?.value||'';
      weight.dispatchEvent(new Event('change',{bubbles:true}));
    }
  });
  assert.equal(await evaluate(()=>document.querySelector('.maintenance-registration-form').dataset.currentStep),'1','Deve avançar de Cliente para Equipamentos');
  for (const theme of ['light','dark']) {
    await evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme},theme);
    await evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await delay(400); // Aguarda a transição de tema antes de medir a cor final.
    const themed=await registrationLayout();
    assert.ok(themed.surface===themed.body||themed.body==='rgba(0, 0, 0, 0)', `Superfícies inconsistentes no tema ${theme}`);
    assert.ok(themed.steps.every(color=>color==='rgba(0, 0, 0, 0)'), `A etapa não deve ter um bloco de fundo branco no tema ${theme}`);
    const registrationColors=await evaluate(()=>{const modal=document.querySelector('.maintenance-registration-form');return {foreground:getComputedStyle(modal.querySelector('.modal-head h2')).color,background:getComputedStyle(modal).backgroundColor}});
    assert.ok(contrastRatio(registrationColors.foreground,registrationColors.background)>=4.5,`Contraste do cadastro insuficiente em ${theme}: ${JSON.stringify(registrationColors)}`);
    for (const viewport of [{width:390,height:844,mobile:true},{width:1440,height:900,mobile:false}]) {
      await send('Emulation.setDeviceMetricsOverride',{...viewport,deviceScaleFactor:1});
      for (let index=0;index<4;index++) {
        await evaluate(index=>document.querySelectorAll('.registration-step-nav button')[index].click(),index);
        const state=await evaluate(()=>{
          const form=document.querySelector('.maintenance-registration-form');
          const index=Number(form.dataset.currentStep);
          const panel=form.querySelector(`.registration-step[data-step="${index}"]`);
          const target=index===1?panel.querySelector('.team-equipment-section'):index===2?panel.querySelector('.registration-complementary'):panel;
          const rect=target?.getBoundingClientRect();
          return {step:index,visible:!!target?.getClientRects().length,color:target?getComputedStyle(target).backgroundColor:'ausente',left:rect?.left,right:rect?.right,width:innerWidth};
        });
        assert.equal(state.step,index,`Não avançou para a etapa ${index+1}`);
        assert.ok(state.visible,`Conteúdo da etapa ${index+1} não está visível`);
        assert.equal(state.color,'rgba(0, 0, 0, 0)',`Fundo inesperado na etapa ${index+1} em ${theme}/${viewport.width}`);
        assert.ok(state.left>=-1&&state.right<=state.width+1,`Etapa ${index+1} transborda em ${viewport.width}px`);
      }
      const details=await evaluate(()=>{
        const form=document.querySelector('.maintenance-registration-form');
        const plain=['.team-equipment-section','.registration-complementary','.registration-line','.registration-sale-line'];
        return {
          plain:plain.flatMap(selector=>[...form.querySelectorAll(selector)].map(element=>({selector,color:getComputedStyle(element).backgroundColor}))),
          cards:[...form.querySelectorAll('.registration-choice-card,.registration-price,.registration-additional-services')].map(element=>({name:element.className,radius:parseFloat(getComputedStyle(element).borderRadius)}))
        };
      });
      assert.ok(details.plain.length>0,'Os blocos internos do cadastro devem existir');
      assert.ok(details.plain.every(item=>item.color==='rgba(0, 0, 0, 0)'),`Bloco interno retangular em ${theme}/${viewport.width}: ${JSON.stringify(details.plain)}`);
      assert.ok(details.cards.every(item=>item.radius>0),`Cartões destacados devem manter cantos arredondados: ${JSON.stringify(details.cards)}`);
    }
  }
  await evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme},originalTheme);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate(() => closeModal());
  await evaluate(() => window.openServiceDetails('s1'));
  await until(() => show('.ops-order-detail'), 'Detalhes da ordem não abriram');
  for (const theme of ['light','dark']) {
    await evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme},theme);
    await evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await delay(400); // Aguarda a transição de tema antes de medir a cor final.
    const orderColors=await evaluate(()=>{const modal=document.querySelector('.ops-detail-modal');return {foreground:getComputedStyle(modal.querySelector('.modal-head h2')).color,background:getComputedStyle(modal).backgroundColor}});
    assert.ok(contrastRatio(orderColors.foreground,orderColors.background)>=4.5,`Contraste da ordem insuficiente em ${theme}: ${JSON.stringify(orderColors)}`);
    for (const viewport of [{width:390,height:844,mobile:true},{width:1440,height:900,mobile:false}]) {
      await send('Emulation.setDeviceMetricsOverride',{...viewport,deviceScaleFactor:1});
      for (const pane of ['summary','equipment','finance','history']) {
        await click(`[data-ops-section="${pane}"]`);
        const details=await evaluate(pane=>{
          const node=document.querySelector(`[data-ops-pane="${pane}"]`);
          const rect=node.getBoundingClientRect();
          return {visible:node.getClientRects().length>0,color:getComputedStyle(node).backgroundColor,left:rect.left,right:rect.right,width:innerWidth};
        },pane);
        assert.ok(details.visible,`Aba ${pane} não aparece`);
        assert.equal(details.color,'rgba(0, 0, 0, 0)',`Aba ${pane} apresenta bloco sólido em ${theme}: ${JSON.stringify(details)}`);
        assert.ok(details.left>=-1&&details.right<=details.width+1,`Aba ${pane} transborda em ${viewport.width}px`);
      }
    }
  }
  await evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;closeModal()},originalTheme);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate(() => go('settings'));
  await until(() => show('[data-settings-hub]'), 'Áreas de configuração não apareceram');
  const sections = await evaluate(() => [...document.querySelectorAll('[data-settings-open]')].map(button => button.dataset.settingsOpen));
  assert.ok(sections.includes('fiscal') && sections.length >= 3, 'As configurações devem estar organizadas por área');
  assert.equal(new Set(sections).size, sections.length, 'Cada área deve aparecer uma única vez');
  for (const section of sections) {
    await click(`[data-settings-open="${section}"]`);
    assert.equal(await show(`[data-settings-section="${section}"]:not([hidden])`), true, `A área ${section} não abriu`);
    assert.equal(await evaluate(() => document.querySelectorAll('[data-settings-section]:not([hidden])').length), 1, 'Somente a área escolhida deve ficar aberta');
    await click(`[data-settings-section="${section}"] .settings-hub-back`);
    assert.equal(await show(`[data-settings-open="${section}"]`), true, `Não retornou da área ${section}`);
  }
  for (const viewport of [{width:320,height:640,mobile:true},{width:1440,height:900,mobile:false}]) {
    await send('Emulation.setDeviceMetricsOverride',{...viewport,deviceScaleFactor:1});
    for (const theme of ['light','dark']) {
      await evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme},theme);
      await evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const bounds=await evaluate(()=>[...document.querySelectorAll('[data-settings-open]')].map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width}}));
      assert.ok(bounds.every(rect=>rect.width>0&&rect.left>=-1&&rect.right<=viewport.width+1), `Botões de configurações fora da tela (${viewport.width}, ${theme}): ${JSON.stringify(bounds)}`);
      assert.equal(await evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`Configurações excedem a largura (${viewport.width}, ${theme})`);
    }
  }
  await evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme},originalTheme);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  if (process.env.PROTEC_MOTION_PREVIEW) {
    const {preview} = await import('./motion/preview.mjs');
    await preview({send,evaluate}, process.env.PROTEC_MOTION_PREVIEW);
  }
  await click('[data-settings-open="fiscal"]');
  await until(() => show('[data-fiscal-wizard]'), 'Preparação fiscal não apareceu nas configurações');
  assert.equal(await evaluate(()=>document.querySelectorAll('[data-fiscal-wizard] .fiscal-progress li').length),4);
  await evaluate(()=>{const input=document.querySelector('[data-fiscal-wizard] [name=legalName]');input.value='Empresa de teste';input.dispatchEvent(new Event('input',{bubbles:true}));});
  await click('[data-fiscal-wizard] [data-fiscal-next]');
  assert.match(await evaluate(()=>document.querySelector('[data-fiscal-wizard] .fiscal-step-label').textContent),/Etapa 2 de 4/);
  await click('[data-fiscal-wizard] [data-fiscal-back]');
  assert.equal(await evaluate(()=>document.querySelector('[data-fiscal-wizard] [name=legalName]').value),'Empresa de teste','Voltar deve preservar os dados');
  await click('[data-settings-section="fiscal"] .settings-hub-back');
  await click('[data-settings-open="fiscal"]');
  assert.equal(await evaluate(()=>document.querySelector('[data-fiscal-wizard] [name=legalName]').value),'Empresa de teste','Alternar entre áreas deve preservar o formulário');
  assert.equal(await evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Preparação fiscal deve caber no celular');
  await click('[data-settings-section="fiscal"] .settings-hub-back');
  await click('[data-settings-open="pagamentos"]');
  await until(() => show('#pixProviderForm[data-pix-wizard="ready"] .pix-wizard-indicator'), 'Etapas do Pix não apareceram');
  await evaluate(()=>{
    const form=document.querySelector('#pixProviderForm');
    form.elements.providerName.value='Provedor de teste';
    form.elements.apiBaseUrl.value='https://example.test/api';
    form.elements.tokenUrl.value='https://example.test/token';
  });
  await click('#pixProviderForm .pix-wizard-actions button:nth-child(2)');
  assert.match(await evaluate(()=>document.querySelector('#pixProviderForm .pix-wizard-indicator').textContent),/Etapa 2 de 3/);
  await evaluate(()=>{document.querySelector('#pixProviderForm').elements.clientId.value='teste-local';});
  await click('#pixProviderForm .pix-wizard-actions button:nth-child(1)');
  assert.equal(await evaluate(()=>document.querySelector('#pixProviderForm').elements.providerName.value),'Provedor de teste','Voltar deve preservar os dados do Pix');
  await click('#pixProviderForm .pix-wizard-actions button:nth-child(2)');
  assert.equal(await evaluate(()=>document.querySelector('#pixProviderForm').elements.clientId.value),'teste-local','O identificador deve continuar preenchido');
  for (const theme of ['light','dark']) {
    await evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme},theme);
    await evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`O passo do Pix deve caber no celular (${theme})`);
  }
  await evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme},originalTheme);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const reduced = await evaluate(async () => {
    go('services');
    await new Promise(requestAnimationFrame);
    go('overview');
    await new Promise(requestAnimationFrame);
    const payment = document.querySelector('.protec-summary-card[data-tone=payment]');
    return { text: payment.querySelector('strong').textContent, animated: payment.getAnimations().some(animation => animation.effect.getTiming().duration === 400) };
  });
  assert.match(reduced.text, /R\$\s100,00/);
  assert.equal(reduced.animated, false);
  assert.equal(await evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await skipTarget(), 'content');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  for (const section of ['services', 'parts', 'users', 'inventory']) {
    await evaluate(key => go(key), section);
    await until(() => show('#pageTabs [aria-current="page"][data-go="' + section + '"]'), 'Abas de ' + section);
    assert.equal(await evaluate(() => [...document.querySelectorAll('#pageTabs button')].every(el => {
      const rect = el.getBoundingClientRect();
      return rect.left >= -1 && rect.right <= innerWidth + 1 && rect.width > 0 && el.scrollWidth <= el.clientWidth + 1;
    })), true, 'Todas as abas devem ficar legíveis em 320 px em ' + section);
    if (section === 'parts') {
      const prices = await evaluate(() => [...document.querySelectorAll('.input-money input')].map(el => {
        const range = document.createRange();
        range.selectNodeContents(el.previousElementSibling);
        return { name: el.getAttribute('aria-label'), lines: range.getClientRects().length };
      }));
      assert.ok(prices.length && prices.every(field => field.name && field.lines === 1));
      assert.equal(new Set(prices.map(field => field.name)).size, prices.length, 'Cada preço deve identificar a peça');
    }
    if (section === 'users') {
      const fields = await evaluate(() => [...document.querySelectorAll('#content form :is(input,select):not([type=hidden])')]
        .map(el => el.labels?.[0]?.textContent.trim()));
      assert.ok(fields.length >= 6 && fields.every(Boolean), 'Campos de acesso da equipe precisam de rótulos associados');
    }
    if (section === 'inventory') {
      await until(() => show('.stock-table [aria-pressed=true] small'), 'O item selecionado do estoque não abriu');
      const colors = await evaluate(() => {
        const row = document.querySelector('.stock-table [aria-pressed=true]').closest('tr');
        return [row.querySelector('small'), row.querySelector('td:last-child')].map(cell =>
          [getComputedStyle(cell).color, getComputedStyle(cell.closest('td')).backgroundColor]);
      });
      for (const pair of colors) assert.ok(contrastRatio(...pair) >= 4.5, 'Baixo contraste no estoque ' + pair);
    }
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  for (const role of ['employee', 'seller']) {
    await evaluate(role => {
      localStorage.removeItem('protecextintores_session');
      localStorage.setItem('protecextintores_role', role);
      db.settings.company = 'Empresa de teste';
      if (role === 'employee') renderEmployeePortal('Conta de teste', []);
      else renderSellerPortal({ username:'Conta de teste', products:[], orders:[], services:[] });
    }, role);
    const selector = `.team-mobile-bar[data-role=${role}] [data-destination=orders]`;
    await until(() => show(selector), 'Menu da equipe não abriu');
    assert.equal(await skipTarget(), 'teamMainContent');
    assert.deepEqual(await evaluate(() => ['.mobile-team-brand','[data-team-company]'].map(selector =>
      document.querySelector(selector).textContent)), ['Empresa de teste','Empresa de teste']);
    assert.equal(await evaluate(() => !!document.querySelector('#teamDesktopNav [data-option=account]')), true);
    await click('.team-mobile-bar [data-destination=more]');
    await click('#teamMobileMore [data-option=account]');
    await until(() => show('#accountUsername'), 'Minha conta indisponível para ' + role);
    await evaluate(() => closeModal());
    if (role==='seller') {
      await until(()=>evaluate(()=>Boolean(document.querySelector('link[href*="seller-material.css"]')?.sheet)), 'Estilos de vendas não carregaram');
      const visible=await evaluate(()=>{const main=document.querySelector('#employeePortal[data-team-mobile-role="seller"] .seller-dashboard');const r=main.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1});
      assert.equal(visible,true,'Painel de vendas deve caber na tela móvel');
      await click('[data-team-orders]');
      await until(()=>evaluate(()=>document.querySelector('#employeePortal').dataset.teamMobilePage==='orders'),'Atalho das ordens de venda não funcionou');
      await click('.team-mobile-bar [data-destination=overview]');
    }
    assert.equal(await evaluate(sel => {
      document.querySelector(sel).click();
      const main = document.querySelector('#employeePortal .employee-main');
      return main.getAnimations({ subtree:true }).some(animation => animation.effect.getTiming().duration === 400);
    }, selector), true, `A lista do perfil ${role} não recebeu a transição`);
  }
  console.log('Site no navegador: navegação, agrupamentos, CSV, contadores, entrada dos cartões e movimento reduzido conferidos.');
} finally {
  socket?.close();
  if (browser?.pid) {
    const exited = once(browser, 'exit').catch(() => {});
    browser.kill();
    await Promise.race([exited, delay(1000)]);
  }
  server.close();
  if (resolve(profile).startsWith(profilePrefix)) await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 }).catch(() => {});
}
