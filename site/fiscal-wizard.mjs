import {normalizeFiscalSetup,readFiscalSetup,FISCAL_STATES} from './fiscal-setup.mjs?v=protec-interface-106';

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const steps=['Empresa','Endereço','Informações fiscais','Emissor e revisão'];
const regimes=[['indefinido','A confirmar com o contador'],['mei','MEI'],['simples','Simples Nacional'],['presumido','Lucro presumido'],['real','Lucro real'],['outro','Outro']];
const documents=[['indefinido','A confirmar com o contador'],['servico','Serviços (NFS-e)'],['produto','Produtos (NF-e)'],['ambos','Serviços e produtos']];
const issuers=[['indefinido','Ainda não definido'],['nacional','Emissor Nacional'],['municipal','Emissor municipal'],['provedor','Provedor fiscal']];
const options=(items,value)=>items.map(([key,label])=>`<option value="${escape(key)}" ${key===value?'selected':''}>${escape(label)}</option>`).join('');
const optionLabel=(items,value)=>items.find(([key])=>key===value)?.[1]||'Não informado';
const state=()=>typeof db!=='undefined'?db:window.db;
const field=(name,label,value,attrs='')=>`<label class="fiscal-field"><span>${label}</span><input name="${name}" value="${escape(value)}" ${attrs}></label>`;
const select=(name,label,items,value)=>`<label class="fiscal-field"><span>${label}</span><select name="${name}">${options(items,value)}</select></label>`;

