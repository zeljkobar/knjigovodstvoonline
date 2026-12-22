import datetime as dt,json,os,sys,subprocess as sp,re,fcntl,time,tempfile
from pathlib import Path
base=Path(__file__).resolve().parent
from contextlib import contextmanager
sys.path.insert(0,str(base))
from rules import *
policy=json.loads((base/'policy.json').read_bytes())
state=Path('/var/lib/summa-objave')
unit='summa-objava.service'
def now():return dt.datetime.now(dt.timezone.utc).isoformat()
def run(*args,timeout=45,**kw):
 p=sp.run(args,capture_output=True,timeout=timeout,**kw)
 if p.returncode:raise RuntimeError(Path(args[0]).name)
 return p.stdout.strip()
def ctl(*args,**kw):return run('/usr/bin/systemctl',*args,**kw)
def active(name):return ctl('show',name,'-p','ActiveState','--value') in (b'active',b'activating',b'deactivating',b'reloading')
def save(path,data,mode=0o600):
 with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
    f.write(data if isinstance(data,bytes) else json.dumps(data).encode())
    os.fchmod(f.fileno(),mode)
    f.flush();os.fsync(f.fileno())
 os.replace(f.name,path)
 fd=os.open(path.parent,os.O_DIRECTORY)
 try:os.fsync(fd)
 finally:os.close(fd)
def read(p):return json.loads(p.read_bytes())
def row(n):return state/(n+'.json')
def initial(n):
 return dict(version=1,site=n,ready=True,checkedAt=now(),blockReason=None,outcome='idle',running=False,requestId=None,phase='preflight',startedAt=None,finishedAt=None,currentCommit=policy[n]['rev'],lastSuccess=None,backup=None,error=None)
def catalog():
 busy=active(unit)
 sites=[];selected=None
 for n in policy:
    s=read(row(n))
    s.update(checkedAt=now())
    if s['running']:
        if busy:selected=n
        else:s.update(outcome='failed',running=False,error='interrupted')
    if (state/'pending').exists() and not busy or not (state/'installed').exists():s.update(ready=False,blockReason='script_unprepared')
    sites.append(s)
 return dict(version=3,checkedAt=now(),running=busy,activeSite=selected,sites=sites)
def start(req):
 if set(req)!={'site','requestId','actorId','operation'} or req['site'] not in policy or req['operation']!='start' or not re.fullmatch('[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',req['requestId']) or not re.fullmatch('[a-zA-Z0-9_-]{1,80}',req['actorId']):raise ValueError()
 with (state/'requests').open('a+') as f:
    fcntl.flock(f,fcntl.LOCK_EX)
    if active(unit):return 'already_running'
    if (state/'pending').exists() or not (state/'installed').exists():return 'setup_required'
    n=req['site']
    f.seek(0)
    lines=[l.split() for l in f if l.strip()]
    if any(req['requestId']==l[1] for l in lines):return 'already_requested'
    if any(l[2]==n and time.time()-float(l[0])<120 for l in lines[-8:]):return 'cooldown'
    print(time.time(),req['requestId'],n,req['actorId'],file=f,flush=True)
    os.fsync(f.fileno())
    s=read(row(n))
    s.update(requestId=req['requestId'],outcome='running',phase='queued',running=True,startedAt=now(),finishedAt=None,backup=None,error=None)
    save(row(n),s)
    save(state/'job',dict(site=n,id=req['requestId']))
    try:ctl('start','--no-block',unit)
    except Exception:
        s.update(outcome='failed',running=False,finishedAt=now(),error='start_failed')
        save(row(n),s)
        raise
    return 'accepted'
def main():
 line=sys.stdin.buffer.readline(1024)
 if not line.endswith(b'\n'):sys.exit(1)
 req=json.loads(line)
 print(json.dumps(catalog() if req=={'operation':'catalog-v3'} else {'status':start(req)}),flush=True)
if __name__=='__main__':main()
