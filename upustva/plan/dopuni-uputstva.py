"""Append the reviewed screen/edge-case supplement; keep original embedded screenshots."""
from pathlib import Path
import json,re,html
ROOT=Path(__file__).resolve().parents[2];BASE=Path(__file__).resolve().parent
A=json.loads((BASE/'pokrivenost.json').read_text());C=json.loads((BASE/'posebne-situacije.json').read_text());I=json.loads((BASE/'evidencija.json').read_text())
from datetime import date
review_date=date.fromisoformat(A["datum"]).strftime("%d.%m.%Y.")
esc=lambda v:html.escape(str(v))
START='<!-- PREGLED_POKRIVENOSTI_START -->'
CSS='''<style id="coverage-style">.coverage-page{padding:17mm 17mm 18mm}.coverage-page h1{font-size:24px;max-width:100%;margin:18px 0 10px}.coverage-page .coverage-lead{font-size:12px;line-height:1.5;color:#516c83;margin:0 0 14px}.coverage-page .coverage-content{font-size:12px;line-height:1.5}.coverage-page article{margin:0 0 13px;padding:0 0 10px;border-bottom:1px solid #dce5ed}.coverage-page h2{font-size:14px;line-height:1.35;color:#12466d;margin:0 0 7px}.coverage-page p{margin:0 0 7px}.coverage-page .route{font-size:10px;overflow-wrap:anywhere;color:#486a88}.coverage-page .case-note{background:#edf7f7;border-left:3px solid #2b9294;padding:10px;font-size:11px}.coverage-page .message-code{font-size:9px;overflow-wrap:anywhere;color:#58738c}.coverage-page figure{margin:0 0 13px}.coverage-page figure img{max-height:220px;object-fit:contain;width:100%}.coverage-page figcaption{font-size:8px}.coverage-page footer{font-size:8px}.coverage-page[data-review-kind="poruke"] h2{font-size:12px}.coverage-page[data-review-kind="poruke"] article{margin-bottom:8px;padding-bottom:7px}</style>'''
IMAGES={'UP-001':['invite'],'UP-002':['statistics'],'UP-005':['replacement'],'UP-017':['warnings'],'UP-032':['deductions'],'UP-060':['backup','deploy'],'UP-050':['api-apps']}

def chunks(items,budget=2600,limit=7):
 out=[];cur=[];size=0
 for x in items:
  n=len(json.dumps(x,ensure_ascii=False))
  if cur and (len(cur)>=limit or size+n>budget):out.append(cur);cur=[];size=0
  cur.append(x);size+=n
 if cur:out.append(cur)
 return out

