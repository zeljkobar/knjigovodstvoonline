"""Build the documentation audit report from the reviewed route snapshot."""
from pathlib import Path
import json,html
from datetime import date
B=Path(__file__).resolve().parent
A=json.loads((B/'pokrivenost.json').read_text());M=json.loads((B/'dopune-manifest.json').read_text());I=json.loads((B/'evidencija.json').read_text());C=json.loads((B/'posebne-situacije.json').read_text())
G={g['oznaka']:g for c in I['cjeline'] for g in c['items']};e=lambda x:html.escape(str(x));P=[]
review_date=date.fromisoformat(A['datum']).strftime('%d.%m.%Y.')
def guide_link(g):
 code=e(g['oznaka'])
 if g.get('pristup'):return code
 return f'<a href="../../{e(g["pdf"])}">{code}</a>'
def page(title,lead,body):P.append((title,lead,body))
def rows(data,cols):return '<table><thead><tr>'+''.join('<th>'+e(c)+'</th>' for c in cols)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+str(c)+'</td>' for c in r)+'</tr>' for r in data)+'</tbody></table>'
summary=f'<div class="metrics"><div><b>{len(A["rute"])}</b>ruta stranica</div><div><b>{len(G)}</b>dopunjenih uputstava</div><div><b>{A["broj_tema"]}</b>posebnih situacija</div><div><b>{sum(m["added_pages"] for m in M)}</b>novih stranica</div></div>'
summary+='<h2>Šta je provjereno i dopunjeno</h2><p>Svaka postojeća page.tsx ruta ima vezu sa najmanje jednim uputstvom. Uključeni su detalji sa dinamičkim ID-jem, štampa, preusmjeravanja, poznate poruke i pripremljeni ulazi bez poslovnog postupka.</p><p>Dopune obuhvataju uslove pristupa, zaključavanja, duplikate, djelimičan uvoz, zastarjele preglede, prekid veze, vezane dokumente, ispravke i poznate granice podrške.</p>'
summary+='<h2>Obuhvat provjere</h2><p>'+e(A['metoda'])+'</p><p>Ovo je dokumentacioni pregled aktuelnog koda. Ne tvrdi da je izvršena svaka kombinacija podataka, prava ili odgovora banke, OneDrive-a, IRMS-a i fiskalnog servisa.</p>'
summary+='<h2>Kako naći dopunu</h2><p>Na kraju svakog uputstva nalaze se Posebne situacije, povezani ekrani i relevantne poruke sa nastavkom rada. PDF i HTML su obnovljeni; lokalna Pomoć koristi iste fajlove.</p><p><a href="Plan_korisnickih_uputstava.pdf">Otvori zbirni plan sa vezama svih uputstava</a></p>'
page('Pregled pokrivenosti uputstava','Revizija · '+review_date+' · Aktuelne rute i poznati posebni slučajevi',summary)
for offset in range(0,len(M),4):
 body=''
 for m in M[offset:offset+4]:
  g=G[m['code']];topics='; '.join(c['situacija'] for c in C[m['code']]);body+=f'<article><h2><a href="../../{e(g["pdf"])}">{e(m["code"])} — {e(g["naziv"])}</a></h2><p>{e(topics)}.</p><small>{m["routes"]} povezanih ruta · {m["messages"]} relevantnih poruka · {m["old_pages"]} → {m["total_pages"]} stranica</small></article>'
 page('Šta je dopunjeno',f'Uputstva {M[offset]["code"]}–{M[min(offset+3,len(M)-1)]["code"]}. Veze otvaraju javne PDF-ove. Privatni vodiči su u programu.',body)
for offset in range(0,len(A['rute']),11):
 data=[]
 for r in A['rute'][offset:offset+11]:
  typ='Pripremljen ulaz' if r['placeholder'] else r['kind'];target=(' → '+', '.join(r['redirects'])) if r['redirects'] else ''
  data.append([f'<span class="path">{e(r["route"])}</span>',e(typ+target),e(', '.join(r['guides']))])
 page('Ekran → uputstvo',f'Rute {offset+1}–{min(offset+11,len(A["rute"]))} od {len(A["rute"])}. Obrasci [id]/[tip] obuhvataju detalj ili podržani prikaz.',rows(data,['Ruta','Vrsta / odredište','Uputstvo']))
