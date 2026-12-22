"""Generate the printable HTML plan from the local documentation inventory."""
import json
from html import escape as e
from datetime import date
from pathlib import Path
base = Path(__file__).resolve().parent
plan = json.loads((base / 'evidencija.json').read_text())
links = json.loads((base / 'notion-veze.json').read_text())
def local_date(value):
    return date.fromisoformat(value).strftime("%d.%m.%Y.")

groups = plan['cjeline']
items = [i for g in groups for i in g['items']]
done = sum(i['status'] == 'Završeno' for i in items)
completed_links = ' · '.join((e(i["oznaka"]) if i.get("pristup") else f'<a href="../../{e(i["pdf"])}">{e(i["oznaka"])}</a>') for i in items if i['status'] == 'Završeno')
spreads=[]
for group in groups:
    if not spreads or len(spreads[-1])>=2 or sum(len(g['items']) for g in spreads[-1])+len(group['items'])>8:
        spreads.append([])
    spreads[-1].append(group)
N=2+len(spreads)
indices={g['cjelina']:2+n for n,pair in enumerate(spreads) for g in pair}
pages = []

def page(title, lead, content, index):
    pages.append(f'''<section class="page"><div class="brand">SUMMA SUMMARUM <span>PLAN KORISNIČKIH UPUTSTAVA</span></div><h1>{title}</h1><p class="lead">{lead}</p>{content}<footer><span>Pregled · {local_date(plan["datum"])} · Statusi se odnose na uputstva</span><b>{index} / {N}</b></footer></section>''')

indexrows = ''.join(f'<a class="toc" href="#grupa-{n}"><b>{n+1:02d}</b><span>{e(g["cjelina"])}</span><small>{sum(i["status"]=="Završeno" for i in g["items"])}/{len(g["items"])} gotovo · str. {indices[g["cjelina"]]}</small></a>' for n,g in enumerate(groups))
page('Uputstva za cijelu aplikaciju','Javna uputstva imaju PDF vezu. Za zaštićene vodiče otvorite Administratorska uputstva u programu.',f'''<div class="metrics"><div><strong>{len(groups)}</strong>cjelina</div><div><strong>{len(items)}</strong>uputstava</div><div class="green"><strong>{done}</strong>završeno</div><div><strong>{len(items)-done}</strong>planirano</div></div><h2>Sadržaj i pregled napretka</h2><div class="toc-grid">{indexrows}</div><div class="callout"><b>Završeno: {done} / {len(items)}</b><p>{completed_links}</p></div><p class="note"><a href="Pregled_pokrivenosti_uputstava.pdf">Pregled {plan["pregled_pokrivenosti"]["rute"]} ruta i posebnih situacija</a> · Dopunjeno {local_date(plan["datum"])}</p><p class="note">Broj „gotovo“ označava izrađene PDF-ove, ne završenost modula aplikacije. Raspored je početni i može se proširivati. Plan ne potvrđuje da je svaka predložena funkcija dostupna u produkciji.</p>''',1)
for page_no,pair in enumerate(spreads,2):
    start=groups.index(pair[0])
    content=''
    for n in range(start,start+len(pair)):
        g=groups[n]
        content+=f'<div class="group" id="grupa-{n}"><h2><span>{n+1:02d}</span>{e(g["cjelina"])}</h2>'
        for i in g['items']:
            finished=i['status']=='Završeno'
            pdf_status = ' · PDF izrađen' if finished else ' · PDF nije izrađen'
            if finished and i.get('zavrseno_datum'):
                pdf_status += ' ' + local_date(i.get('dopunjeno_datum',i['zavrseno_datum'])) + ' · v' + i['verzija'] + ' · ' + str(i['broj_stranica']) + ' str.'
            notion_link = links.get(i['oznaka'])
            href = f'href="{e(notion_link)}"' if notion_link else ''
            content+=f'''<article class="item {'done' if finished else ''}"><div class="item-head"><b class="code">{i['oznaka']}</b><a class="title" {href}>{e(i['naziv'])}</a><span class="status">{'✓ Završeno' if finished else 'Planirano'}</span></div><p>{e(i['obuhvat'])}</p><div class="meta"><b>{i['prioritet']}</b> · {e(i['publika'])}{pdf_status}</div></article>'''
        content+='</div>'
    page('Pregled po cjelinama',f'Odjeljci {start+1:02d}-{start+len(pair):02d}. Klik na naziv uputstva otvara njegovu stavku u Notionu.',content,page_no)
