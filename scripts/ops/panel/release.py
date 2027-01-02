import os,sys,stat,hashlib,shutil,pwd,grp,signal,uuid,traceback
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from control import *
import portal_approval as approval
from portal_database import DB, Database, plan, chart_upgrade
work=Path('/var/lib/summa-gradnja')
worker='summa-gradnja'
stage=Path('/opt/.summa-objave')
compose=Path('/opt/summa-fiscal/compose.yaml')
svc={S:'summa',P:'spedicija',K:'knjigovodstvo'}
paths={
 S:{k:Path('/var/www/app')/k for k in ('src','public','protected','app.js','marketing-email.js','email-templates')},
 K:{k:Path('/opt/knjigovodstvo')/p for k,p in [('next','.next'),('prisma','node_modules/.prisma/client'),('upustva','upustva'),('public','public'),('globals','src/app/globals.css'),('print','src/app/stampa/dnevnik-knjizenja/print.css')]},
 P:{'web':Path('/var/www/spedicija'),'api':Path('/opt/spedicija/src')},
 R:{'web':Path('/var/www/royalservices.me')},F:{'compose':compose}}
def require(ok,detail):
 if not ok:raise RuntimeError(detail)
def progress(s,phase):
 s.update(phase=phase)
 save(row(s['site']),s)
 print('OBJAVA',s['site'],phase,flush=True)
def fingerprint(n):
 h=hashlib.sha256()
 for key,root in paths[n].items():
    require(root.exists() and not root.is_symlink(),'live-path')
    items=[root]
    for p in items:
        rel=p.relative_to(root)
        if key=='next' and rel.parts[:1]==('cache',):continue
        require(not p.is_symlink() and (p.is_file() or p.is_dir()),'live-link')
        if p.is_dir():items.extend(sorted(p.iterdir()))
        else:
            h.update(key.encode()+b'\0'+str(rel).encode()+b'\0')
            with p.open('rb') as f:h.update(hashlib.file_digest(f,'sha256').digest())
 return h.hexdigest()
def web(host,path='/'):
 return run('/usr/bin/curl','-q','--noproxy','*','--resolve',host+':443:127.0.0.1','--max-time','9','-fsS','https://'+host+path,timeout=12)
fiscal_services=('api','worker')
def fiscal_config(path):
 # Read the installed file through Compose. Never use the repository's legacy
 # production YAML, which also starts a backup service and enables migrations.
 cfg=json.loads(run('/usr/bin/docker','compose','-f',str(path),'config','--format','json'))
 services=cfg['services']
 require(set(services)==set(fiscal_services),'fiscal services')
 require(services['api']['environment'].get('Database__MigrateOnStartup')=='false','automatic migration')
 return cfg

def fiscal_revision(cfg):
 revisions=set()
 for target in fiscal_services:
    image=cfg['services'][target]['image']
    match=re.fullmatch('summa-fiscal-'+target+':([0-9a-f]{40})',image)
    require(match,'image tag '+target)
    revisions.add(match[1])
 require(len(revisions)==1,'mixed fiscal revisions')
 return revisions.pop()

def worker_ready(started):
 # The current Worker has no Docker HEALTHCHECK. Its process survives
 # failed scans, so require a successful scan since this process started.
 result=sp.run(['/usr/bin/docker','logs','--since',started,'--tail','300','summa-fiscal-worker'],
               stdout=sp.PIPE,stderr=sp.STDOUT,timeout=8,check=True)
 messages=re.findall(rb'Certificate expiry scan (completed|failed)\b',result.stdout)
 return bool(messages) and messages[-1]==b'completed'

