// Toegang aanvragen: aanvraagscherm, mail aan de eigenaar, goedkeuren, persoonlijke code via de link uit de mail
// Start de server met: ZONDER_BETALEN=1 MET_EMAIL=1 UITNODIGINGSCODE=test123 EIGENAAR_EMAIL=baas@test.nl
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
let fouten = 0;
function check(naam, ok, extra) { console.log((ok ? 'OK   ' : 'FOUT ') + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!ok) fouten++; }
const mails = async () => (await fetch('http://localhost:8787/__test/mails')).json();
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const jsFouten = []; page.on('pageerror', e => jsFouten.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: "window.VA_CONFIG = { api: 'http://localhost:8787' };" }));
  await page.goto('http://localhost:8080/app.html');
  await page.waitForFunction(() => window.serverInfo);
  await page.click('#welkom-knoppen >> text=Account maken');
  check('Registratie toont de link Toegang aanvragen', await page.isVisible('text=Vraag toegang aan'));
  await page.click('text=Vraag toegang aan');
  check('Aanvraagscherm met e-mailveld', await page.isVisible('#tg-email'));
  await page.fill('#tg-email', 'geen-adres');
  await page.click('#modal-actions .btn-primary'); await page.waitForTimeout(300);
  check('Ongeldig adres: melding, scherm blijft open', /geldig e-mailadres/.test(await page.textContent('#tg-err')));
  const voor = (await mails()).length;
  await page.fill('#tg-email', 'tester@voorbeeld.nl');
  await page.click('#modal-actions .btn-primary');
  await page.waitForSelector('text=Aanvraag verstuurd', { timeout: 5000 });
  const na = (await mails()).slice(voor);
  check('Eigenaar krijgt precies één mail met knoplink', na.length === 1 && na[0].to[0] === 'baas@test.nl' && /toegang-keuren/.test(na[0].text), na.map(m => m.subject));
  const link = na[0].text.match(/http:\/\/localhost:8787\/api\/toegang-keuren\?[^\s]+/)[0];
  const [, e, t] = link.match(/e=([^&]+)&t=(\w+)/);
  const g = await fetch(link);
  check('Link openen toont een knop en stuurt nog niets', g.status === 200 && /Uitnodiging sturen/.test(await g.text()) && (await mails()).length === voor + 1);
  const p = await fetch('http://localhost:8787/api/toegang-keuren', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'e=' + e + '&t=' + t });
  check('Goedkeuren verstuurt de uitnodiging', p.status === 200 && /Uitnodiging verstuurd/.test(await p.text()));
  const alle = await mails();
  const uitn = alle[alle.length - 1];
  const code = (uitn.text.match(/uitnodiging=([0-9A-F]{8})/) || [])[1];
  check('Aanvrager krijgt een persoonlijke code', uitn.to[0] === 'tester@voorbeeld.nl' && !!code, uitn.text);
  // Link uit de mail openen: velden worden ingevuld
  await page.goto('http://localhost:8080/app.html?uitnodiging=' + code + '&email=tester%40voorbeeld.nl');
  await page.waitForSelector('#li-code', { timeout: 5000 });
  check('Link uit de mail vult e-mailadres en code in', (await page.inputValue('#li-email')) === 'tester@voorbeeld.nl' && (await page.inputValue('#li-code')) === code);
  check('Code staat niet meer in de adresbalk', !/uitnodiging=/.test(page.url()), page.url());
  await page.fill('#li-ww', 'geheim123');
  await page.click('#modal-actions .btn-primary');
  await page.waitForFunction(() => window.account && window.account.email === 'tester@voorbeeld.nl', null, { timeout: 8000 });
  check('Account gemaakt met de persoonlijke code', true);
  check('Geen JavaScript-fouten', jsFouten.length === 0, jsFouten);
  await b.close();
  console.log(fouten ? '\n' + fouten + ' FOUT(EN)' : '\nALLES OK'); process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
