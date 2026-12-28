"""Runs alone, without production credentials, as the build user."""
import sys,os,subprocess as sp,json,hashlib,shutil,re,tarfile,io,tempfile
from pathlib import Path
base=Path(__file__).resolve().parent
sys.path.insert(0,str(base))
from rules import *
from portal_approval import fetch_approval
policy=json.loads((base/'policy.json').read_text())
def require(b,code=20):
 if not b:raise SystemExit(code)
def execute(cmd,cwd,timeout=300,data=None,ok=(0,)):
 r=sp.run(cmd,cwd=cwd,input=data,capture_output=True,timeout=timeout)
 if r.returncode not in ok:
    report=r.stderr+r.stdout
    why=next((w for w in [b'Could not resolve host',b'Permission denied',b'ENOTFOUND',b'ENETUNREACH',b'ETIMEDOUT',b'EACCES',b'EROFS',b'Failed to compile',b'Failed to fetch',b'Type error',b'not found',b'Integrity'] if w in report),b'command')
    print('GRADNJA',Path(cmd[0]).name,why.decode(),r.returncode,flush=True)
    raise SystemExit(23)
 return r.stdout
def head(n):
 url='https://github.com/zeljkobar/'+policy[n]['repo']+'.git'
 sha=execute(['git','ls-remote',url,'refs/heads/main'],'.',35).decode().split()[0]
 require(re.fullmatch('[a-f0-9]{40}',sha))
 return url,sha
def get_tree(repo,v):
 raw=execute(['git','ls-tree','-rz',v],repo)
 tree={}
 for row in raw.split(b'\0'):
    if not row:continue
    meta,name=row.split(b'\t',1)
    name=name.decode()
    mode,kind,h=meta.decode().split()
    require(kind=='blob' and mode in ('100644','100755') and '..' not in Path(name).parts and not name.startswith('/') and '\n' not in name)
    tree[name]=h
 return tree
def validate(n,tree):
 protected=policy[n]['locked']
 for k in set(protected)|{key for key in tree if locked(n,key)}:
    if tree.get(k)!=protected.get(k):require(False,21 if schema(n,k) else 20)
 for k,info in policy[n]['overrides'].items():
    require(k in tree)
    if info['mode']=='fixed':require(tree[k]==info['hash'])
def materialize(n,repo,v,src,params=None,url=None):
 tree=get_tree(repo,v)
 if n==K:
    try:
        data=fetch_approval(repo,v,url,tree,params['baseline'])
    except Exception:
        raise SystemExit(21)
    # The privileged service independently verifies these exact bytes.
    (src.parent/'portal.json').write_text(json.dumps(data))
    policy[n]['locked']=data['files']
 validate(n,tree)
 keys=[k for k in tree if selected(n,k)]
 with tempfile.TemporaryFile() as archive:
    sp.run(['git','--literal-pathspecs','archive','--format=tar',v,'--',*keys],cwd=repo,stdout=archive,check=True,timeout=180)
    archive.seek(0)
    with tarfile.open(fileobj=archive,mode='r:') as t:
        for m in t:
            if m.isdir():continue
            k=m.name
            require(m.isfile() and k in keys)
            p=src/k
            p.parent.mkdir(parents=True,exist_ok=True)
            raw=t.extractfile(m).read()
            require(hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==tree[k])
            p.write_bytes(raw)
 require(all((src/k).is_file() for k in keys))
 for k,info in policy[n]['overrides'].items():
    local=base/'overlay'/n/k
    if tree[k]==info['hash']:shutil.copyfile(local,src/k)
    else:
        # Apply the original recovery changes only if a three-way merge is clean.
        old=base/'base'/n/k
        require(old.is_file())
        result=sp.run(['git','merge-file','-p',str(local),str(old),str(src/k)],capture_output=True,timeout=25)
        require(result.returncode==0)
        (src/k).write_bytes(result.stdout)
 if n==R:
    for p in src.glob('*.html'):
        require(b'contactForm' not in p.read_bytes())
    require(b'wa.me/' in (src/'index.html').read_bytes())
 if n==K:
    for label in ('backup','deploy'):
        require(('summa-'+label+'.sock') in (src/('src/lib/'+label+'-control.ts')).read_text())
