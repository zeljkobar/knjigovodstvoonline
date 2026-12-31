/* eslint-disable @typescript-eslint/no-require-imports -- Real Chromium PDF render with synthetic data only. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sourceLoader}=require('../tests/helpers/source-loader.cjs');
const output=process.env.FISCAL_PDF_QA_DIR||'/tmp/fiscal-pdf-qa';fs.mkdirSync(output,{recursive:true});
(async()=>{
 const pdf=sourceLoader()('src/lib/fiscal-pdf.ts');
 const documents=Array.from({length:34},(_,i)=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,localNumber:`001-${i}`,officialNumber:`ox123/${i+1}/2026/enu`,date:new Date('2026-10-28T12:00Z'),documentType:i===33?'OFFICE_STORNO':'INVOICE',channel:'OFFICE',register:'Kancelarija',buyer:'Željko Đuranović — čćšžđ i vrlo dugačak naziv kupca za provjeru preloma redova',buyerTaxNumber:'00123456',iic:'E64475783C24DAF61E645A5DF46DB217',jikr:`3490fc6f-039c-436a-8c2b-${String(i).padStart(12,'0')}`,base:i===33?-15000n:15000n,vat:i===33?-3150n:3150n,gross:i===33?-18150n:18150n,lines:[{code:'001',name:'Računovodstvene usluge <script>alert(1)</script>',unit:'kom',quantity:1000n,base:i===33?-15000n:15000n,vat:i===33?-3150n:3150n,gross:i===33?-18150n:18150n}]}));
 const report={filters:{environment:'Test',periodFrom:'2026-10-01',periodTo:'2026-10-31',salesChannel:'',registerId:'',buyer:''},totals:{ordinaryCount:33,correctionCount:1,salesGross:598950n,correctionsGross:-18150n,base:480000n,vat:100800n,gross:580800n},documents,taxes:[{name:'PDV 21%',rate:'21',base:480000n,vat:100800n,gross:580800n}]};
 const reportHtml=pdf.fiscalReportHtml(report,{naziv:'Summa — PDF provjera čćšžđ',pib:'00112233'},new Date('2026-11-20T12:00Z'),'zurnal');assert(!reportHtml.includes('<script>alert'));
 const bytes=await pdf.htmlPdf(reportHtml);assert.equal(bytes.subarray(0,5).toString(),'%PDF-');fs.writeFileSync(path.join(output,'izvjestaj.pdf'),bytes);
 const {officePdfFixture}=require('../tests/helpers/office-pdf.cjs');
 for(const [name,count] of [['faktura',1],['duga',64]]){
   const {local,remote}=officePdfFixture(count);
   const invoice=sourceLoader({'./fiscal-admin-api':{fiscalAdminApi:{getInvoice:async()=>({data:remote})}}})('src/lib/fiscal-invoice-pdf.ts');
   const file=await invoice.fiscalInvoicePdf(local,{id:'test',name:'test'});
   fs.writeFileSync(path.join(output,name+'.pdf'),file.bytes);
 }
 const canvas=require('@napi-rs/canvas');global.DOMMatrix=canvas.DOMMatrix;global.ImageData=canvas.ImageData;global.Path2D=canvas.Path2D;
 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
 for(const filename of ['izvjestaj','faktura','duga']){
   const doc=await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(path.join(output,filename+'.pdf'))),useSystemFonts:true}).promise;
   assert(doc.numPages>=1);console.log(filename,doc.numPages,'pages');
   for(const n of [...new Set([1,Math.min(2,doc.numPages),doc.numPages])]){const page=await doc.getPage(n),viewport=page.getViewport({scale:1.25});const image=canvas.createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));await page.render({canvasContext:image.getContext('2d'),viewport,canvas:image}).promise;fs.writeFileSync(path.join(output,`${filename}-${n}.png`),image.toBuffer('image/png'));}
   if(filename!=='izvjestaj'){
     const firstPage=await doc.getPage(1),size=firstPage.getViewport({scale:1});
     assert(size.width<size.height);
     if(filename==='faktura')assert.equal(doc.numPages,1);
     else assert(doc.numPages>1);
     const text=[];
     for(let i=1;i<=doc.numPages;i++)text.push((await (await doc.getPage(i)).getTextContent()).items.map(x=>x.str).join(' '));
     assert.equal((text.join(' ').match(/000003/g)||[]).length,filename==='duga'?64:1);
     assert(text.some(t=>t.includes('JIKR:')&&t.includes('IKOF:')));
   }
   const first=await (await doc.getPage(1)).getTextContent();assert(first.items.some(x=>x.str?.includes(filename==='izvjestaj'?'Sažetak':'IZLAZNA FAKTURA')));await doc.cleanup();
 }
 console.log('Actual PDF generation and PDF.js rasterization PASS:',output);
})().catch(e=>{console.error(e);process.exitCode=1;});
