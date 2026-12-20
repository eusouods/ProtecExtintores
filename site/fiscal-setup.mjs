// Preparação de dados da empresa: este módulo não emite notas nem guarda credenciais.
export const FISCAL_STATES = Object.freeze(['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']);
export const FISCAL_TAX_REGIMES = Object.freeze(['indefinido','mei','simples','presumido','real','outro']);
export const FISCAL_DOCUMENT_TYPES = Object.freeze(['indefinido','servico','produto','ambos']);
export const FISCAL_ISSUER_MODES = Object.freeze(['indefinido','nacional','municipal','provedor']);

function text(value, limit, label) {
  if (value != null && typeof value !== 'string') throw Error(`${label} inválido.`);
  const result = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (result.length > limit) throw Error(`${label} deve ter no máximo ${limit} caracteres.`);
  return result;
}
function option(value, options, label) {
  const result = value == null || value === '' ? 'indefinido' : value;
  if (typeof result !== 'string' || !options.includes(result)) throw Error(`${label} inválido.`);
  return result;
}
function digits(value, expected, label) {
  const original = text(value, 30, label);
  if (original && !/^[\d.\/\-\s]+$/.test(original)) throw Error(`${label} inválido.`);
  const result = original.replace(/\D/g, '');
  if (result && result.length !== expected) throw Error(`${label} deve ter ${expected} dígitos.`);
  return result;
}
export function normalizeFiscalSetup(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Dados fiscais inválidos.');
  const taxInput = text(raw.taxId, 30, 'CNPJ').toUpperCase();
  if (taxInput && !/^[A-Z0-9.\/\-\s]+$/.test(taxInput)) throw Error('CNPJ inválido.');
  const taxId = taxInput.replace(/[.\/\-\s]/g, '');
  if (taxId && !/^[A-Z0-9]{12}[0-9]{2}$/.test(taxId)) throw Error('O CNPJ deve ter 14 caracteres, com os dois últimos numéricos.');
  const uf = text(raw.uf, 2, 'UF').toUpperCase();
  if (uf && !FISCAL_STATES.includes(uf)) throw Error('Selecione uma UF válida.');
  return {
    legalName: text(raw.legalName, 120, 'Razão social'), taxId,
    city: text(raw.city, 120, 'Município'), uf,
    street: text(raw.street, 120, 'Logradouro'), addressNumber: text(raw.addressNumber, 20, 'Número'),
    addressExtra: text(raw.addressExtra, 80, 'Complemento'), district: text(raw.district, 80, 'Bairro'),
    postalCode: digits(raw.postalCode, 8, 'CEP'), cityCode: digits(raw.cityCode, 7, 'Código IBGE'),
    municipalRegistration: text(raw.municipalRegistration, 40, 'Inscrição municipal'),
    taxRegime: option(raw.taxRegime, FISCAL_TAX_REGIMES, 'Regime tributário'),
    documentType: option(raw.documentType, FISCAL_DOCUMENT_TYPES, 'Tipo de nota'),
    serviceCode: text(raw.serviceCode, 40, 'Código de serviço'),
    municipalTaxCode: text(raw.municipalTaxCode, 40, 'Código tributário municipal'),
    nbsCode: text(raw.nbsCode, 15, 'Código NBS'),
    issuerMode: option(raw.issuerMode, FISCAL_ISSUER_MODES, 'Emissor')
  };
}
export function readFiscalSetup(settings) {
  const value = settings && typeof settings === 'object' && !Array.isArray(settings)
    ? settings.fiscalSetup ?? settings.fiscalPreparation ?? {} : {};
  return normalizeFiscalSetup(value);
}
