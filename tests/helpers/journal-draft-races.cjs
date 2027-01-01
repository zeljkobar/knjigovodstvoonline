/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL integration tests. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { sourceLoader } = require("./source-loader.cjs");

// Never rely on a delay to order competing requests. Observe the waiting connection
// from the transaction holding the lock, then let that transaction commit.
async function waitForWriter(tx) {
  for (let tries = 0; tries < 200; tries++) {
    const [row] = await tx.$queryRaw`SELECT EXISTS(SELECT 1 FROM pg_stat_activity
      WHERE datname=current_database() AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`;
    if (row.waiting) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw Error("No concurrent write observed");
}

exports.checkDraftRaces = async function checkDraftRaces({ db, mocks, load, user, scope, partner, makeJournal }) {
  const path = "src/app/agencija/nalozi/actions.ts";
  const actions = load(path);
  const audit = load("src/lib/audit.ts");
  const { postJournalInTransaction } = load("src/lib/post-journal.ts");
  const { agencija_id, firma_id, poslovna_godina_id } = scope;
  const year = { id: poslovna_godina_id };
  const read = id => db.nalog.findUnique({ where: { id }, include: { stavke: { orderBy: { redni_broj: "asc" } } } });
  const count = (id, akcija) => db.auditLog.count({ where: { entitet_id: id, akcija } });
  const writes = ["deleteJournal", "updateDraftJournalLines"];
  let number = 90;
  async function call(action, id, version = "", credit = "55") {
    const f = new FormData();
    f.set("nalog_id", id);
    f.set("verzija_naloga", version);
    for (const [code, d, p, buyer] of [["2010", "100", "", partner.id], ["6000", "", credit, ""]]) {
      f.append("konto_sifra", code);
      f.append("duguje", d);
      f.append("potrazuje", p);
      f.append("komitent_id", buyer);
    }
    return action(f).then(() => "NO_REDIRECT", e => {
      if (!e.message.startsWith("REDIRECT:")) return e.message;
      return new URL(e.message.slice(9), "http://localhost").searchParams.get("poruka");
    });
  }
  const withAudit = callback => sourceLoader({
    ...mocks, "@/lib/audit": { ...audit, auditLogInTransaction: callback }
  })(path);

  for (const name of writes) {
    const { id } = await makeJournal(number++);
    const before = await read(id);
    let pending;
    await db.$transaction(async tx => {
      assert.equal(await postJournalInTransaction(tx, user, { ...scope, id }, year.id), null);
      // Exercise the server guard even without a version field from the UI.
      pending = call(actions[name], id);
      await waitForWriter(tx);
    }, { timeout: 15000 });
    assert.equal(await pending, "nalog_greska", name);
    const posted = await read(id);
    assert.equal(posted.status, "POSTED");
    assert.deepEqual(posted.stavke, before.stavke);
    assert.equal(await count(id, "post"), 1);
    assert.equal(await count(id, "delete_draft"), 0);
    assert.equal(await count(id, "update_lines"), 0);
    console.log("PASS posting wins against", name, "with original lines and only one posting audit");
  }

  // Reverse the order. The audit hook pauses a real write just before commit.
  for (const name of writes) {
    const { id, updated_at } = await makeJournal(number++);
    const version = updated_at.toISOString();
    let pending;
    const first = withAudit(async (tx, ...args) => {
      await audit.auditLogInTransaction(tx, ...args);
      pending = call(actions.postJournal, id, version);
      await waitForWriter(tx);
    });
    const removing = name === "deleteJournal";
    assert.equal(await call(first[name], id, version), removing ? "nalog_obrisan" : "stavke_sacuvane");
    assert.equal(await pending, "nalog_greska");
    assert.equal(await count(id, "post"), 0);
    assert.equal(await count(id, removing ? "delete_draft" : "update_lines"), 1);
    if (removing) {
      assert.equal(await read(id), null);
      assert.equal(await db.stavkaNaloga.count({ where: { nalog_id: id } }), 0);
    } else {
      const draft = await read(id);
      assert.equal(draft.status, "DRAFT");
      assert.equal(await call(actions.postJournal, id), "nalog_nije_balansiran");
      for (const op of [...writes, "postJournal"]) {
        assert.equal(await call(actions[op], id, version), "nalog_promijenjen");
      }
      assert.deepEqual(await read(id), draft);
      assert.equal(await call(actions[name], id, draft.updated_at.toISOString(), "100"), "stavke_sacuvane");
      assert.equal(await call(actions.postJournal, id, (await read(id)).updated_at.toISOString()), "nalog_proknjizen");
      const posted = await read(id);
      assert.equal(posted.status, "POSTED");
      assert.deepEqual(posted.stavke.map(l => [l.duguje.toFixed(2), l.potrazuje.toFixed(2)]),
        [["100.00", "0.00"], ["0.00", "100.00"]]);
    }
    console.log("PASS", name, "wins against pending posting, stale state rejected");
  }

  const employee = await db.korisnik.create({ data: {
    agencija_id, rola: "korisnik_agencije", korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
  } });
  await db.korisnikFirma.create({ data: { korisnik_id: employee.id, firma_id } });
  const worker = sourceLoader({ ...mocks, "@/lib/auth": {
    ...mocks["@/lib/auth"], getCurrentUser: async () => employee, requireAnyRole: async () => employee
  } })(path);
  for (const name of writes) {
    const { id } = await makeJournal(number++);
    const original = await read(id);
    let injected = false;
    const broken = withAudit(async (tx, ...args) => {
      await audit.auditLogInTransaction(tx, ...args);
      injected = true;
      throw Error("AUDIT_FAILURE");
    });
    assert.equal(await call(broken[name], id), "nalog_greska");
    assert.ok(injected);
    assert.deepEqual(await read(id), original);
    assert.equal(await count(id, "delete_draft"), 0);
    assert.equal(await count(id, "update_lines"), 0);

    const grant = await db.korisnikPravo.create({ data: {
      agencija_id, firma_id, korisnik_id: employee.id, modul: "nalozi", akcija: name === "deleteJournal" ? "delete" : "update"
    } });
    for (const closing of [true, false]) {
      let pending;
      await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${year.id}::uuid FOR UPDATE`;
        pending = call(worker[name], id);
        await waitForWriter(tx);
        if (closing) await tx.poslovnaGodina.update({ where: year, data: { zakljucena: true } });
        else await tx.korisnikPravo.update({ where: { id: grant.id }, data: { dozvoljeno: false } });
      }, { timeout: 15000 });
      const locked = name === "deleteJournal" ? "nalog_greska" : "godina_zakljucena";
      assert.equal(await pending, closing ? locked : "prava");
      assert.deepEqual(await read(id), original);
      if (closing) await db.poslovnaGodina.update({ where: year, data: { zakljucena: false } });
    }
  }
  console.log("PASS rollback after final audit, year closure and permission revocation during both draft actions");

  const duplicate = await makeJournal(number++);
  const results = await Promise.all([1, 2].map(() => call(actions.deleteJournal, duplicate.id)));
  assert.deepEqual(results.sort(), ["nalog_greska", "nalog_obrisan"]);
  assert.equal(await count(duplicate.id, "delete_draft"), 1);
  console.log("PASS repeated deletion removes the draft exactly once");
};
