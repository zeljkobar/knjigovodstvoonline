/* eslint-disable @typescript-eslint/no-require-imports -- Independent policy fixtures. */
const test=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const policy=sourceLoader()('src/lib/mail-document-policy.ts');
const attachment=(filename,extra={})=>({index:0,filename,content:Buffer.from('synthetic'),contentType:'application/pdf',...extra});
test('company documents are restricted to its folder, without broad INBOX or bank-message filters',()=>{
 const c=policy.documentMailConfig({folder:'INBOX/Company',includeInbox:true,includeSubfolders:true,rules:[{sender:'bank@example.com',subject:'izvod',attachment:'izvod'}]});
 assert.equal(c.includeInbox,false);assert.deepEqual(c.rules,[]);assert.equal(c.includeSubfolders,true);
 assert.throws(()=>policy.documentMailConfig({...c,folder:'INBOX'}));assert.throws(()=>policy.documentMailConfig({...c,folder:null}));
});
test('mixed email classifies per attachment and reserves explicit/recognized statements',async()=>{
 const meta={senders:['bank@example.com'],subject:'Documents'},rules=[{sender:'bank@example.com',subject:'',attachment:'IZVOD'}];
 const bank=attachment('izvod_1.pdf',policy.attachmentRuleFlags(rules,meta,'izvod_1.pdf'));
 const invoice=attachment('racun.pdf',policy.attachmentRuleFlags(rules,meta,'racun.pdf'));
 assert.equal(await policy.classifyMailAttachment(bank,async()=>false),'BANK');
 assert.equal(await policy.classifyMailAttachment(invoice,async()=>false),'DOCUMENT');
 assert.equal(await policy.classifyMailAttachment(attachment('supplier_statement.pdf'),async()=>false),'DOCUMENT');
 assert.equal(await policy.classifyMailAttachment(attachment('unknown.pdf'),async()=>true),'BANK');
 assert.equal(await policy.classifyMailAttachment(attachment('outside-bank-rule.pdf',{matchesRules:false}),async()=>true),'DOCUMENT');
});
test('Excel, CSV, Word and camera photos are documents; signatures and executables are ignored',async()=>{
 for(const name of ['kartica.xlsx','kartica.xls','pregled.csv','ugovor.docx','ugovor.doc','napomena.txt','slika.jpg','scan.tiff','podaci.xml','izvjestaj.ods','opis.odt'])assert.equal(await policy.classifyMailAttachment(attachment(name),async()=>false),'DOCUMENT',name);
 assert.equal(await policy.classifyMailAttachment(attachment('logo.png',{inline:true,contentType:'image/png'}),async()=>false),'IGNORE');
 assert.equal(await policy.classifyMailAttachment(attachment('virus.exe'),async()=>false),'IGNORE');
 assert.equal(await policy.classifyMailAttachment(attachment('empty.pdf',{content:Buffer.alloc(0)}),async()=>false),'IGNORE');
});
test('stable attachment identity survives mail moves, separates tenants and content changes',()=>{
 const a=attachment('racun.pdf'),key=policy.incomingMailKey('firm','account','folder-uid','<message>',a);
 assert.equal(key,policy.incomingMailKey('firm','account','moved-uid','<message>',a));
 assert.notEqual(key,policy.incomingMailKey('other','account','folder-uid','<message>',a));
 assert.notEqual(key,policy.incomingMailKey('firm','other','folder-uid','<message>',a));
 assert.notEqual(key,policy.incomingMailKey('firm','account','folder-uid','<message>',{...a,content:Buffer.from('changed')}));
 assert.notEqual(policy.incomingMailKey('firm','account','uid-one',null,a),policy.incomingMailKey('firm','account','uid-two',null,a));
});
test('received year uses Podgorica date rather than invoice filename or machine timezone',()=>{
 assert.equal(policy.mailReceivedDay('2026-12-31T23:30:00Z'),'2027-01-01');
 assert.equal(policy.mailReceivedDay('2026-12-31T20:30:00Z'),'2026-12-31');assert.throws(()=>policy.mailReceivedDay('invalid'));
});
test('overlapping company mail folders cannot share automatic receipt',()=>{
 assert.equal(policy.mailFoldersOverlap({folder:'Firme/A',includeSubfolders:true},{folder:'Firme/A/2026',includeSubfolders:false}),true);
 assert.equal(policy.mailFoldersOverlap({folder:'Firme.A',includeSubfolders:true},{folder:'Firme.A.2026',includeSubfolders:false}),true);
 assert.equal(policy.mailFoldersOverlap({folder:'Firme/A',includeSubfolders:false},{folder:'Firme/B',includeSubfolders:true}),false);
});

test('real MIME reader applies statement rules to each attachment, and document reading stays read-only',async()=>{
 const source=Buffer.from('From: Bank <bank@example.com>\r\nTo: qa@example.com\r\nSubject: Documents\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="qa"\r\n\r\n--qa\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="izvod.pdf"\r\n\r\nBANK\r\n--qa\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="racun.pdf"\r\n\r\nINVOICE\r\n--qa--\r\n');
 const opened=[];
 class Client {
  on(){} async connect(){} async logout(){} close(){}
  async list(){return[{path:'Company',delimiter:'/',flags:new Set()},{path:'INBOX',delimiter:'/',flags:new Set()}];}
  async mailboxOpen(folder,options){opened.push(folder);assert.equal(folder,'Company');assert.equal(options.readOnly,true);return{readOnly:true,uidValidity:42n,exists:1};}
  async fetchOne(uid,options){assert.equal(uid,1);return options.source?{source}:{size:source.length,envelope:{subject:'Documents',from:[{address:'bank@example.com'}]},bodyStructure:{childNodes:[{dispositionParameters:{filename:'izvod.pdf'}},{dispositionParameters:{filename:'racun.pdf'}}]}};}
 }
 const reader=sourceLoader({'imapflow':{ImapFlow:Client},'@/lib/mail-accounts':{mailAccountOptions:async()=>({}),MailAccountError:class extends Error{}}})('src/lib/imap-mail.ts');
 const config={agencyId:'agency',mailAccountId:'account',firmaId:'firm',folder:'Company',includeSubfolders:false,includeInbox:true,rules:[{sender:'bank@example.com',subject:'',attachment:'izvod'}]};
 const bank=await reader.getMailImportAttachments(1,'42','Company',config);
 assert.equal(bank[0].matchesRules,true);assert.equal(bank[1].matchesRules,false);
 const docs=await reader.getMailDocumentMessage(1,'42','Company',policy.documentMailConfig(config));assert.equal(docs.attachments.length,2);assert.deepEqual(opened,['Company','Company']);
});
