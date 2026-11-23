/* eslint-disable @typescript-eslint/no-require-imports -- Deployment runtime check. */
// Run as the same OS user and from the same directory as the application.
require('@next/env').loadEnvConfig(process.cwd());
(async () => {
  const { default: puppeteer } = await import('puppeteer');
  let browser;
  try {
    browser = await puppeteer.launch({ headless: true, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined, timeout: 30000 });
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setContent('<!doctype html><meta charset="utf-8"><h1>PDF provjera čćšžđ</h1>');
    const bytes = await page.pdf({ format: 'A4', timeout: 30000 });
    if (Buffer.from(bytes).subarray(0, 5).toString() !== '%PDF-') throw Error('Invalid PDF output');
    console.log('PDF runtime: Chrome launch and PDF generation PASS');
  } finally {
    await browser?.close();
  }
})().catch(error => {
  console.error('PDF runtime FAILED:', error instanceof Error ? error.message : 'Unknown error');
  console.error('Provjerite Chrome instalaciju, Linux biblioteke i sandbox za korisnika deploy. PUPPETEER_EXECUTABLE_PATH mora biti dostupan i PM2 procesu.');
  process.exitCode = 1;
});