def ci(path):
 execute(['npm','ci','--ignore-scripts','--no-audit','--no-fund','--fetch-retries=2'],path,650)
def compile_site(n,src,out):
 def copy(part,key):
    p=src/part
    if p.is_dir():shutil.copytree(p,out/key,symlinks=True)
    else:shutil.copyfile(p,out/key)
 if n==K:
    if sys.argv[1:]!=['portal']:
        ci(src)
        execute(['./node_modules/.bin/prisma','generate'],src,250)
        copy('node_modules/.prisma/client','prisma')
        return
    os.environ.update(NODE_ENV='production',NODE_OPTIONS='--max-old-space-size=5200',RAYON_NUM_THREADS='3',TOKIO_WORKER_THREADS='3')
    with (src.parent/'next.log').open('wb') as log:
        r=sp.run(['npm','run','build'],cwd=src,stdout=log,stderr=sp.STDOUT,timeout=1300)
    require(r.returncode==0,24)
    copy('.next/standalone/.next','next')
    copy('.next/static','next/static')
    for sub,name in [('public','public'),('upustva','upustva'),('src/app/globals.css','globals'),('src/app/stampa/dnevnik-knjizenja/print.css','print')]:copy(sub,name)
    require((out/'next/server/app/admin/sajt/deploy/page.js').is_file())
 elif n==P:
    ci(src/'frontend')
    os.environ['VITE_API_URL']='/api'
    execute(['./node_modules/.bin/vite','build'],src/'frontend')
    copy('frontend/dist','web')
    copy('backend/src','api')
    require((out/'web/index.html').is_file())
 elif n==S:
    for k in ['src','public','protected','app.js','marketing-email.js','email-templates']:copy(k,k)
    for k in ['summasummarum','mojradnik','prijaviradnika']:require((out/'public'/k/'index.html').exists())
 elif n==R:copy('.','web')
 elif n==F:copy('.','docker')
 if n in [S,P]:
    for p in (out/('src' if n==S else 'api')).rglob('*.js'):
        execute(['node','--check',str(p)],src)
    if n==S:execute(['node','--check','app.js'],src)
def main():
 work=Path.cwd()
 params=json.loads((work/'input.json').read_text())
 n=params['site']
 os.environ.clear()
 os.environ.update(PATH='/opt/summa-node/bin:/usr/bin:/bin',HOME=str(work),GIT_TERMINAL_PROMPT='0',GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL='/dev/null',NEXT_TELEMETRY_DISABLED='1',PUPPETEER_SKIP_DOWNLOAD='true',PORTAL_BACKGROUND_DISABLED='true',FISCAL_MAIL_ENABLED='false',BANK_AUTOMATION_ENABLED='false',MAIL_DOCUMENTS_ENABLED='false',SEP_AUTOMATION_ENABLED='false',LANG='C.UTF-8')
 if sys.argv[1:]==['portal']:
    require(n==K)
    compile_site(n,work/'source',work/'result')
    return
 url,v=head(n)
 require(v==params['revision'])
 if v==params['old'] and not params['check']:return
 src=work/'source'
 out=work/'result'
 src.mkdir();out.mkdir()
 repo=work/'git'
 execute(['git','init','--bare',str(repo)],work)
 execute(['git','fetch','--no-tags','--depth=1',url,v],repo,540)
 if v!=params['old']:
    execute(['git','fetch','--no-tags','--depth=150','--filter=blob:none',url,v],repo,420)
    execute(['git','merge-base','--is-ancestor',params['old'],v],repo)
 materialize(n,repo,v,src,params,url)
 compile_site(n,src,out)
if __name__=='__main__':main()