def check_pair():
 cfg=fiscal_config(compose)
 rev=fiscal_revision(cfg)
 for target in fiscal_services:
    name='summa-fiscal-'+target
    info=json.loads(run('/usr/bin/docker','inspect','--type','container',name))[0]
    state,conf,host=info['State'],info['Config'],info['HostConfig']
    expected=cfg['services'][target]['image']
    require(conf['Image']==expected and conf['Labels'].get('org.opencontainers.image.revision')==rev,'revision '+target)
    require(info['Image']==run('/usr/bin/docker','image','inspect','--format','{{.Id}}',expected).decode(),'image id '+target)
    require(host['ReadonlyRootfs'] and not host['Privileged'],'isolation '+target)
    require(state['Status']=='running' and state['Running'],'running '+target)
    if target=='api' or 'Health' in state:
        require(state.get('Health',{}).get('Status')=='healthy','health '+target)
    if target=='api':
        require(host['CgroupParent']=='summaefi.slice' and host['NetworkMode']=='host','api network')
    else:
        require(worker_ready(state['StartedAt']),'worker scan')
 return rev

def health(n):
 if n in svc:require(active(svc[n]+'.service'),'unit')
 if n==K:
    require(b'korisnicko_ime' in web('knjigovodstvo.summasummarum.me'),'login')
    for service in ['knjige-od-proxy.service','summa-backup.timer','summa-backup.socket','summa-backup-check.socket','summa-deploy.socket']:require(active(service),service)
    portal_ready()
    for panel in ('backup','deploy'):
        code=run('/usr/bin/curl','-q','--max-time','6','--resolve','knjigovodstvo.summasummarum.me:443:127.0.0.1','-sS','-o','/dev/null','-w','%{http_code}','https://knjigovodstvo.summasummarum.me/admin/sajt/'+panel)
        require(code in [b'302',b'303',b'307',b'308'],'anon')
 elif n==P:
    page=web('spedicija.summasummarum.me')
    require(b'assets/' in page and json.loads(web('spedicija.summasummarum.me','/api/health'))['success'] is True,'spedicija')
 elif n==S:
    for host,title in [('summasummarum.me',b'Summa'),('mojradnik.me',b'Moj Radnik'),('prijaviradnika.com',b'Prijavi Radnika')]:
        require(title in web(host),'brand')
 elif n==R:
    for h in ['royalservices.me','cheapdubrovniktours.com']:
        require(b'wa.me/' in web(h) and len(web(h,'/boat-tours.html'))>1000,'royal')
 else:
    check_pair()
    require(run('/usr/bin/curl','-q','-fsS','--max-time','6','http://127.0.0.1:8585/health')==b'Healthy','api')
    require(run('/usr/bin/curl','-q','--max-time','6','-sS','-o','/dev/null','-w','%{http_code}','http://127.0.0.1:8585/api/v1/admin/companies')==b'401','401')
    listen=run('/usr/bin/ss','-lntH','sport = :8585').splitlines()
    require(len(listen)==1 and listen[0].split()[3]==b'127.0.0.1:8585','port')
def retry(n):
 for i in range(18):
    try:health(n);return
    except Exception:
        if i>=17:raise
        time.sleep(1)
def latest(n):
 env=dict(PATH='/usr/bin:/bin',HOME='/nonexistent',GIT_CONFIG_GLOBAL='/dev/null',GIT_CONFIG_NOSYSTEM='1',GIT_TERMINAL_PROMPT='0')
 txt=run('/usr/bin/git','ls-remote','https://github.com/zeljkobar/'+policy[n]['repo']+'.git','refs/heads/main',timeout=45,user=worker,group=worker,extra_groups=[],env=env,cwd='/')
 v=txt.decode().split()[0]
 require(re.fullmatch('[a-f0-9]{40}',v),'revision')
 return v
def approved_files(current):
 require(approval.SHA.fullmatch(current),'installed revision')
 receipt=state/('approved-'+current+'.json')
 return read(receipt) if receipt.exists() else policy[K]['locked']

