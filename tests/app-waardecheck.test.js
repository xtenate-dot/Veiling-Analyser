// Waardecheck: foto erin, tweedehands waarde eruit; daarna met één knop een maximaal veilingbod, en een fout melden.
// Start de server met: node server/test/lokaal.mjs 8787 http://localhost:8080
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
let fouten = 0;
function check(naam, ok, extra) { console.log((ok ? 'OK   ' : 'FOUT ') + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!ok) fouten++; }
const info = async () => (await fetch('http://localhost:8787/__test/foto-info')).json();
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })).newPage();
  const jsFouten = []; page.on('pageerror', e => jsFouten.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: "window.VA_CONFIG = { api: 'http://localhost:8787' };" }));
  let aanvragen = []; page.on('request', r => { if (r.url().endsWith('/api/analyse')) aanvragen.push(r.postDataJSON()); });
  const shots = process.argv[2];
  const shot = async n => { if (shots) await page.screenshot({ path: shots + '/waarde-' + n + '.png', fullPage: true }); };
  await page.goto('http://localhost:8080/app.html');
  await page.waitForFunction(() => window.serverInfo);
  await page.click('#welkom-knoppen >> text=Account maken');
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'li-email');
  await page.fill('#li-email', 'waarde' + Date.now() + '@voorbeeld.nl'); await page.fill('#li-ww', 'geheim123');
  await page.click('#modal-actions .btn-primary');
  await page.waitForFunction(() => window.account && window.account.email);

  await page.evaluate(() => nieuwKavel());
  await page.click('#modus-waarde');
  check('Waardecheck heeft geen link, bod of opgeld', !(await page.isVisible('#kavel-url')) && !(await page.isVisible('#huidig-bod')) && !(await page.isVisible('#vk-opgeld')));
  await page.click('#w-btn');
  check('Zonder foto: melding, niets verstuurd', /foto/.test(await page.textContent('#w-err')) && aanvragen.length === 0);
  const foto = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#357'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#fc0'; g.fillRect(300, 300, 900, 500); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  await page.setInputFiles('#w-foto-input', [{ name: 'a.png', mimeType: 'image/png', buffer: foto }]);
  await page.waitForFunction(() => wFotos.length === 1);
  check('Foto zichtbaar, en niet in het kavelformulier', (await page.$$('#w-previews .prev')).length === 1 && (await page.$$('#previews .prev')).length === 0);
  await page.click('#w-staat-defect');
  await shot('1-invoer');
  await page.evaluate(() => { waardecheck(); waardecheck(); });
  await page.waitForSelector('#w-resultaat .w-waarde', { timeout: 20000 });
  check('Dubbel starten geeft één aanvraag', aanvragen.length === 1, aanvragen.length);
  const a = aanvragen[0];
  check('Verstuurd: alleen foto en staat, geen link', a.url === '' && a.staat === 'defect' && a.fotos.length === 1, [a.url, a.staat, a.fotos.length]);
  const i1 = await info();
  check('De prijzenzoeker krijgt de staat van de eigenaar', i1.staat === 'Staat volgens de eigenaar: defect', i1);
  // De nepadvertenties zijn werkende exemplaren: bij een defect artikel mag daar geen bedrag uit komen
  check('Defect zonder defecte advertenties: onvoldoende, geen bedrag en geen biedknop', (await page.textContent('#w-resultaat .w-waarde')) === 'Onvoldoende' && !(await page.$('[data-klik="wNaarBod"]')));
  check('Waardecheck spreekt over een artikel, niet over een kavel', !/(het|dit) kavel/i.test(await page.textContent('#w-resultaat')));
  check('Ook dan is de feedbackknop er', !!(await page.$('[data-klik="wFeedback"]')));
  await shot('2-onvoldoende');

  await page.click('[data-klik="wNieuw"]');
  check('Nieuwe check begint leeg', (await page.$$('#w-previews .prev')).length === 0 && await page.isVisible('#w-form'));
  await page.setInputFiles('#w-foto-input', [{ name: 'a.png', mimeType: 'image/png', buffer: foto }]);
  await page.waitForFunction(() => wFotos.length === 1);
  await page.click('#w-btn');
  await page.waitForSelector('#w-resultaat .w-waarde', { timeout: 20000 });
  const waarde = await page.textContent('#w-resultaat .w-waarde');
  check('Werkend: tweedehands waarde getoond', /€\s?80/.test(waarde), waarde);
  check('Niet in Mijn kavels gezet', await page.evaluate(() => kavels.length === 0));
  check('Geen opgeld of bod in het resultaat', !/opgeld|Huidig bod|Bied maximaal/.test(await page.textContent('#w-resultaat')));
  await shot('3-resultaat');

  await page.click('[data-klik="wFeedback"]');
  check('Feedback: geen keuze over veilingkosten', (await page.$$('#fb-soort option')).length === 3);
  await page.fill('#fb-tekst', 'dit model is meer waard');
  const fb = page.waitForResponse(r => r.url().endsWith('/api/feedback'));
  await page.click('#modal-actions .btn-primary');
  const fr = await fb;
  check('Feedback verstuurd', fr.status() === 200 && /^Waardecheck: /.test(fr.request().postDataJSON().product), [fr.status(), fr.request().postDataJSON().product]);

  await page.reload(); await page.waitForFunction(() => window.account && window.account.email);
  await page.evaluate(() => nieuwKavel()); await page.click('#modus-waarde');
  check('Na herladen staat het resultaat er nog', /€\s?80/.test(await page.textContent('#w-resultaat .w-waarde')));

  const voor = aanvragen.length;
  await page.click('[data-klik="wNaarBod"]');
  await page.waitForSelector('#pt-huis', { state: 'visible' });
  check('Kosten openen: alleen veilinghuis, opgeld en btw kiezen', true);
  await page.selectOption('#pt-huis', 'HNVI');
  await shot('4-kosten');
  await page.click('#modal-actions .btn-primary');
  await page.waitForFunction(() => !document.getElementById('modal').classList.contains('open'));
  const k = await page.evaluate(() => ({ n: kavels.length, gem: verkoopprijsVan(kavels[0]), max: kavels[0].maxBod, veiling: kavels[0].veiling }));
  check('Waarde staat in de calculator met maximaal bod voor HNVI', k.n === 1 && k.gem === 80 && k.max > 0 && k.max < 80 && k.veiling === 'HNVI', k);
  check('Resultaat toont het maximale bod', /Bied maximaal/.test(await page.textContent('#analyse-result')));
  const res = await page.textContent('#analyse-result');
  check('Geen verzonnen bod of sluiting bij een foto', await page.evaluate(() => !kavels[0].huidig_bod && !kavels[0].pagina.sluit) && /Nog geen bod bekend/.test(res) && !/Sluit /.test(res));
  check('Staat staat er als die van jou', /Staat volgens jou: gebruikt/.test(res));
  check('Kostte geen nieuwe analyse', aanvragen.length === voor);
  await shot('5-bod');
  await page.click('#modus-waarde'); await page.click('[data-klik="wNaarBod"]');
  await page.waitForSelector('#pt-huis', { state: 'visible' });
  check('Nog een keer tikken maakt geen tweede kavel', await page.evaluate(() => kavels.length === 1));
  await page.click('#modal-actions >> text=Annuleren');

  // Op de computer staat de waardecheck ook in het menu en op Home
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.click('.nav-item[data-tab="home"]');
  check('Home heeft een snelkoppeling naar de waardecheck', await page.locator('#home [data-klik="openWaardecheck"]').isVisible());
  await page.click('#nav-waarde');
  check('Menu: Waardecheck opent en licht op', await page.locator('#waarde-deel').isVisible() && await page.locator('#nav-waarde.active').count() === 1 && await page.locator('.nav-item[data-tab="analyse"].active').count() === 0);
  await page.click('.nav-item[data-tab="analyse"]');
  check('Menu: Kavel analyseren gaat terug naar het kavelformulier', await page.locator('#kavel-deel').isVisible() && await page.locator('#nav-waarde.active').count() === 0);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.evaluate(() => uitloggen());
  await page.waitForFunction(() => !window.account);
  check('Na uitloggen is de waardecheck gewist', await page.evaluate(() => wCheck === null && !sessionStorage.getItem('va_waarde')));

  check('Geen JavaScript-fouten', jsFouten.length === 0, jsFouten);
  await b.close();
  console.log(fouten ? '\n' + fouten + ' FOUT(EN)' : '\nALLES OK'); process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