export function mountFiscalWizard(container) {
  if(!container||container.querySelector('[data-fiscal-wizard]'))return;
  const section=document.createElement('section');
  section.className='panel config-card fiscal-wizard';section.dataset.fiscalWizard='';
  let draft;
  try { draft=readFiscalSetup(state()?.settings); }
  catch {
    section.innerHTML='<header class="fiscal-header"><h3>Preparação fiscal</h3></header><p class="fiscal-message" role="alert">Os dados fiscais existentes não puderam ser abertos. Eles foram preservados; procure suporte antes de alterá-los.</p>';
    container.append(section);
    return;
  }
  let step=0,busy=false;
  const capture=form=>{for(const [key,value] of new FormData(form))draft[key]=String(value).trim();};
  function render(direction=0) {
    const progress=steps.map((title,index)=>`<li ${index===step?'aria-current="step"':index<step?'class="passed"':''}><span aria-hidden="true">${index<step?'✓':index+1}</span><b>${escape(title)}</b></li>`).join('');
    const address=[draft.street,draft.addressNumber,draft.addressExtra,draft.district].filter(Boolean).join(', ');
    const review=[['Razão social',draft.legalName],['CNPJ',draft.taxId],['Endereço',address],['CEP',draft.postalCode],['Município / UF',[draft.city,draft.uf].filter(Boolean).join(' / ')],['Código IBGE',draft.cityCode],['Inscrição municipal',draft.municipalRegistration],['Regime tributário',optionLabel(regimes,draft.taxRegime)],['Código nacional do serviço',draft.serviceCode],['Código municipal do serviço',draft.municipalTaxCode],['Código NBS',draft.nbsCode],['Tipo de nota',optionLabel(documents,draft.documentType)]]
      .map(([label,value])=>`<div><dt>${escape(label)}</dt><dd>${escape(value||'Não informado')}</dd></div>`).join('');
    const content=step===0?`<div class="fiscal-grid">${field('legalName','Razão social',draft.legalName,'maxlength="120" autocomplete="organization"')}${field('taxId','CNPJ',draft.taxId,'maxlength="18" autocapitalize="characters" placeholder="00.000.000/0000-00"')}${field('city','Município',draft.city,'maxlength="120"')}${select('uf','UF',[['','Selecione'],...FISCAL_STATES.map(uf=>[uf,uf])],draft.uf)}</div>`:
      step===1?`<div class="fiscal-grid">${field('street','Logradouro',draft.street,'maxlength="120"')}${field('addressNumber','Número',draft.addressNumber,'maxlength="20"')}${field('addressExtra','Complemento',draft.addressExtra,'maxlength="80"')}${field('district','Bairro',draft.district,'maxlength="80"')}${field('postalCode','CEP',draft.postalCode,'maxlength="9" inputmode="numeric" placeholder="00000-000"')}${field('cityCode','Código IBGE do município',draft.cityCode,'maxlength="7" inputmode="numeric"')}</div>`:
      step===2?`<div class="fiscal-grid">${field('municipalRegistration','Inscrição municipal (se aplicável)',draft.municipalRegistration,'maxlength="40"')}${select('taxRegime','Regime tributário',regimes,draft.taxRegime)}${field('serviceCode','Código nacional do serviço',draft.serviceCode,'maxlength="40"')}${field('municipalTaxCode','Código municipal do serviço (se aplicável)',draft.municipalTaxCode,'maxlength="40"')}${field('nbsCode','Código NBS (se aplicável)',draft.nbsCode,'maxlength="15"')}${select('documentType','Tipo de nota a confirmar',documents,draft.documentType)}</div><p class="fiscal-help">Confirme o regime, códigos e tipo de nota com o contador da empresa.</p>`:
      `<div class="fiscal-grid">${select('issuerMode','Emissor pretendido',issuers,draft.issuerMode)}</div><strong>Confira os dados</strong><dl class="fiscal-review">${review}</dl><p class="fiscal-help">A emissão de NFS-e ainda não está disponível. A conexão ao emissor e a homologação precisam ser concluídas. A emissão de nota de produto requer integração própria.</p>`;
    section.innerHTML=`<header class="fiscal-header">
      <h3>Preparação fiscal</h3><span class="fiscal-status">Emissão indisponível</span>
      <p>Prepare o cadastro da empresa para a futura emissão de notas de serviço.</p>
    </header>
    <ol class="fiscal-progress settings-progress" aria-label="Etapas da configuração">${progress}</ol>
    <form data-fiscal-form novalidate>
      <p class="fiscal-step-label" tabindex="-1">Etapa ${step+1} de ${steps.length} · ${escape(steps[step])}</p>
      ${content}
      <p class="fiscal-help">Salve o rascunho na última etapa. Não informe senhas, chaves ou certificados.</p>
      <p class="fiscal-message" role="status" aria-live="polite" tabindex="-1"></p>
      <div class="fiscal-actions">
        ${step?'<button type="button" class="btn btn-soft" data-fiscal-back>Voltar</button>':''}
        ${step<steps.length-1?'<button type="submit" class="btn" data-fiscal-next>Próximo</button>':'<button type="submit" class="btn" data-fiscal-save>Salvar preparação</button>'}
      </div>
    </form>`;
    const form=section.querySelector('[data-fiscal-form]');
    const back=form.querySelector('[data-fiscal-back]');
    const feedback=form.querySelector('.fiscal-message');
    function notify(text,saved=false) {
      feedback.classList.toggle('is-saved',saved);
      feedback.textContent=text;
      if (form.contains(document.activeElement)) feedback.focus();
    }
    if(direction){
      form.querySelector('.fiscal-step-label').focus();
      window.protecMotion?.transition(form,{axis:'X',direction,duration:300});
    }
    back?.addEventListener('click',()=>{if(busy)return;capture(form);step--;render(-1);});
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;
      capture(form);
      // Ao voltar, um campo incompleto em uma etapa posterior não pode
      // bloquear a navegação até ele. Na revisão, valide o cadastro inteiro.
      const last=step===steps.length-1;
      let normalized;
      try{normalized=normalizeFiscalSetup(last?draft:Object.fromEntries(new FormData(form)));}
      catch(error){notify(error.message||'Confira os dados informados.');return;}
      if(!last){step++;render(1);return;}
      draft=normalized;
      const current=state();if(!current?.settings){notify('Não foi possível acessar os dados da empresa.');return;}
      const tokenKey=window.protecStorageKey?.('protecextintores_session')||'protecextintores_session';
      const roleKey=window.protecStorageKey?.('protecextintores_role')||'protecextintores_role';
      const token=localStorage.getItem(tokenKey);
      const company=window.PROTEC_COMPANY||'protec';
      const companyMatches=()=>typeof window.protecStorageKey==='function'||(localStorage.getItem('protecextintores_company')||'protec')===company;
      if(!token||localStorage.getItem(roleKey)!=='admin'){notify('Entre como administrador para salvar os dados da empresa.');return;}
      if(!companyMatches()){notify('A empresa mudou em outra aba. Reabra este painel antes de salvar.');return;}
      busy=true;
      const button=form.querySelector('[data-fiscal-save]');
      button.disabled=back.disabled=form.elements.issuerMode.disabled=true;
      button.textContent='Salvando…';
      feedback.textContent='';
      const previous=current.settings.fiscalSetup;current.settings.fiscalSetup=normalized;
      try{
        const saved=await window.save();
        if(localStorage.getItem(tokenKey)!==token||localStorage.getItem(roleKey)!=='admin'||!companyMatches()){
          if(state()===current&&current.settings.fiscalSetup===normalized){if(previous===undefined)delete current.settings.fiscalSetup;else current.settings.fiscalSetup=previous;}
          if(section.isConnected)notify('A conta mudou durante o salvamento. Confira os dados na empresa correta.');return;
        }
        if(!saved)throw Error('Não foi possível salvar. Verifique a conexão e tente novamente.');
        draft=readFiscalSetup(state()?.settings);notify('Preparação salva. Confira a sincronização. A emissão de notas continua indisponível.',true);
      }catch(error){
        if(state()===current&&current.settings.fiscalSetup===normalized){if(previous===undefined)delete current.settings.fiscalSetup;else current.settings.fiscalSetup=previous;try{window.saveLocal?.()}catch{}}
        notify(error.message||'Não foi possível salvar. Tente novamente.');
      }finally{
        busy=false;
        button.disabled=back.disabled=form.elements.issuerMode.disabled=false;
        button.textContent='Salvar preparação';
      }
    });
  }
  render();container.append(section);
}

if(typeof window!=='undefined'&&typeof window.settings==='function'){
  const previousSettings=window.settings;
  window.settings=function(container){const result=previousSettings.apply(this,arguments);mountFiscalWizard(container);return result;};
}