def portal_plan(s,rev,probe=False):
 if not probe:progress(s,'schema')
 packet=work/'portal.json'
 require(not packet.is_symlink() and packet.is_file() and packet.stat().st_nlink==1 and packet.stat().st_size<16000000,'approval')
 data=read(packet)
 previous=approved_files(s['currentCommit'])
 sql=approval.verify(data,rev,previous)
 db=Database()
 expected,steps=plan(db.history(DB),sql)
 # Missing migrations from an already installed revision are drift, not
 # permission to repair a database silently.
 require(len(expected)-len(steps)>=len(approval.migrations(previous)),'history')
 require(not steps or data['files']!=previous,'unsigned SQL')
 db.roles(DB)
 if not probe:save(state/('approved-'+rev+'.json'),data['files'])
 return db,expected,steps

def build(s,rev,probe=False):
 n=s['site']
 require(not active(worker+'.service') and not active('summa-portal-build.service'),'busy')
 if work.exists():
    require(work.is_dir() and not work.is_symlink(),'work')
    shutil.rmtree(work)
 work.mkdir(mode=0o700)
 params=dict(site=n,old=s['currentCommit'],revision=rev,check=probe)
 if n==K:params['baseline']=approved_files(s['currentCommit'])
 save(work/'input.json',params,0o644)
 shutil.chown(work,worker,worker)
 if not probe:progress(s,'build')
 p=sp.run(['systemctl','start',worker+'.service'],timeout=2800)
 if p.returncode:
    code=ctl('show',worker+'.service','-p','ExecMainStatus','--value')
    if not probe:progress(s,{b'20':'conflict',b'21':'schema'}.get(code,'build'))
    raise RuntimeError('build '+n+' '+code.decode()[:5])
 if n==K:
    if not probe:progress(s,'generate')
    ctl('start','summa-portal-build.service',timeout=1780)
    require(not active('summa-portal-build.service'),'next build')
    if not probe:progress(s,'build')
 require(not active(worker+'.service'),'worker')
 # The job has exited and the whole control group is gone before root reads output.
 os.chown(work,0,0);work.chmod(0o700)
 require((work/'result').is_dir() and not (work/'result').is_symlink(),'result')
def safe_copy(src,dest,group):
 require(not src.is_symlink(),'link')
 gid=grp.getgrnam(group).gr_gid if group else 0
 if src.is_dir():
    dest.mkdir(mode=0o700)
    for p in src.iterdir():safe_copy(p,dest/p.name,group)
    os.chown(dest,0,gid);dest.chmod(0o750 if group else 0o755)
 else:
    require(src.is_file() and src.stat().st_nlink==1 and not src.name.startswith('.env') and src.stat().st_size<180000000,'file')
    with src.open('rb') as f,dest.open('xb') as out:shutil.copyfileobj(f,out)
    os.chown(dest,0,gid);dest.chmod(0o640 if group else 0o644)
def docker_build(target,image,rev,context):
 print('Docker build',target,flush=True)
 proc=sp.run(['/usr/bin/docker','build','--target',target,'--progress=plain','--label',
              'org.opencontainers.image.revision='+rev,'-t',image,str(context)],
             stdout=sp.PIPE,stderr=sp.STDOUT,timeout=1500)
 if proc.returncode:
    # Build logs can include private data. Report only known phases and error codes.
    report=proc.stdout.decode(errors='replace').lower()
    phase=next((p for p in ('exporting to image','dotnet publish','dotnet restore','load build context','load metadata') if p in report),'start')
    errors=[e for e in ('permission denied','not found','network is unreachable','no such host','timeout','failed to resolve','no space left','unauthorized','too many requests','failed to fetch','invalid argument','checksum','denied','connection refused','unexpected status') if e in report]
    codes=sorted(set(re.findall(r'\b(?:nu|cs|msb|netsdk)[0-9]{3,5}\b',report)))[:6]
    raise RuntimeError('docker build '+target+' '+str(proc.returncode)+' '+phase+' '+', '.join(errors+codes))