def advice(key,text):
 s=(key+' '+text).lower()
 if key=='knjizenje_nalog_zakljucan':return 'Provjerite status knjige i vezu naloga. Za nove neproknjižene račune dozvoljena je dopuna proknjiženog naloga kada su periodi otvoreni i ispunjeni uslovi knjiženja. Ako se poruka ponavlja, sačuvajte broj naloga i obratite se podršci.'
 if 'kvota' in s:return 'Administrator agencije provjerava raspoloživa mjesta i dodjelu izabranoj firmi, zatim tehničke postavke usluge.'
 if 'pretplat' in s or 'licenc' in s:return 'Provjerite koja usluga je istekla. Za izdati račun otvorite postojeći zapis i dovršite samo nedostajući korak nakon obnove.'
 if any(x in s for x in ['nije potvr','nejasan','nepoznat','veza je prekin','u_toku','u toku','već pokren','vec_potvrd','already_running']):return 'Provjerite isti zapis i njegov trenutni status/istoriju prije ponavljanja. Radnja možda već traje ili je završena; ne pravite zamjenski dokument.'
 if any(x in s for x in ['zaključ','zakljuc','locked']):return 'Provjerite godinu, mjesec i datum dokumenta. Ispravku radite kroz ovlašćeni postupak otvaranja perioda i pregled zavisnosti; ne mijenjajte datum radi zaobilaženja kontrole.'
 if re.search(r'\b(pravo|prava|pristup)\b',s) or 'authorized' in s or 'agencija_nedostaje' in s:return 'Provjerite korisnika, aktivnu firmu i dozvoljenu radnju. Potrebna prava ili ovlašćenje provjerava administrator; sam drugačiji URL ne daje pristup.'
 if any(x in s for x in ['dupli','duplik','postoji','zauzet','preklap']):return 'Pronađite postojeći zapis i uporedite identitet, period i veze. Nastavite taj zapis ili riješite stvarno preklapanje; ne mijenjajte broj/šifru samo radi novog unosa.'
 if any(x in s for x in ['zastar','promijen','istekao','expired','revizija']):return 'Ponovo otvorite aktuelni prikaz i pregledajte promijenjene podatke. Ako postoji priprema/pregled, napravite novi prije potvrde; provjerite i da prethodni upis već nije završen.'
 if any(x in s for x in ['lozink','pozivnic','token','kratka','nepoklapanje']):return 'Provjerite važeći link i tražene uslove unosa. Za isteklu ili iskorišćenu pozivnicu koristite ponovno slanje postojećem nalogu; ne kreirajte duplikat korisnika.'
 if any(x in s for x in ['limit','prevelik','previše','cooldown','sacek','saček']):return 'Poštujte prikazano ograničenje i vrijeme čekanja. Sužite izbor ili period kada je to ponuđeno; ne zaobilazite limit drugim nalogom.'
 if any(x in s for x in ['ključ','kljuc','smtp','sertifikat','server','api_unavailable']):return 'Provjerite odgovarajuća podešavanja i status servisa sa administratorom. Lozinku, ključ ili sertifikat ne šaljite u poruci greške; poslije popravke prvo provjerite prethodni ishod.'
 if any(x in s for x in ['konto','šema','sema','balans','analiti','knjizenje_pravila','smjer']):return 'Otvorite podešavanja baš tog modula i firme. Provjerite aktivna analitička konta, smjerove, vrstu naloga i partnera/jedinicu; zatim obnovite pregled i kontrolu ravnoteže.'
 if any(x in s for x in ['nije_nacrt','proknjižen','proknjizen','zavis','fiskalizovan','nije otvorena']):return 'Provjerite trenutni status i povezane dokumente. Za ispravku koristite dozvoljeno vraćanje u nacrt, završetak knjiženja ili storno iz izvornog modula.'
 if any(x in s for x in ['nevalid','neisprav','obavezn','iznos','količin','kolicin','datum','pdv','referenc','prazan','nema_stavki']):return 'Uporedite označena polja sa originalnim dokumentom i aktivnim šifarnicima. Ispravite navedeni podatak, ponovo pregledajte zbirove/period i sačuvajte.'
 if any(x in s for x in ['sačuvan','sacuvan','kreiran','dodato','dodat','uklonjen','obrisan','preuzet','uvezen','aktiviran','osvježen','osvjezen']):return 'Provjerite očekivani zapis i novi status u listi/detalju. Uvoz, čuvanje, knjiženje, slanje i podnošenje imaju odvojene rezultate; nastavite samo odgovarajući naredni korak.'
 return 'Pratite konkretan uslov iz poruke i posebne situacije ovog uputstva. Provjerite zapis prije ponavljanja; za nejasan ishod sačuvajte tačnu poruku i uključite podršku.'

