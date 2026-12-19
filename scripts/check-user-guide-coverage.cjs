/* eslint-disable @typescript-eslint/no-require-imports -- Repository CLI uses CommonJS. */
// This checks a reviewed snapshot; a new or changed screen must be reviewed, not auto-approved.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const audit = require('../upustva/plan/pokrivenost.json');
const inventory = require('../upustva/plan/evidencija.json');
const guides = new Map(inventory.cjeline.flatMap(c => c.items).map(g => [g.oznaka, g]));
const failures = [];
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name).split(path.sep).join('/')]); }
const pages = walk('src/app').filter(f => f.endsWith('/page.tsx'));
const reviewed = new Map(audit.rute.map(r => [r.source, r]));
for (const f of pages) if (!reviewed.has(f)) failures.push('Novi ekran bez pregleda: '+f);
for (const row of audit.rute) {
  if (!pages.includes(row.source)) failures.push('Ruta je uklonjena: '+row.source);
  if (!row.guides.length || !row.review) failures.push('Nedovršen pregled: '+row.route);
  for (const code of row.guides) {
    const guide = guides.get(code);
    if (!guide || guide.status !== 'Završeno') { failures.push('Uputstvo nije završeno: '+code); continue; }
    const html = fs.readFileSync(guide.pdf.replace(/\.pdf$/, '.html'), 'utf8');
    if (!html.includes('data-coverage-review="'+audit.datum+'"') || !html.includes(row.route.replaceAll('&','&amp;'))) failures.push(code+' nema povezani ekran '+row.route);
  }
}
for (const [file, hash] of Object.entries(audit.izvori)) {
  if (!fs.existsSync(file) || createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== hash) failures.push('Promijenjen izvor — provjeriti dopunu: '+file);
}
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log(`Pokrivenost: ${pages.length} ruta / ${guides.size} uputstava / ${Object.keys(audit.izvori).length} provjerenih izvora.`);