def prepare(n,rev,batch,probe=False):
 new=batch/'new'
 new.mkdir()
 (batch/'old').mkdir()
 result=work/'result'
 if n==F:
    source=result/'docker'
    require(source.is_dir() and not source.is_symlink(),'context')
    for key in ['Dockerfile','.dockerignore','global.json','Summa.Fiscal.sln','deploy/docker-entrypoint.sh']:
        path=source/key
        require(path.is_file() and not path.is_symlink(),'docker inputs')
        content=path.read_bytes()
        require(hashlib.sha1(b'blob '+str(len(content)).encode()+b'\0'+content).hexdigest()==policy[F]['locked'][key],'docker files')
    require(re.fullmatch('[a-f0-9]{40}',rev),'revision')
    before=fiscal_config(compose)
    oldrev=fiscal_revision(before)
    require(probe or oldrev!=rev,'live tag')
    # A probe builds both targets under disposable names, never the live tags.
    tag=('probe-'+uuid.uuid4().hex if probe else rev)
    images={target:'summa-fiscal-'+target+':'+tag for target in fiscal_services}
    text=compose.read_bytes()
    for target,image in images.items():
        service=before['services'][target]
        current=service['image'].encode()
        require(text.count(current)==1,'ambiguous tag '+target)
        text=text.replace(current,image.encode())
        service['image']=image
    save(new/'compose',text)
    require(fiscal_config(new/'compose')==before,'compose settings changed')
    with tempfile.TemporaryDirectory(dir=batch) as ctx:
        # Supply a real directory tree to BuildKit. Never use the live project as context.
        for path in source.rglob('*'):
            require(not path.is_symlink(),'docker link')
            if path.is_dir():continue
            rel=str(path.relative_to(source))
            require(selected(F,rel) and path.is_file() and path.stat().st_nlink==1,'docker context')
            dest=Path(ctx)/rel
            dest.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(path,dest)
            dest.chmod(0o755 if rel=='deploy/docker-entrypoint.sh' else 0o644)
        try:
            for target,image in images.items():
                docker_build(target,image,rev,ctx)
                meta=json.loads(run('/usr/bin/docker','image','inspect',image))[0]['Config']
                require(meta['User']=='summa' and meta['Labels']['org.opencontainers.image.revision']==rev,'image '+target)
                require(meta['Cmd']==['dotnet','Summa.Fiscal.'+target.capitalize()+'.dll'],'entry '+target)
        finally:
            if probe:
                for image in images.values():
                    sp.run(['/usr/bin/docker','image','rm',image],capture_output=True,timeout=45)
    return
 for key,live in paths[n].items():
    public=n==R or n==P and key=='web'
    safe_copy(result/key,new/key,None if public else svc[n])
    require(live.is_dir()==(new/key).is_dir() and live.stat().st_dev==batch.stat().st_dev,'target')
 if n==K:
    nxt=new/'next'
    require(all((new/'prisma'/key).is_file() for key in ['schema.prisma','index.js','default.js']),'Prisma client')
    require(any((new/'prisma').glob('libquery_engine*.so.node')),'Prisma engine')
    require((nxt/'server/app/admin/sajt/deploy/page.js').exists() and (nxt/'static').is_dir(),'next')
    routes=lambda d:set(read(d/'server/app-paths-manifest.json'))
    require(routes(paths[K]['next'])<=routes(nxt),'removed routes')
    (nxt/'cache').mkdir(exist_ok=True)
    shutil.chown(nxt/'cache',svc[K],svc[K]);(nxt/'cache').chmod(0o700)
 if n==P:
    require(all(p.suffix in ['.html','.js','.css','.ico','.png','.jpg','.svg','.webp','.woff2'] for p in (new/'web').rglob('*') if p.is_file()),'web')
 if n==R:
    require((new/'web/boat-tours.html').is_file() and (new/'web/index.html').is_file(),'royal')
def turn_on(n):
 if n in svc:ctl('start',svc[n]+'.service')
 if n==F:
    fiscal_revision(fiscal_config(compose))
    run('/usr/bin/docker','compose','-f',str(compose),'up','--no-build','--pull','never','-d','--force-recreate','--wait','--wait-timeout','150',*fiscal_services,timeout=210)
    # retry() checks both services, including the first scan, after up and rollback.
