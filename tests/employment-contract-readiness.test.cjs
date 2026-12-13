/* eslint-disable @typescript-eslint/no-require-imports -- Contract form/backend share the same readiness rules. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const {contractMissingFields}=sourceLoader()('src/lib/employment-contract-readiness.ts');
const employee={jmbg:'0101990123456',adresa:'Test',opstina:'Bar',mjesto_rada:'Bar',datum_pocetka:new Date('2026-01-01'),tip_ugovora:'NEODREDJENO',ugovoreni_istek:null,vrsta_radnog_vremena:'PUNO_8',neto_iznos_cent:10000};
const firm={pib:'00000020',adresa:'Test'};
test('complete employee requires no end date for indefinite contract',()=>{assert.deepEqual(contractMissingFields(employee,firm,'Direktor',{aktivno:true}),{worker:[],company:[]});});
test('missing fields are specific and split between employee and company',()=>{
 const result=contractMissingFields({...employee,adresa:'  ',neto_iznos_cent:0,vrsta_radnog_vremena:null},{...firm,adresa:null},'',{aktivno:false});
 assert.equal(result.worker.length,4);assert(result.worker.includes('Adresa zaposlenog'));assert(!result.worker.includes('JMBG'));assert.deepEqual(result.company,['Adresa firme','Aktivni izvršni direktor — ime i prezime']);
});
test('fixed term distinguishes missing expiry from expiry preceding start',()=>{
 const run=expiry=>contractMissingFields({...employee,tip_ugovora:'ODREDJENO',ugovoreni_istek:expiry},firm,'Direktor',{aktivno:true}).worker;
 assert.deepEqual(run(null),['Datum isteka ugovora na određeno']);assert(run(new Date('2025-12-31'))[0].includes('mora biti'));assert.deepEqual(run(new Date('2026-01-01')),[]);
});