page('Kako nastavljamo izradu','Jedna stavka u evidenciji predstavlja jedno uputstvo. Svaka oznaka ostaje ista u projektu i Notionu.',f'''<h2>Statusi u evidenciji</h2><table><tr><th>Status</th><th>Kada ga koristimo</th></tr><tr><td>Planirano</td><td>Tema je u planu; PDF još nije napravljen.</td></tr><tr><td>U izradi</td><td>Prikupljamo ekrane i pišemo korake.</td></tr><tr><td>Na pregledu</td><td>Prva verzija postoji i čeka provjeru.</td></tr><tr><td>Završeno</td><td>PDF i HTML su sačuvani; sadržaj i izgled su provjereni.</td></tr><tr><td>Potrebna dopuna</td><td>Promijenio se program ili je potrebna ispravka uputstva.</td></tr></table><h2>Predloženi redoslijed</h2><p><b>P1:</b> osnove rada i najčešći poslovi: dokumentacija, KIF/KUF, izvodi, izlazne fakture, PDV i plate.</p><p><b>P2:</b> prošireni tokovi, robno, POS, izvještaji i godišnje obaveze. <b>P3:</b> specijalizovani portali i platformska administracija. Prioriteti su prijedlog; rokovi i odgovorne osobe nijesu dodijeljeni.</p><h2>Šablon svakog narednog uputstva</h2><ol><li>Kome služi, gdje se nalazi i šta treba pripremiti.</li><li>Koraci sa slikama i demonstracionim podacima.</li><li>Kontrola rezultata, česte greške i podržane ispravke.</li><li>Štampa/izvoz i ograničenja prava ili zaključanih perioda.</li><li>Datum verzije i vizuelna provjera svih PDF stranica.</li></ol><h2>Gdje pratimo stanje</h2><p><a href="{e(plan['notion_url'])}"><b>Otvori plan i evidenciju u Notionu</b></a>. Pregledi: Po cjelinama, Napredak i Prvo radimo - P1. Zapis sadrži status, prioritet, publiku, obuhvat i putanju gotovog PDF-a.</p><div class="callout"><b>Datoteke ostaju u projektu, u folderu upustva/.</b><p>Notion prati napredak; ovaj PDF je snimak stanja na datum izrade. Nema automatske sinhronizacije. Pri dovršavanju uputstva ažuriramo Notion, lokalnu evidenciju i ponovo generišemo plan.</p></div><p class="note">Prije pisanja pojedinačnog uputstva provjeravamo aktuelne ekrane i podržani obuhvat. Ne opisujemo placeholder ili nepotvrđen tok kao raspoloživu funkciju. PDF plan nije korisničko uputstvo za sve module i ne ulazi u broj uputstava.</p>''',N)
css='''@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#20354b;background:#e8edf2}a{color:inherit;text-decoration:none}.page{width:210mm;height:297mm;background:white;padding:17mm 17mm 18mm;position:relative;break-after:page}.page:last-child{break-after:auto}.brand{font-size:11px;font-weight:800;color:#174a76;letter-spacing:.8px;padding-bottom:12px;border-bottom:2px solid #dce9f2}.brand span{float:right;font-size:8px;color:#637e96}h1{font-size:29px;line-height:1.14;color:#113e68;margin:23px 0 12px}h2{font-size:17px;color:#16476e;margin:18px 0 10px}.lead{font-size:13px;color:#596e83;line-height:1.55;margin:0 0 18px}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0 24px}.metrics>div{padding:14px;background:#eef4fa;border-radius:7px;font-size:11px;color:#426583}.metrics strong{display:block;font-size:31px;margin-bottom:5px;color:#123f67}.metrics .green{background:#e8f6ef}.metrics .green strong{color:#16734f}.toc-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 17px}.toc{display:grid;grid-template-columns:25px 1fr;column-gap:7px;padding:7px 0;border-bottom:1px solid #e7edf3;break-inside:avoid}.toc b{grid-row:span 2;font-size:13px;color:#4f809f}.toc span{font-size:12px;font-weight:700}.toc small{font-size:9px;color:#718397;margin-top:4px}.callout{padding:13px 15px;background:#eaf5f2;border-left:3px solid #2d9271;font-size:12px;line-height:1.55;margin-top:20px}.callout p{margin:6px 0 0}.note{font-size:10.5px;line-height:1.55;color:#60748a;margin-top:15px}.group{margin-bottom:22px}.group h2{display:flex;gap:10px;align-items:center;border-bottom:1px solid #d9e5ee;padding-bottom:8px}.group h2 span{color:#719ab7;font-size:14px}.item{padding:11px 0;border-bottom:1px solid #e5edf3;break-inside:avoid}.item-head{display:flex;gap:9px;align-items:flex-start}.code{font-family:monospace;font-size:10.5px;padding-top:3px;color:#6686a1;min-width:46px}.title{font-size:13px;font-weight:700;flex:1;line-height:1.35;color:#163e62}.status{white-space:nowrap;font-size:9px;border-radius:10px;padding:4px 7px;background:#eef1f5;color:#61758b}.done .status{color:#16734f;background:#e4f5eb}.item p{font-size:11.5px;line-height:1.5;margin:7px 0 5px 55px;color:#405a71}.meta{font-size:9px;color:#72849a;margin-left:55px}.meta b{color:#355e7f}footer{position:absolute;bottom:11mm;left:17mm;right:17mm;display:flex;justify-content:space-between;border-top:1px solid #dce4ec;padding-top:9px;font-size:8px;color:#65788e}table{width:100%;border-collapse:collapse;font-size:11px}th,td{padding:9px 10px;text-align:left;border-bottom:1px solid #dae5ef;line-height:1.4}th{background:#eef4f9;color:#234e71}td:first-child{font-weight:700;white-space:nowrap}p,li{font-size:12px;line-height:1.6}ol{padding-left:20px}li{margin-bottom:5px}@media screen{.page{margin:18px auto;box-shadow:0 3px 16px #aab4bf}}'''
(base/'Plan_korisnickih_uputstava.html').write_text('<!doctype html><html lang="sr-Latn"><meta charset="utf-8"><title>Summa Summarum - Plan korisničkih uputstava</title><style>'+css+'</style><body>'+''.join(pages)+'</body></html>')
print(f'HTML plan: {N} stranica; {len(items)} stavki')