def stop(n):
 if n in svc:ctl('stop',svc[n]+'.service',timeout=110)
def rollback(n,batch):
 stop(n)
 for k,p in reversed(list(paths[n].items())):
    old=batch/'old'/k
    if old.exists():
        if p.exists():os.rename(p,batch/('failed-'+k))
        os.rename(old,p)
 turn_on(n);retry(n)
@contextmanager
def sep_lock():
 # Never interrupt a transaction in the SEP queue, even when publishing via the panel.
 import select
 client=sp.Popen(['/usr/lib/postgresql/16/bin/psql','-XqAt','-v','ON_ERROR_STOP=1','-h','/var/run/postgresql','-d','knjigovodstvoonline'],
   user='postgres',group='postgres',extra_groups=[],env={'LANG':'C.UTF-8','HOME':'/var/lib/postgresql'},cwd='/',stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL)
 try:
    client.stdin.write(b"SELECT pg_try_advisory_lock(hashtextextended('sep-automation-global-v1', 0));\n")
    client.stdin.flush()
    require(select.select([client.stdout],[],[],10)[0] and client.stdout.readline().strip()==b't','SEP busy')
    yield client
 finally:
    client.stdin.close()
    try:client.wait(4)
    except sp.TimeoutExpired:client.kill();client.wait()
def portal_ready():
 for name in ['knjige-sep.timer','knjige-sep.service']:
    require(ctl('show',name,'-p','LoadState','--value')==b'masked' and not active(name),'external SEP')
 pid=ctl('show','knjigovodstvo','-p','MainPID','--value').decode()
 require(pid.isnumeric() and int(pid)>1,'PID')
 flags=Path('/proc',pid,'environ').read_bytes().split(b'\0')
 require(all(x in flags for x in [b'PORTAL_BACKGROUND_DISABLED=false',b'SEP_AUTOMATION_ENABLED=true',b'SEP_IN_PORTAL=true']),'SEP flags')
 inv=ctl('show','knjigovodstvo','-p','InvocationID','--value').decode()
 require(re.fullmatch('[0-9a-f]{32}',inv),'invocation')
 msg=run('journalctl','--no-pager','-o','cat','_SYSTEMD_INVOCATION_ID='+inv,'--grep=SEP_PORTAL_TIMER_READY','-n','2')
 require(msg.count(b'SEP_PORTAL_TIMER_READY')==1,'SEP startup')

def publish(s,batch,rev,install=False,database=None):
 if s['site']==K:
    with sep_lock() as lease:
        if database:
            db,expected,steps=database
            require(latest(K)==rev and lease.poll() is None,'revision or lease')
            if steps:
                check_drift(s)
                if chart_upgrade(steps):
                    # The old client assumes unique account codes across all periods.
                    return publish_locked(s,batch,rev,install,chart=(db,expected,steps,lease))
                progress(s,'migrations')
                db.apply(DB,expected,steps)
            require(lease.poll() is None and db.history(DB)==expected,'migration confirmation')
        return publish_locked(s,batch,rev,install)
 return publish_locked(s,batch,rev,install)
