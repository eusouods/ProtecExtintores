// Cadastra e lista empresas no ProtecExtintores (Etapa 1 do painel multiempresa).
//
// Antes, defina a chave de gestão (a mesma guardada como segredo MASTER_KEY na API):
//   Windows (CMD):   set PROTEC_MASTER_KEY=sua-chave-aqui
//
// Listar empresas:   node scripts/criar-empresa.mjs --listar
// Criar uma empresa: node scripts/criar-empresa.mjs
//   (o script pergunta nome, endereço, usuário e senha do administrador da nova empresa)
// Ou tudo de uma vez:
//   node scripts/criar-empresa.mjs --nome "Extintores B" --endereco empresa-b --usuario dono --senha "SenhaForte123"
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const API = (process.env.PROTEC_API_URL || 'https://protecextintores-api.eusouods.workers.dev').replace(/\/$/, '');
const KEY = process.env.PROTEC_MASTER_KEY || '';
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };

if (KEY.length < 16) {
  console.error('Defina a chave de gestão primeiro. No CMD do Windows:\n  set PROTEC_MASTER_KEY=sua-chave-aqui\n(ela precisa ter pelo menos 16 caracteres e ser a mesma do segredo MASTER_KEY da API).');
  process.exit(1);
}
const headers = { 'Content-Type': 'application/json', 'X-Master-Key': KEY };
async function call(method, body) {
  const response = await fetch(API + '/api/master/companies', { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { console.error('Erro ' + response.status + ': ' + (data.error || 'resposta inesperada')); process.exit(1); }
  return data;
}

if (args.includes('--listar')) {
  const { companies } = await call('GET');
  for (const c of companies) console.log(String(c.id).padEnd(4) + c.slug.padEnd(24) + c.status.padEnd(14) + c.name);
  process.exit(0);
}

const rl = readline.createInterface({ input, output });
const ask = async (label, preset, fallback = '') => preset ?? ((await rl.question(label + (fallback ? ' [' + fallback + ']' : '') + ': ')).trim() || fallback);
const name = await ask('Nome da empresa', opt('nome'));
const slug = await ask('Endereço curto (letras minúsculas, números e hífen)', opt('endereco'));
const adminUser = await ask('Usuário do administrador', opt('usuario'), 'admin');
const adminPassword = await ask('Senha do administrador (mínimo 8 caracteres)', opt('senha'));
rl.close();

const result = await call('POST', { name, slug, adminUser, adminPassword });
console.log('\nEmpresa criada: ' + result.company.name + ' (' + result.company.slug + ')');
console.log('Endereço da API: ' + result.apiBase);
console.log('Abra o site com:  <endereço do seu site>/' + result.siteParam);
console.log('Login do administrador: ' + adminUser + ' / (a senha que você informou)');
