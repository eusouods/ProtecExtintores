// This is a readiness notice, not an invoice or an integration with an issuer.
// Only an administrator may see the notice and only after administrative closure.
export const FISCAL_STATES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
export const FISCAL_TYPES = ['indefinido', 'servico', 'produto', 'ambos'];
export function normalizeFiscalSetup(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Informe a configuração fiscal.');
  const city = String(raw.city ?? '').trim().replace(/\s+/g, ' ');
  const uf = String(raw.uf ?? '').trim().toUpperCase();
  const documentType = String(raw.documentType ?? 'indefinido');
  if (city.length < 2 || city.length > 120 || !/^[\p{L}\p{M} .'-]+$/u.test(city)) throw Error('Informe um município válido.');
  if (!FISCAL_STATES.includes(uf)) throw Error('Selecione uma UF válida.');
  if (!FISCAL_TYPES.includes(documentType)) throw Error('Selecione um tipo fiscal válido.');
  return {city, uf, documentType};
}
export function fiscalReadiness(service, role, setup) {
  if (role !== 'admin' || !service?.closed || service.cancelledAt || service.status === 'Cancelado') return null;
  return {
    title: 'Nota fiscal',
    status: 'Emissão não configurada',
    explanation: 'A ordem foi finalizada, mas nenhuma nota fiscal foi emitida por este sistema. A emissão depende da configuração fiscal da empresa e de uma integração autorizada.',
    location: setup?.city && setup?.uf ? `${setup.city} / ${setup.uf}` : 'Município e UF ainda não informados',
    nextStep: 'Consulte o contador para definir o tipo de nota, os dados obrigatórios e o emissor adequado antes de habilitar a emissão.'
  };
}
