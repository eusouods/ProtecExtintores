import assert from 'node:assert/strict';
import {normalizeFiscalSetup,readFiscalSetup} from '../site/fiscal-setup.mjs';
import {adminChanges,applyAdminChanges} from '../site/offline-rules.mjs';

const draft=normalizeFiscalSetup({legalName:'  Empresa Exemplo  ',taxId:'12.345.678/0001-90',city:'  São Paulo ',uf:'sp',street:'Rua Teste',addressNumber:'10',addressExtra:'Sala 2',district:'Centro',postalCode:'01001-000',cityCode:'3550308',municipalTaxCode:'0101',nbsCode:'101010100',municipalRegistration:'42',taxRegime:'simples',documentType:'servico',serviceCode:'01.01',issuerMode:'nacional',password:'não guardar',certificate:'não guardar'});
assert.deepEqual(draft,{legalName:'Empresa Exemplo',taxId:'12345678000190',city:'São Paulo',uf:'SP',street:'Rua Teste',addressNumber:'10',addressExtra:'Sala 2',district:'Centro',postalCode:'01001000',cityCode:'3550308',municipalRegistration:'42',taxRegime:'simples',documentType:'servico',serviceCode:'01.01',municipalTaxCode:'0101',nbsCode:'101010100',issuerMode:'nacional'});
assert.equal(normalizeFiscalSetup({}).documentType,'indefinido');
assert.equal(normalizeFiscalSetup({taxId:'12.ABC.345/01DE-35'}).taxId,'12ABC34501DE35');
assert.equal(readFiscalSetup({fiscalPreparation:{city:'Recife',uf:'PE',documentType:'servico'}}).city,'Recife');
assert.equal(readFiscalSetup({fiscalPreparation:{city:'Recife'},fiscalSetup:{city:'Fortaleza'}}).city,'Fortaleza');
for(const invalid of [{taxId:'123'},{taxId:'abc'},{taxId:'12.ABC.345/01DE-AA'},{postalCode:'123'},{cityCode:'12'},{uf:'ZZ'},{documentType:'falso'},{taxRegime:'qualquer'},{issuerMode:'pronto'},{legalName:'x'.repeat(121)}]) assert.throws(()=>normalizeFiscalSetup(invalid));
const before={settings:{company:'Empresa A'},services:[],orders:[],products:[]};
const after=structuredClone(before);after.settings.fiscalSetup=draft;
const changes=adminChanges(before,after);
assert.ok(changes.some(c=>c.path.join('.')==='settings.fiscalSetup'));
const result=structuredClone(before);applyAdminChanges(result,changes);
assert.deepEqual(result.settings.fiscalSetup,draft);
assert.equal(result.settings.company,'Empresa A');
console.log('Preparação fiscal: validação, migração legada e operação offline verificadas.');
