import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {renderPanel} from '../api-cloudflare/src/master-panel.mjs';

// A origem visual e os fluxos continuam sendo mantidos no painel da API.
// O Pages entrega arquivos estáticos; a API e seus dados permanecem separados.
const input=renderPanel('nonce-geracao');
const style=input.match(/<style nonce="nonce-geracao">([\s\S]*?)<\/style>/)?.[1];
let script=input.match(/<script nonce="nonce-geracao">([\s\S]*?)<\/script>/)?.[1];
if(!style||!script)throw Error('Não foi possível extrair os recursos do gestor.');
function replaceOne(before,after){
 if(script.split(before).length!==2)throw Error('Estrutura do gestor mudou: '+before);
 script=script.replace(before,after);
}
replaceOne("const API = '/api/master';", "const API = 'https://protecextintores-api.eusouods.workers.dev/api/master';");
// github.io compartilha a origem entre projetos do usuário: a sessão do gestor
// permanece somente nesta instância em memória e não é persistida no navegador.
replaceOne("  try { token = sessionStorage.getItem('protec_master_token') || ''; } catch {}", "");
replaceOne("  function forget() { token = ''; try { sessionStorage.removeItem('protec_master_token'); } catch {} }", "  function forget() { token = ''; }");
replaceOne("        token = result.token; try { sessionStorage.setItem('protec_master_token', token); } catch {}", "        token = result.token;");
replaceOne("document.querySelector('style[nonce]')?.sheet", "document.querySelector('#manager-style')?.sheet");
replaceOne("  const siteLink = c => { if (c.is_principal) return data.siteUrl; return data.siteUrl + (data.siteUrl.includes('?') ? '&' : '?') + 'empresa=' + encodeURIComponent(c.slug); };", "  const siteLink = c => 'https://eusouods.github.io/ProtecExtintores/' + (c.is_principal ? '' : '?empresa=' + encodeURIComponent(c.slug));");
replaceOne("(() => {\n  const app =", "(() => {\n  if (window.top !== window.self) { document.body.textContent = 'Abra o gestor diretamente em uma aba.'; return; }\n  const app =");

// Complementos do Pages, dentro do mesmo escopo do painel e sem scripts inline.
const source = name => readFileSync(resolve(import.meta.dirname, name), 'utf8').replace(/\r\n/g, '\n').trim();
const managerUI = source('manager-ui.js').replace(/^(?=.)/gm,'  ');
replaceOne("  function renderLogin(message = '') {", managerUI + "\n\n  function renderLogin(message = '') {");
replaceOne("suspended: 'Bloqueada', provisioning:", "suspended: 'Bloqueada', archived: 'Arquivada', provisioning:");
replaceOne("    app.replaceChildren(form); input.focus();", "    app.replaceChildren(form); showManagerLogin(form); input.focus();");
replaceOne("h('div', { class: 'actions' }, actions.filter(Boolean))", "companyActions(actions)");
replaceOne("    const s = data.summary, money2 = s.billing;", "    const entering = !app.querySelector('header');\n    const s = data.summary, money2 = s.billing;");
replaceOne("      ...data.companies.map(c => companyCard(c))\n    );", "      ...companyList(data.companies)\n    );\n    showManagerOverview(entering);");

const csp="default-src 'none'; script-src 'self'; style-src 'self'; connect-src https://protecextintores-api.eusouods.workers.dev; img-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const cssContent=style.trim()+'\n'+source('manager-ui.css')+'\n',jsContent=script.trim()+'\n';
function digest(content){const bytes=createHash('sha256').update(content).digest();return {version:bytes.toString('hex').slice(0,16),integrity:'sha256-'+bytes.toString('base64')}}
const cssHash=digest(cssContent),jsHash=digest(jsContent);
const motionHash=digest(readFileSync(resolve(import.meta.dirname,'../site/interface-motion.js')));
const html=`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<title>Gestão de empresas</title>
<link id="manager-style" rel="stylesheet" href="./gestor.css?v=${cssHash.version}" integrity="${cssHash.integrity}" crossorigin="anonymous">
</head>
<body>
<main id="app"></main>
<script src="../interface-motion.js?v=${motionHash.version}" integrity="${motionHash.integrity}" crossorigin="anonymous" defer></script>
<script src="./gestor.js?v=${jsHash.version}" integrity="${jsHash.integrity}" crossorigin="anonymous" defer></script>
</body>
</html>
`;
const out=resolve(import.meta.dirname,'../site/gestor');
mkdirSync(out,{recursive:true});
writeFileSync(resolve(out,'index.html'),html);
writeFileSync(resolve(out,'gestor.css'),cssContent);
writeFileSync(resolve(out,'gestor.js'),jsContent);
console.log('Gestor estático do GitHub Pages gerado.');