manifest=[]
for section in I['cjeline']:
 for g in section['items']:
  if g['status'] != 'Završeno':continue
  code=g['oznaka'];p=ROOT/Path(g['pdf']).with_suffix('.html');original=p.read_text()
  cached={name:src for name,src in re.findall(r'<img data-audit-image="([^"]+)" src="([^"]+)"',original)}
  old=original.split(START)[0];old=re.sub(r'<style id="coverage-style">.*?</style>','',old,flags=re.S);old=re.sub(r'</body>\s*</html>\s*$','',old,flags=re.I)
  old_pages=len(re.findall(r'<section class="page(?: practice)?"',old));pages=[]
  def page(title,lead,content,kind):
   pages.append(f'<section class="page coverage-page" data-coverage-review="{A["datum"]}" data-guide="{code}" data-review-kind="{kind}"><div class="brand">SUMMA SUMMARUM / {code} / PREGLED EKRANA I POSEBNIH SITUACIJA</div><h1>{esc(title)}</h1><p class="coverage-lead">{esc(lead)}</p><div class="coverage-content">{content}</div><footer><span>{code} · Pregled · {review_date}</span><b>0 / 0</b></footer></section>')
  groups=chunks(C[code],2400,3 if code in IMAGES else 4)
  for n,group in enumerate(groups):
   image=''
   if n<len(IMAGES.get(code,[])):
    name=IMAGES[code][n];src=cached.get(name)
    if not src:raise RuntimeError('Missing reviewed demo image '+name)
    image=f'<figure><img data-audit-image="{name}" src="{src}"><figcaption>Postojeće komponente sa demonstracionim podacima; bez pokretanja poslovnih/serverskih radnji.</figcaption></figure>'
   body=image+''.join(f'<article><h2>{esc(x["situacija"])}</h2><p>{esc(x["postupak"])}</p></article>' for x in group)
   body+='<p class="case-note">Provjera: aktivna firma i godina, status zapisa, poruka o ishodu i povezani dokumenti moraju odgovarati namjeravanoj radnji.</p>'
   page('Posebne situacije'+(f' ({n+1}/{len(groups)})' if len(groups)>1 else ''),'Dopuna nakon pregleda ekrana i uslova u programu. Ograničenja su opisana prema trenutno dostupnom postupku.',body,'situacije')
  routes=[r for r in A['rute'] if code in r['guides']]
  for n,rs in enumerate(chunks([dict(route=r['route'],coverage=r['coverage'],redirects=r['redirects'],fallback_variants=r['fallback_variants'],help=r.get('help','')) for r in routes],2200,7)):
   body=''
   for r in rs:
    extra=((' Odredište: ' if r['coverage']=='Preusmjeravanje' else ' Uslovno odredište pri kontroli pristupa/konteksta: ')+', '.join(r['redirects'])) if r['redirects'] else ''
    if r.get('help'):extra=r['help']
    if r['fallback_variants']:extra+=' Pripremljene podcjeline: '+', '.join(r['fallback_variants'])+'. Konkretne postojeće rute imaju prednost.'
    body+=f'<article><h2>{esc(r["coverage"])}</h2><p class="route">{esc(r["route"])}</p><p>{esc(extra) if extra else "Otvorite kroz meni i provjerite isti kontekst i status. Dinamički ID označava detalj izabranog zapisa, a ne novu funkciju."}</p></article>'
   body+='<p class="case-note">Pripremljena stranica bez poslovnog postupka nije aktivna funkcija. Štampa i preusmjeravanja su uključeni radi provjere kompletnog toka.</p>'
   page('Ekrani povezani sa uputstvom', 'Adrese su obrasci ruta. [id], [tip] i slični dijelovi predstavljaju izabrani zapis ili podržani prikaz.',body,'ekrani')
  unique={}
  for r in routes:
   if code in {'UP-056','UP-057','UP-058','UP-059','UP-060'} and r['guide']!=code:continue
   for m in r['messages']:unique.setdefault((m['key'],m['text']),dict(key=m['key'],text=m['text']))
  messages=[]
  for m in unique.values():
   t=m['text'].lower()
   ordinary=any(w in t for w in ['je sačuvan','su sačuvan','je sacuvan','je dodat','je kreiran','je izmijenjen','je aktiviran','je deaktiviran','je obrisan','je obrisana','je uklonjen']) and not any(w in t for w in ['nije','ali ','provjer','čeka','nacrt','nalog','knjiž','fiskal','pristup'])
   if not ordinary:messages.append(m)
  for n,ms in enumerate(chunks(messages,2600,8)):
   body=''.join(f'<article><p class="message-code">{esc(m["key"])}</p><h2>{esc(m["text"])}</h2><p>{esc(advice(m["key"],m["text"]))}</p></article>' for m in ms)
   page(f'Poruke i nastavak rada ({n+1})','Tačan tekst poznatih poruka iz ovih ekrana. Poruka o uspjehu potvrđuje samo imenovanu radnju.',body,'poruke')
  total=old_pages+len(pages);s=old+CSS+START+''.join(pages)+'</body></html>';counter=[0]
  def footer(m):
   counter[0]+=1;v=m.group(0);v=re.sub(r'<b>\d+\s*/\s*\d+</b>',f'<b>{counter[0]} / {total}</b>',v);return re.sub(r'<strong>\d+ / \d+</strong>', f'<strong>{counter[0]} / {total}</strong>', v)
  s=re.sub(r'<footer\b[^>]*>.*?</footer>',footer,s,flags=re.S)
  assert counter[0]==total,(code,counter,total)
  p.write_text(s);g.update(broj_stranica=total,pregled_ekrana=len(routes),posebne_situacije=len(C[code]))
  manifest.append(dict(code=code,path=g['pdf'],old_pages=old_pages,added_pages=len(pages),total_pages=total,routes=len(routes),messages=len(messages),cases=len(C[code])))
I['pregled_pokrivenosti']=dict(datum=A['datum'],rute=len(A['rute']),teme=A['broj_tema'],izvjestaj='upustva/plan/Pregled_pokrivenosti_uputstava.pdf')
(BASE/'evidencija.json').write_text(json.dumps(I,ensure_ascii=False,indent=2)+'\n');(BASE/'dopune-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print('Uputstava:',len(manifest),'novih stranica:',sum(x['added_pages'] for x in manifest),'ukupno:',sum(x['total_pages'] for x in manifest))
