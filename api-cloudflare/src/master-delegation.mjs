// Delegações pertencem à sessão mestre e a uma única empresa; não contêm senha.
const TTL = 10 * 60 * 1000;
const TOKEN = /^d[0-9a-f]{64}$/;
export async function ensureDelegations(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS master_delegations(token_hash TEXT PRIMARY KEY,master_hash TEXT NOT NULL,company_id INTEGER NOT NULL,expires_at INTEGER NOT NULL)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS master_access_events(id INTEGER PRIMARY KEY AUTOINCREMENT,master_hash TEXT NOT NULL,company_id INTEGER NOT NULL,actor TEXT NOT NULL,method TEXT NOT NULL,path TEXT NOT NULL,created_at INTEGER NOT NULL)').run();
}
export async function createDelegation(request,env,deps,company) {
  const master=(request.headers.get('Authorization')||'').match(/^Bearer\s+([0-9a-f]{64})$/i)?.[1]?.toLowerCase();
  if(!master)return {error:'Entre com uma sessão mestre para acessar a empresa.',status:401};
  const masterHash=await deps.digest(master),now=Date.now();
  const row=await env.DB.prepare('SELECT expires_at FROM master_sessions WHERE token_hash=?').bind(masterHash).first();
  if(!row||row.expires_at<=now)return {error:'Sessão mestre expirada.',status:401};
  if(company.status!=='active')return {error:'Empresa indisponível.',status:403};
  await ensureDelegations(env);
  const token='d'+deps.randomHex(32),expiresAt=Math.min(now+TTL,row.expires_at);
  const inserted=await env.DB.prepare("INSERT INTO master_delegations(token_hash,master_hash,company_id,expires_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM companies WHERE id=? AND status='active') AND EXISTS(SELECT 1 FROM master_sessions WHERE token_hash=? AND expires_at>?)").bind(await deps.digest(token),masterHash,company.id,expiresAt,company.id,masterHash,Date.now()).run();
  if(!inserted.meta?.changes)return {error:'A sessão ou a empresa não está mais disponível.',status:403};
  await env.DB.prepare('INSERT INTO master_access_events(master_hash,company_id,actor,method,path,created_at) VALUES(?,?,?,?,?,?)').bind(masterHash,company.id,'gestor-principal','POST','/delegate',now).run();
  return {token,role:'admin',company:{id:company.id,slug:company.slug},expiresInSeconds:Math.floor((expiresAt-now)/1000)};
}
export async function delegatedAuth(request,env,digest,role) {
  const token=(request.headers.get('Authorization')||'').match(/^Bearer\s+(d[0-9a-f]{64})$/)?.[1];
  if(!TOKEN.test(token||'')||role&&role!=='admin'||!env.MASTER_KEY||String(env.MASTER_KEY).length<16)return null;
  await ensureDelegations(env);
  const now=Date.now(),row=await env.DB.prepare('SELECT d.master_hash,d.expires_at,m.expires_at AS master_expires_at FROM master_delegations d JOIN master_sessions m ON m.token_hash=d.master_hash WHERE d.token_hash=? AND d.company_id=?').bind(await digest(token),env.COMPANY.id).first();
  if(!row||row.expires_at<=now||row.master_expires_at<=now)return null;
  await env.DB.prepare('INSERT INTO master_access_events(master_hash,company_id,actor,method,path,created_at) VALUES(?,?,?,?,?,?)').bind(row.master_hash,env.COMPANY.id,'gestor-principal',request.method,new URL(request.url).pathname,now).run();
  return {role:'admin',username:'gestor-principal',employee_id:null,seller_id:null,expires_at:row.expires_at,delegated:true};
}
export async function revokeDelegation(request,env,digest) {
  const token=(request.headers.get('Authorization')||'').match(/^Bearer\s+(d[0-9a-f]{64})$/)?.[1];
  if(!token)return;
  await ensureDelegations(env);
  await env.DB.prepare('DELETE FROM master_delegations WHERE token_hash=? AND company_id=?').bind(await digest(token),env.COMPANY.id).run();
}
export async function auditEvents(env) {
  await ensureDelegations(env);
  return (await env.DB.prepare('SELECT id,company_id,actor,method,path,created_at FROM master_access_events ORDER BY id DESC LIMIT 200').all()).results;
}
