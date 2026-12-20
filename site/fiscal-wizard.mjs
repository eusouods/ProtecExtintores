import {normalizeFiscalSetup,readFiscalSetup,FISCAL_STATES} from './fiscal-setup.mjs?v=protec-interface-82';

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
  function render(message='') {
    const progress=steps.map((title,index)=>`<li ${index===step?'aria-current="step"':''}><span>${index+1}</span>${escape(title)}</li>`).join('');
    const address=[draft.street,draft.addressNumber,draft.addressExtra,draft.district].filter(Boolean).join(', ');
    const review=[['Razão social',draft.legalName],['CNPJ',draft.taxId],['Endereço',address],['CEP',draft.postalCode],['Município / UF',[draft.city,draft.uf].filter(Boolean).join(' / ')],['Código IBGE',draft.cityCode],['Inscrição municipal',draft.municipalRegistration],['Regime tributário',optionLabel(regimes,draft.taxRegime)],['Código nacional do serviço',draft.serviceCode],['Código municipal do serviço',draft.municipalTaxCode],['Código NBS',draft.nbsCode],['Tipo de nota',optionLabel(documents,draft.documentType)],['Emissor pretendido',optionLabel(issuers,draft.issuerMode)]]
      .map(([label,value])=>`<p><b>${escape(label)}:</b> ${escape(value||'Não informado')}</p>`).join('');
    const content=step===0?`<div class="fiscal-grid">${field('legalName','Razão social',draft.legalName,'maxlength="120" autocomplete="organization"')}${field('taxId','CNPJ',draft.taxId,'maxlength="18" autocapitalize="characters" placeholder="00.000.000/0000-00"')}${field('city','Município',draft.city,'maxlength="120"')}${select('uf','UF',[['','Selecione'],...FISCAL_STATES.map(uf=>[uf,uf])],draft.uf)}</div>`:
      step===1?`<div class="fiscal-grid">${field('street','Logradouro',draft.street,'maxlength="120"')}${field('addressNumber','Número',draft.addressNumber,'maxlength="20"')}${field('addressExtra','Complemento',draft.addressExtra,'maxlength="80"')}${field('district','Bairro',draft.district,'maxlength="80"')}${field('postalCode','CEP',draft.postalCode,'maxlength="9" inputmode="numeric" placeholder="00000-000"')}${field('cityCode','Código IBGE do município',draft.cityCode,'maxlength="7" inputmode="numeric"')}</div>`:
      step===2?`<div class="fiscal-grid">${field('municipalRegistration','Inscrição municipal (se aplicável)',draft.municipalRegistration,'maxlength="40"')}${select('taxRegime','Regime tributário',regimes,draft.taxRegime)}${field('serviceCode','Código nacional do serviço',draft.serviceCode,'maxlength="40"')}${field('municipalTaxCode','Código municipal do serviço (se aplicável)',draft.municipalTaxCode,'maxlength="40"')}${field('nbsCode','Código NBS (se aplicável)',draft.nbsCode,'maxlength="15"')}${select('documentType','Tipo de nota a confirmar',documents,draft.documentType)}</div><p class="fiscal-help">Confirme o regime, códigos e tipo de nota com o contador da empresa.</p>`:
      `<div class="fiscal-grid">${select('issuerMode','Emissor pretendido',issuers,draft.issuerMode)}</div><div class="fiscal-review"><strong>Confira os dados</strong>${review}</div><p class="fiscal-help">A emissão de NFS-e ainda não está disponível. A conexão ao emissor e a homologação precisam ser concluídas. A emissão de nota de produto requer integração própria.</p>`;
    section.innerHTML=`<header class="fiscal-header"><div><span class="fiscal-eyebrow">Configurações da empresa</span><h3>Preparação fiscal</h3><p>Cadastre os dados para preparar a futura emissão de notas de serviço.</p></div><span class="fiscal-status">Emissão indisponível</span></header><ol class="fiscal-progress" aria-label="Etapas da configuração">${progress}</ol><form data-fiscal-form novalidate><p class="fiscal-step-label">Etapa ${step+1} de ${steps.length} · ${escape(steps[step])}</p>${content}<p class="fiscal-help">Você pode salvar como rascunho. Não informe senhas, chaves ou certificados aqui.</p><p class="fiscal-message" role="status" aria-live="polite">${escape(message)}</p><div class="fiscal-actions">${step?'<button type="button" class="btn btn-soft" data-fiscal-back>Voltar</button>':''}${step<steps.length-1?'<button type="submit" class="btn" data-fiscal-next>Próximo</button>':'<button type="submit" class="btn" data-fiscal-save>Salvar preparação</button>'}</div></form>`;
    const form=section.querySelector('[data-fiscal-form]');
    form.querySelector('[data-fiscal-back]')?.addEventListener('click',()=>{capture(form);step--;render();});
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;
      capture(form);
      let normalized;try{normalized=normalizeFiscalSetup(draft);}catch(error){render(error.message||'Confira os dados informados.');return;}
      draft=normalized;
      if(step<steps.length-1){step++;render();return;}
      const current=state();if(!current?.settings){render('Não foi possível acessar os dados da empresa.');return;}
      const tokenKey=window.protecStorageKey?.('protecextintores_session')||'protecextintores_session';
      const roleKey=window.protecStorageKey?.('protecextintores_role')||'protecextintores_role';
      const token=localStorage.getItem(tokenKey);
      const company=window.PROTEC_COMPANY||'protec';
      const companyMatches=()=>typeof window.protecStorageKey==='function'||(localStorage.getItem('protecextintores_company')||'protec')===company;
      if(!token||localStorage.getItem(roleKey)!=='admin'){render('Entre como administrador para salvar os dados da empresa.');return;}
      if(!companyMatches()){render('A empresa mudou em outra aba. Reabra este painel antes de salvar.');return;}
      busy=true;const button=form.querySelector('[data-fiscal-save]');button.disabled=true;button.textContent='Salvando…';
      const previous=current.settings.fiscalSetup;current.settings.fiscalSetup=normalized;
      try{
        const saved=await window.save();
        if(localStorage.getItem(tokenKey)!==token||localStorage.getItem(roleKey)!=='admin'||!companyMatches()){
          if(state()===current&&current.settings.fiscalSetup===normalized){if(previous===undefined)delete current.settings.fiscalSetup;else current.settings.fiscalSetup=previous;}
          busy=false;if(section.isConnected)render('A conta mudou durante o salvamento. Confira os dados na empresa correta.');return;
        }
        if(!saved)throw Error('Não foi possível salvar. Verifique a conexão e tente novamente.');
        busy=false;draft=readFiscalSetup(state()?.settings);render('Preparação salva. Confira a sincronização. A emissão de notas continua indisponível.');
      }catch(error){
        if(state()===current&&current.settings.fiscalSetup===normalized){if(previous===undefined)delete current.settings.fiscalSetup;else current.settings.fiscalSetup=previous;try{window.saveLocal?.()}catch{}}
        busy=false;render(error.message||'Não foi possível salvar. Tente novamente.');
      }
    });
  }
  render();container.append(section);
}

if(typeof window!=='undefined'&&typeof window.settings==='function'){
  const previousSettings=window.settings;
  window.settings=function(container){const result=previousSettings.apply(this,arguments);mountFiscalWizard(container);return result;};
}