for offset in range(0,len(A['sljedeci_korak_implementacija']),4):
 body=''.join(f'<article><h2 class="path">{e(t["ruta"])}</h2><p>{e(t["obuhvat"])}</p><small>Status: zapamćeno za naredni korak; sada nije implementirano.</small></article>' for t in A['sljedeci_korak_implementacija'][offset:offset+4]);body+='<p class="note">Za konkretne postojeće rute ne praviti paralelne module. Pripremljeni ulaz u navigaciji i neimplementirana poslovna funkcija nijesu isto. Obuhvat je sačuvan i u NEXT_STEPS.md i Notion evidenciji.</p>'
 page('Naredni korak implementacije','Ove funkcije čekaju razvoj ili provjeru.',body)
body=f'<p>Pregled veže {len(A["rute"])} ruta, {len(G)} uputstava i {len(A["izvori"])} izvora interfejsa/validacija. Zapis pokrivenost.json sadrži rute, poruke, izvore i verziju pregleda; posebne-situacije.json čuva uredničke dopune.</p><h2>Poslije promjene programa</h2><ol><li>Pokrenuti npm run docs:check-coverage.</li><li>Pregledati nove/promijenjene ekrane i uslove; dopuniti postojeće uputstvo.</li><li>Obnoviti HTML/PDF i provjeriti svaku promijenjenu stranicu.</li><li>Ažurirati snimak pokrivenosti tek poslije pregleda, pa lokalni plan i Notion.</li></ol><p>Provjera detektuje novu/uklonjenu rutu, promijenjen poznati izvor i nepovezano uputstvo. Ne odobrava promjene automatski i ne zamjenjuje stručni pregled sadržaja.</p><h2>Poznate granice</h2><p>Dinamične server/API poruke mogu imati dodatne podatke ili se promijeniti. Za neočekivan ishod sačuvati tačnu poruku i ID dokumenta. Dokumentacija se dopunjava kada se pojavi novi stvarni slučaj.</p>'
page('Održavanje pokrivenosti','Pregled je vezan za ovu verziju izvora, a ne trajna garancija za buduće promjene.',body)
css='''@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:13px Arial;color:#18334c;background:#e5edf3}.page{width:210mm;height:297mm;position:relative;padding:17mm 17mm 18mm;background:white;break-after:page}.page:last-child{break-after:auto}.brand{font-size:9px;font-weight:700;letter-spacing:.6px;border-bottom:2px solid #dce9f3;padding-bottom:12px;color:#456e92}h1{font-size:27px;color:#123f67;margin:22px 0 10px}h2{font-size:15px;color:#194d76;margin:15px 0 8px}.lead{font-size:12px;color:#587188;margin-bottom:18px;line-height:1.5}p,li{font-size:12px;line-height:1.6;margin:0 0 10px}article{margin:0 0 16px;padding:0 0 13px;border-bottom:1px solid #dae5ed}article h2{margin-top:0}small{font-size:10px;color:#52728d}.path{font-size:10px;overflow-wrap:anywhere}a{color:#155d98;text-decoration:none}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0}.metrics div{background:#edf4fa;padding:13px;border-radius:5px;font-size:10px}.metrics b{display:block;font-size:30px;color:#164e78;margin-bottom:6px}.note{background:#eff7f6;padding:12px;border-left:3px solid #269b91}table{width:100%;border-collapse:collapse;font-size:10px;line-height:1.5;table-layout:fixed}td,th{text-align:left;vertical-align:top;padding:9px 7px;border-bottom:1px solid #dce5ed;overflow-wrap:anywhere}th{background:#edf3f8}th:first-child{width:48%}th:nth-child(2){width:29%}footer{position:absolute;bottom:11mm;left:17mm;right:17mm;border-top:1px solid #dce5ed;padding-top:9px;display:flex;justify-content:space-between;font-size:8px;color:#658099}@media screen{.page{margin:18px auto;box-shadow:0 3px 14px #aab4bf}}'''
htmlout='<!doctype html><html lang="sr-Latn"><meta charset="utf-8"><title>Pregled pokrivenosti uputstava</title><style>'+css+'</style><body>'
for n,(t,l,b) in enumerate(P,1):htmlout+=f'<section class="page"><div class="brand">SUMMA SUMMARUM / PREGLED DOKUMENTACIJE</div><h1>{e(t)}</h1><p class="lead">{e(l)}</p><div class="report-content">{b}</div><footer><span>Pregled · {review_date} · Dokumentacija, ne status implementacije</span><b>{n} / {len(P)}</b></footer></section>'
(B/'Pregled_pokrivenosti_uputstava.html').write_text(htmlout+'</body></html>');print('Pregled HTML:',len(P),'stranica')
