// De oude GitHub Pages-app stuurt door naar veilinganalyser.nl en toont geen API-sleutelbanner; andere adressen niet.
// Draaien: node tests/oude-pages.test.js (geen server nodig: de adressen worden nagebootst)
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const fs = require('fs'), path = require('path');
const map = path.join(__dirname, '..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
let fouten = 0;
function check(naam, ok, extra) { console.log((ok ? 'OK   ' : 'FOUT ') + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!ok) fouten++; }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ serviceWorkers: 'block' });
  const bestand = weg => r => { const p = path.join(map, decodeURIComponent(new URL(r.request().url()).pathname).replace(weg, '')); return fs.existsSync(p) && fs.statSync(p).isFile() ? r.fulfill({ body: fs.readFileSync(p), contentType: TYPE[path.extname(p)] || 'text/plain' }) : r.fulfill({ status: 404, body: '' }); };
  await ctx.route('**/*', r => r.abort());
  await ctx.route('https://xtenate-dot.github.io/**', bestand('/Veiling-Analyser/'));
  await ctx.route('https://voorbeeld.test/**', bestand('/'));
  await ctx.route('https://veilinganalyser.nl/**', r => r.fulfill({ body: '<title>nieuw</title>', contentType: 'text/html' }));
  for (const pg of ['app.html', 'index.html']) {
    const p = await ctx.newPage();
    await p.goto('https://xtenate-dot.github.io/Veiling-Analyser/' + pg).catch(() => {});
    await p.waitForURL('https://veilinganalyser.nl/app', { timeout: 5000 }).catch(() => {});
    check('Oude adres /' + pg + ' stuurt door naar veilinganalyser.nl/app', p.url() === 'https://veilinganalyser.nl/app', p.url());
    await p.close();
  }
  const p = await ctx.newPage();
  await p.goto('https://voorbeeld.test/app.html');
  await p.waitForFunction(() => typeof detecteerVeiling === 'function');
  check('Een ander adres wordt niet doorgestuurd', p.url() === 'https://voorbeeld.test/app.html' && await p.evaluate(() => document.documentElement.style.display !== 'none'), p.url());
  await b.close();
  console.log(fouten ? '\n' + fouten + ' FOUT(EN)' : '\nALLES OK');
  process.exit(fouten ? 1 : 0);
})();