def publish_locked(s,batch,rev,install=False,chart=None):
 n=s['site']
 keys=[k for k in paths[n] if (batch/'new'/k).exists()]
 require(keys,'empty')
 check_drift(s)
 if n==K:require(not active('knjige-sep.service'),'SEP is running')
 progress(s,'restart')
 # Store everything needed for deterministic rollback before moving any file.
 save(state/'pending',dict(site=n,batch=batch.name,original=s.copy()))
 try:
    stop(n)
    if chart:
        db,expected,steps,lease=chart
        require(n==K and not active(svc[K]+'.service') and lease.poll() is None,'portal still running')
        progress(s,'migrations')
        db.apply(DB,expected,steps)
        require(lease.poll() is None and db.history(DB)==expected,'migration confirmation')
        progress(s,'restart')
    for k in keys:
        p=paths[n][k]
        os.rename(p,batch/'old'/k)
        os.rename(batch/'new'/k,p)
    turn_on(n)
    progress(s,'health')
    retry(n)
    s.update(currentCommit=rev,signature=fingerprint(n),phase='done',finishedAt=now(),running=False,outcome='idle' if install else 'succeeded')
    if not install:s.update(lastSuccess=dict(commit=rev,at=s['finishedAt']))
    save(row(n),s)
    (state/'pending').unlink()
 except BaseException:
    try:
        if chart:
            db,expected,steps,_=chart
            stop(n)
            # If COMMIT succeeded or its outcome is unknown, retain pending
            # for the operator. Never run the old client on a multi-plan DB.
            require(db.history(DB)==expected[:-len(steps)],'chart recovery required')
        rollback(n,batch)
        s.update(read(state/'pending')['original'])
        progress(s,'rollback')
        (state/'pending').unlink()
    except BaseException:progress(s,'recovery')
    raise
def check_drift(s):
 if fingerprint(s['site'])!=s['signature']:
    progress(s,'drift')
    raise RuntimeError('drift')
def backup(s):
 n=s['site'];db=policy[n]['db']
 if not db:
    s['backup']=dict(database=None,local='not_required',createdAt=now(),cloud='not_required',uploadedAt=None,retained=False)
    return
 progress(s,'backup')
 require(not active('summa-backup.service'),'busy')
 start=time.time()
 ctl('start','summa-backup.service',timeout=2020)
 data=read(Path('/var/lib/summa-backup/status.json'))
 require(dt.datetime.fromisoformat(data['startedAt']).timestamp()>=start-1,'fresh')
 result=next(r for r in data['databases'] if r['database']==db)
 require(result['lastAttempt']['ok'] and result['phase']=='done','backup')
 meta=result['lastSuccess']
 file=Path('/var/backups/summa-offsite')/db/meta['filename']
 require(file.stat().st_size==meta['bytes'] and file.stat().st_size>1024,'backup size')
 s['backup']=dict(database=db,local='verified',createdAt=data['startedAt'],cloud='verified',uploadedAt=meta['verifiedAt'],retained=True)
 save(row(n),s)
def perform(s,checkonly=False):
 n=s['site']
 progress(s,'preflight')
 require(not (state/'pending').exists(),'pending')
 check_drift(s)
 health(n)
 if n==F:require(fiscal_revision(fiscal_config(compose))==s['currentCommit'],'recorded revision')
 progress(s,'pull')
 rev=latest(n)
 if checkonly:require(rev==s['currentCommit'],'HEAD changed')
 if rev==s['currentCommit']:
    s.update(outcome='idle',phase='same',running=False,finishedAt=now(),error=None)
    save(row(n),s)
    print('OBJAVA',n,'ista verzija',flush=True)
    return
 require(shutil.disk_usage('/opt').free>12*1024**3,'disk')
 build(s,rev)
 database=portal_plan(s,rev) if n==K else None
 batch=stage/s['requestId']
 batch.mkdir()
 prepare(n,rev,batch)
 check_drift(s)
 require(latest(n)==rev,'head changed')
 backup(s)
 if n==K:
    require(s['backup']['database']==DB and s['backup']['local']=='verified' and s['backup']['cloud']=='verified' and s['backup']['uploadedAt'],'portal backup')
    db,expected,steps=database
    if steps:
        progress(s,'dependencies')
        db.rehearse(expected,steps)
    return publish(s,batch,rev,database=database)
 if n==F:
    require(latest(n)==rev,'head changed during backup')
    require(check_pair()==s['currentCommit'],'pair changed during backup')
    require(fiscal_revision(fiscal_config(batch/'new'/'compose'))==rev,'prepared revision')
 publish(s,batch,rev)
