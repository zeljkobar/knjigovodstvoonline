from pathlib import Path
import re
K='knjigovodstvoonline'
S='summasummarum'
P='spedicija'
F='fiscal-api'
R='royalservices'
SUMMA_DOWNLOAD='public/summasummarum/downloads/bank-statement-downloader.zip'
def schema(n,p):
    return p.startswith(('prisma/','backend/prisma/','database/')) or '/Migrations/' in p or p.lower().endswith(('.sql','.prisma'))
def locked(n,p):
    if n==P and p in ('backend/src/middleware/auth.js','backend/src/services/auth.service.js'):return True
    if n==S and p in (SUMMA_DOWNLOAD,'src/controllers/authController.js','src/routes/adminRoutes.js'):return True
    return schema(n,p) or Path(p).name in ('package.json','package-lock.json','next.config.ts','tsconfig.json','Dockerfile','.dockerignore','global.json','Summa.Fiscal.sln','docker-entrypoint.sh','vite.config.js') or p.endswith(('.csproj','/appsettings.json')) or n==K and (p.startswith(('src/app/admin/sajt/','src/lib/backup-','src/lib/deploy-')) or p in ('src/lib/sep-automation.ts','src/lib/sep-automation-policy.ts','src/lib/sep-notification.ts','src/lib/sep-office.ts','src/lib/sep-client.ts','src/lib/sep-transport.ts','src/lib/admin-confirmation.ts','src/lib/invoice-import-service.ts','src/instrumentation.ts','src/lib/dokumentacija-onedrive.ts','src/lib/fiscal-admin-api.ts','src/lib/auth.ts'))
def selected(n,p):
    if n==P and p.startswith('backend/src/') and p.endswith('.test.js'):return False
    if n==S and p==SUMMA_DOWNLOAD:return True
    top=p.split('/')[0]
    if any(part.startswith('.') and part not in ('.dockerignore','.eslintrc.json','.htaccess') or part=='node_modules' for part in Path(p).parts):return False
    if p.lower().endswith(('.env','.key','.crt','.pem','.pfx','.p12','.age','.csv','.sql','.zip','.py','.map')):return False
    if n==K:return top in ('src','public','upustva','package.json','package-lock.json','tsconfig.json','next.config.ts','.eslintrc.json') or p in ('prisma/schema.prisma','scripts/check-pdf-runtime.cjs')
    if n==S:return top in ('app.js','src','protected','public','marketing-email.js','email-templates','package.json','package-lock.json')
    if n==R:return (top in ('css','images','js') or '/' not in p) and p!='thank-you.html' and p.lower().endswith(('.css','.png','.jpg','.webp','.jpeg','.js','.html','.ico','.svg','.avif','.xml','.woff2')) or p=='robots.txt'
    if n==P:return p.startswith(('frontend/src/','backend/src/','frontend/public/')) or p in ('frontend/index.html','frontend/vite.config.js','frontend/package.json','frontend/package-lock.json','package.json')
    if n==F:return p in ('Dockerfile','global.json','.dockerignore','Summa.Fiscal.sln','deploy/docker-entrypoint.sh','src/Summa.Fiscal.Api/appsettings.json','src/Summa.Fiscal.Worker/appsettings.json') or (top in ('src','tests') and p.endswith(('.cs','.csproj','.xsd')))
