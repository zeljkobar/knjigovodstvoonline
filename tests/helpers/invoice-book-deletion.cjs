/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const { renderToStaticMarkup } = require('react-dom/server');
const { sourceLoader, transactionProxy } = require('./source-loader.cjs');

// Uses the real posting, permissions, preview and deletion actions inside the caller's rollback fixture.
module.exports = async function checkBookDeletion({
  tx, scope, load, makeBook, makeEntry, admin, worker, setUser, form, response, period
}) {
  const { previewBookDeletion, deleteInvoiceBook } = load('src/app/agencija/racuni/book-deletion-actions.ts');
  const { postInvoiceBook } = load('src/app/agencija/racuni/actions.ts');
  const { postJournal } = load('src/app/agencija/nalozi/actions.ts');
  const pdv = load('src/lib/pdv-service.ts');
  const vat = () => pdv.calculatePdvReturn({ agencijaId: scope.agencija_id, firmaId: scope.firma_id,
    poslovnaGodinaId: scope.poslovna_godina_id, godina: 2026, mjesec: 6 });
  const failing = sourceLoader({
    '@/lib/prisma': { prisma: transactionProxy(tx) },
    '@/lib/auth': { isDirectFiscalTenantUser: () => false },
    '@/lib/audit': { auditLogInTransaction: async (db, event) => {
      if (event.akcija === 'delete_book') throw Error('AUDIT_FAIL');
      await load('src/lib/audit.ts').auditLogInTransaction(db, event);
    } }
  })('src/lib/invoice-book-deletion.ts');
  for (const kind of ['KIF', 'KUF']) {
    const sales = kind === 'KIF', key = kind.toLowerCase();
    const books = tx[key + 'Book'], entries = tx[key + 'Entry'];
    const create = () => makeBook(kind);
    const book = await create();
    const number = book['internal_' + key + '_number'];
    const preview = () => previewBookDeletion(kind, book.id);
    const confirm = (revision, extra = {}) => deleteInvoiceBook(kind, book.id,
      form({ revision, reason: 'Pogrešan unos', confirmed: 'yes', ...extra }));
    const post = id => response(postInvoiceBook, { dokument_tip: kind, book_id: id });
    const draw = async () => renderToStaticMarkup(await load('src/app/agencija/racuni/pregled-' + key + '/page.tsx')
      .default({ searchParams: Promise.resolve({}) }));
    const first = await makeEntry(kind, book);
    const second = await makeEntry(kind, book, 200, 42);
    await post(book.id);
    const jid = (await entries.findUniqueOrThrow({ where: { id: first.id } })).journal_id;
    const journal = () => tx.nalog.findUniqueOrThrow({ where: { id: jid } });
    assert.equal((await preview()).preview.journal.status, 'DRAFT');
    assert.match(await response(postJournal, { nalog_id: jid }), /nalog_proknjizen/);
    assert.ok((await draw()).includes('Obriši knjigu ' + number));
    const { preview: initial } = await preview();
    assert.equal(initial.number, number);
    assert.equal(initial.count, 2);
    assert.equal(initial.gross, '36300');
    assert.deepEqual(initial.journal, { code: (await journal()).sifra, status: 'POSTED', lines: 6 });
    assert.match((await confirm(initial.revision, { confirmed: 'no' })).error, /Potvrdite/);
    assert.match((await confirm(initial.revision, { reason: ' ' })).error, /Potvrdite/);
    setUser(worker);
    assert.match((await confirm(initial.revision)).error, /pravo brisanja knjige/);
    await tx.korisnikPravo.create({ data: { korisnik_id: worker.id, agencija_id: scope.agencija_id, firma_id: scope.firma_id,
      modul: sales ? 'izlazni_racuni' : 'ulazni_racuni', akcija: 'delete', dozvoljeno: true } });
    assert.match((await confirm(initial.revision)).error, /pravo brisanja u modulu Nalozi/);
    setUser(admin);
    await tx.poslovnaGodina.update({ where: { id: scope.poslovna_godina_id }, data: { zakljucena: true } });
    assert.match((await confirm(initial.revision)).error, /godina je zaključana/);
    await tx.poslovnaGodina.update({ where: { id: scope.poslovna_godina_id }, data: { zakljucena: false } });
    await tx.pdvPeriod.update({ where: { id: period.id }, data: { status: 'LOCKED' } });
    assert.match((await confirm(initial.revision)).error, /PDV period/);
    await tx.pdvPeriod.update({ where: { id: period.id }, data: { status: 'OPEN' } });
    const edit = data => entries.update({ where: { id: second.id }, data });
    await edit({ payment_status: 'PARTIALLY_PAID' });
    assert.match((await confirm(initial.revision)).error, /plaćanje/);
    await edit({ payment_status: 'UNPAID', source_type: sales ? 'POS_KIF_BATCH' : 'CALCULATION' });
    assert.match((await preview()).error, /iz drugog dokumenta/);
    await edit({ source_type: second.source_type });
    const other = await create();
    const foreign = await makeEntry(kind, other, 10, 2.1);
    await entries.update({ where: { id: foreign.id }, data: { journal_id: jid, posting_status: 'POSTED' } });
    assert.match((await preview()).error, /drugom knjigom/);
    await entries.update({ where: { id: foreign.id }, data: { journal_id: null, posting_status: 'UNPOSTED' } });
    const [a,b] = await tx.stavkaNaloga.findMany({ where: { nalog_id: jid }, orderBy: { redni_broj: 'asc' } });
    const carry = await tx.prenosOtvorenihStavki.create({ data: { ...scope, nalog_id: (await tx.nalog.findFirstOrThrow({
      where: { ...scope, id: { not: jid } } })).id, izvorna_stavka_id: a.id } });
    assert.match((await preview()).error, /početno stanje/);
    await tx.prenosOtvorenihStavki.delete({ where: { id: carry.id } });
    const closure = await tx.zatvaranjeStavki.create({ data: { ...scope, duguje_stavka_id: a.id, potrazuje_stavka_id: b.id,
      iznos: '1', datum: book[key + '_date'], nacin: 'MANUAL', created_by: admin.id } });
    assert.equal((await preview()).preview.settlementCount, 1);
    assert.match((await confirm(initial.revision)).error, /izmijenjeni/);
    await tx.zatvaranjeStavki.update({ where: { id: closure.id }, data: { is_deleted: true } });
    const field = key + '_entry_id';
    await tx.stavkaNaloga.update({ where: { id: a.id }, data: { [field]: foreign.id } });
    assert.match((await preview()).error, /ne pripadaju/);
    await tx.stavkaNaloga.update({ where: { id: a.id }, data: { [field]: first.id } });
    const beforeAdd = (await preview()).preview;
    const third = await makeEntry(kind, book); // partially posted book
    assert.match((await confirm(beforeAdd.revision)).error, /izmijenjeni/);
    const beforeChange = (await preview()).preview;
    await tx.stavkaNaloga.update({ where: { id: a.id }, data: { opis: 'izmjena' } });
    assert.match((await confirm(beforeChange.revision)).error, /izmijenjeni/);
    // Old books have a reliable journal header even without per-entry links.
    if (sales) await tx.stavkaNaloga.updateMany({ where: { nalog_id: jid }, data: { [field]: null } });
    const payment = await require('./book-payment.cjs')(tx,load,scope,admin,
      await entries.findUniqueOrThrow({where:{id:first.id}}),sales?810001:810002);
    const siblingBook = await create();
    const sibling = await makeEntry(kind,siblingBook);
    await post(siblingBook.id);
    const siblingId = (await entries.findUniqueOrThrow({where:{id:sibling.id}})).journal_id;
    assert.match(await response(postJournal,{nalog_id:siblingId}),/nalog_proknjizen/);
    const siblingItem = await tx.stavkaNaloga.findFirstOrThrow({where:{nalog_id:siblingId,komitent_id:{not:null},
      firma_konto:{analitika_obavezna:true}}});
    const split = await payment.allocate(sibling.id,4);
    await payment.link(siblingItem.id,4,'LEGACY_BANK',split.id);
    assert.equal((await entries.findUniqueOrThrow({where:{id:first.id}})).payment_status,'PAID');
    const beforeAllocation = (await preview()).preview;
    assert.equal(beforeAllocation.settlementCount,3);
    assert.equal(beforeAllocation.allocationCount,1);
    const legacy = await payment.allocate(second.id,5);
    assert.match((await confirm(beforeAllocation.revision)).error,/izmijenjeni/);
    const { preview: current } = await preview();
    assert.equal(current.settlementCount,3);
    assert.equal(current.allocationCount,2);
    await tx.$executeRawUnsafe('SAVEPOINT no_bank_access');
    for (const akcija of ['view','update','delete']) await tx.korisnikPravo.create({data:{korisnik_id:worker.id,
      agencija_id:scope.agencija_id,firma_id:scope.firma_id,modul:'nalozi',akcija,dozvoljeno:true}});
    setUser(worker);
    assert.match((await confirm(current.revision)).error,/izmjene izvoda/);
    setUser(admin);
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT no_bank_access');
    const allocationCount = () => tx.bankStatementLineAllocation.count({where:{id:{in:[legacy.id,payment.allocation.id]}}});
    await tx.$executeRawUnsafe('SAVEPOINT different_link');
    await tx.zatvaranjeStavki.update({where:{id:payment.originalEdges[0].id},data:{iznos:'0.12'}});
    assert.match((await confirm(current.revision)).error,/izmijenjeni/);
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT different_link');
    assert.equal(current.count, 3);
    assert.equal(current.gross, '48400');
    await assert.rejects(() => transactionProxy(tx).$transaction(t => failing.processBookDeletion(t, {
      kind, scope, bookId: book.id, user: admin
    }, { revision: current.revision, reason: 'Test' })), /AUDIT_FAIL/);
    assert.equal((await journal()).status, 'POSTED');
    assert.equal(await entries.count({ where: { [key + '_book_id']: book.id, is_deleted: false } }), 3);
    assert.deepEqual(await payment.edges(),payment.originalEdges);
    assert.equal(await allocationCount(),2);
    assert.deepEqual(await payment.read(),payment.original);
    assert.equal(await tx.auditLog.count({where:{akcija:'ponisti_zatvaranje_brisanje_knjige',
      entitet_id:{in:payment.originalEdges.map(e=>e.id)}}}),0);
    const beforeVat = await vat();
    assert.deepEqual(await confirm(current.revision), { success: true });
    assert.equal((await journal()).status, 'DELETED');
    assert.deepEqual(await payment.read(),payment.original);
    assert.equal(await allocationCount(),0);
    assert.equal(Math.abs(await payment.remaining()),12600);
    assert.deepEqual(await tx.bankStatementLineAllocation.findUnique({where:{id:split.id}}),split);
    assert.equal((await tx.zatvaranjeStavki.findUniqueOrThrow({where:{izvor_ref:split.id}})).is_deleted,false);
    const cancelled = await payment.edges();
    assert.equal(cancelled.length,3);
    assert.ok(cancelled.every(e=>e.is_deleted && e.deleted_by===admin.id && e.deleted_at &&
      e.ponisteno_datum.getTime()===e.datum.getTime()));
    assert.equal(await tx.auditLog.count({where:{akcija:'ponisti_zatvaranje_brisanje_knjige',
      entitet_id:{in:cancelled.map(e=>e.id)}}}),3);
    assert.equal((await journal()).is_deleted, true);
    assert.equal(await tx.stavkaNaloga.count({ where: { nalog_id: jid, nalog: { status: 'POSTED', is_deleted: false } } }), 0);
    assert.equal(await entries.count({ where: { id: { in: [first.id,second.id,third.id] }, is_deleted: true } }), 3);
    assert.equal((await books.findUniqueOrThrow({ where: { id: book.id } })).is_deleted, true);
    assert.equal((await entries.findUniqueOrThrow({ where: { id: foreign.id } })).is_deleted, false);
    assert.ok(!(await draw()).includes('Obriši knjigu ' + number + '"'));
    const vatField = sales ? 'totalOutput' : 'totalInput';
    assert.equal(Math.round((beforeVat.totals[vatField] - (await vat()).totals[vatField]) * 100), 8400);
    assert.match((await confirm(current.revision)).error, /nije dostupna/);
    const log = await tx.auditLog.findMany({ where: { entitet_id: book.id, akcija: 'delete_book' } });
    assert.equal(log.length, 1);
    assert.equal(log[0].stara_vrijednost.journal.stavke.length, 6);
    assert.equal(log[0].nova_vrijednost.reason, 'Pogrešan unos');
    assert.deepEqual(log[0].nova_vrijednost.cancelledSettlements,cancelled.map(e=>e.id));
    assert.deepEqual(log[0].nova_vrijednost.releasedAllocations,[legacy.id,payment.allocation.id].sort());
    const draft = await create();
    const pending = await makeEntry(kind, draft);
    const remove = async id => deleteInvoiceBook(kind, id, form({ confirmed: 'yes', reason: 'Test',
      revision: (await previewBookDeletion(kind,id)).preview.revision }));
    assert.deepEqual(await remove(draft.id), { success: true });
    assert.equal(await books.count({ where: { id: draft.id } }), 0);
    assert.equal(await entries.count({ where: { id: pending.id } }), 0);
    await post(other.id);
    const draftId = (await entries.findUniqueOrThrow({ where: { id: foreign.id } })).journal_id;
    assert.deepEqual(await remove(other.id), { success: true });
    assert.equal((await tx.nalog.findUniqueOrThrow({ where: { id: draftId } })).is_deleted, true);
    console.log('PASS '+kind+' whole book: preview, permissions, locks, settlement, carry, ownership, stale forms, audit rollback, partial posting, PDV, draft and duplicate submit');
  }
};