def main():
 os.umask(0o077)
 signal.signal(signal.SIGTERM,lambda *_:sys.exit(2))
 with (state/'lock').open('a') as f:
    fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
    job=read(state/'job')
    n=job['site'];s=read(row(n))
    require(n in policy and s['requestId']==job['id'] and s['phase']=='queued' and s['running'],'queue')
    try:perform(s,job.get('checkOnly',False))
    except BaseException as e:
        s.update(running=False,outcome='failed',finishedAt=now(),error='backup_failed' if s['phase']=='backup' else 'script_failed')
        save(row(n),s)
        print('OBJAVA STOP',n,s['phase'],type(e).__name__,traceback.extract_tb(e.__traceback__)[-1].lineno,flush=True)
        sys.exit(1)
def check_backup():
 data=read(Path('/var/lib/summa-backup/status.json'))
 result=next(r for r in data['databases'] if r['database']==DB)
 meta=result['lastSuccess']
 file=Path('/var/backups/summa-offsite')/DB/meta['filename']
 require(result['lastAttempt']['ok'] and result['phase']=='done' and meta['verifiedAt']
         and 0<=time.time()-dt.datetime.fromisoformat(data['startedAt']).timestamp()<86400
         and file.stat().st_size==meta['bytes'] and meta['bytes']>1024,'backup')
 print('BACKUP OK',meta['verifiedAt'],flush=True)

def check_portal(rev):
 """Verify a signed main and rehearse it without changing the active site."""
 os.umask(0o077)
 require(approval.SHA.fullmatch(rev),'revision')
 with (state/'lock').open('a') as lock, (state/'requests').open('a') as requests:
    for f in (lock,requests):fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
    require(not active(unit) and not (state/'pending').exists(),'deployment busy')
    s=read(row(K))
    require(s['site']==K and not s['running'] and s['ready'] and fingerprint(K)==s['signature'],'installed version')
    require(latest(K)==rev and shutil.disk_usage('/opt').free>12*1024**3,'revision or disk')
    health(K)
    pid=ctl('show','knjigovodstvo','-p','MainPID','--value')
    history=Database().history(DB)
    print('AKTIVNO',s['currentCommit'],pid.decode(),len(history),'CILJ',rev,flush=True)
    check_backup()
    build(s,rev,probe=True)
    db,expected,steps=portal_plan(s,rev,probe=True)
    print('GRADNJA I POTPIS OK',len(steps),flush=True)
    with tempfile.TemporaryDirectory(dir=stage) as scratch:
        prepare(K,rev,Path(scratch),probe=True)
    if steps:db.rehearse(expected,steps)
    require(latest(K)==rev and read(row(K))==s and fingerprint(K)==s['signature'],'version changed')
    require(ctl('show','knjigovodstvo','-p','MainPID','--value')==pid and db.history(DB)==history,'live state changed')
    health(K)
    print('PROBA OK',rev,len(history),len(expected),'PID',pid.decode(),flush=True)

def check_fiscal():
 """Build the currently deployed pair without switching services or issuing invoices."""
 os.umask(0o077)
 with (state/'lock').open('a') as lock, (state/'requests').open('a') as requests:
    for f in (lock,requests):fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
    require(not active(unit) and not (state/'pending').exists(),'deployment busy')
    s=read(row(F))
    require(not s['running'] and s['ready'] and fingerprint(F)==s['signature'],'installed version')
    health(F)
    rev=check_pair()
    require(s['currentCommit']==rev==latest(F),'GitHub revision')
    print('API + Worker healthy, GitHub',rev[:12],flush=True)
    require(shutil.disk_usage('/opt').free>12*1024**3,'disk')
    build(s,rev,probe=True)
    with tempfile.TemporaryDirectory(dir=stage) as scratch:
        prepare(F,rev,Path(scratch),probe=True)
    require(fingerprint(F)==s['signature'] and check_pair()==rev,'changed')
    print('FISKAL PROBA OK',flush=True)

if __name__=='__main__':
 if sys.argv[1:]==['--check-fiscal']:check_fiscal()
 elif len(sys.argv)==3 and sys.argv[1]=='--check-portal':check_portal(sys.argv[2])
 elif not sys.argv[1:]:main()
 else:sys.exit(2)
