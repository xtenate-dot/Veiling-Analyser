// Foto's bij een analyse: ze gaan echt mee naar de AI, het resultaat toont wat er te zien was,
// en foto's die niet kunnen meegaan (te veel, onleesbaar) worden gemeld in plaats van stilletjes genegeerd.
// Start de server met: node server/test/lokaal.mjs 8787 http://localhost:8080
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
let fouten = 0;
function check(naam, ok, extra) { console.log((ok ? 'OK   ' : 'FOUT ') + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!ok) fouten++; }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const png = n => ({ name: 'foto' + n + '.png', mimeType: 'image/png', buffer: PNG });
const kapot = { name: 'kapot.heic', mimeType: 'image/png', buffer: Buffer.from('dit is geen afbeelding') };
const info = async () => (await fetch('http://localhost:8787/__test/foto-info')).json();
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const jsFouten = []; page.on('pageerror', e => jsFouten.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: "window.VA_CONFIG = { api: 'http://localhost:8787' };" }));
  await page.goto('http://localhost:8080/app.html');
  await page.waitForFunction(() => window.serverInfo);
  await page.click('#welkom-knoppen >> text=Account maken');
  await page.fill('#li-email', 'fotos' + Date.now() + '@voorbeeld.nl'); await page.fill('#li-ww', 'geheim123');
  await page.click('#modal-actions .btn-primary');
  await page.waitForFunction(() => window.account && window.account.email);
  const toasts = () => page.evaluate(() => Array.from(document.querySelectorAll('.toast, #toast, [role=status]')).map(e => e.textContent).join(' | '));

  // 1. Twee foto's met een link: ze komen aan bij de AI en het resultaat toont wat er te zien was
  await page.evaluate(() => nieuwKavel());
  await page.setInputFiles('#foto-input', [png(1), png(2)]);
  await page.waitForFunction(() => imgs.length === 2);
  check('Twee voorbeeldfoto\'s zichtbaar', (await page.$$('#previews .prev')).length === 2);
  await page.fill('#kavel-url', 'https://www.testveiling.nl/kavel/88');
  await page.click('#analyse-btn');
  await page.waitForSelector('#analyse-result .hero', { timeout: 15000 });
  const i1 = await info();
  check('De AI kreeg 2 foto\'s', i1.beelden === 2, i1);
  check('Resultaat toont "Gezien op je foto\'s" met het gebrek', /Gezien op je foto/.test(await page.textContent('#analyse-result')) && /kras op de behuizing/.test(await page.textContent('#analyse-result')));
  check('Resultaat bewaart 2 foto\'s bij het kavel', await page.evaluate(() => kavels[0].pagina && kavels[0].pagina.foto && kavels[0].pagina.foto.aantal === 2));

  // 2. Zes foto's tegelijk: hooguit 4, met een melding
  await page.evaluate(() => { resetFormulier(); nieuwKavel(); });
  await page.setInputFiles('#foto-input', [1, 2, 3, 4, 5, 6].map(png));
  await page.waitForFunction(() => imgs.length >= 4);
  await page.waitForTimeout(400);
  check('Hooguit 4 foto\'s worden toegevoegd', await page.evaluate(() => imgs.length === 4) && (await page.$$('#previews .prev')).length === 4);
  check('Melding dat er hooguit 4 kunnen', /hooguit 4 foto/.test(await toasts()), await toasts());
  await page.setInputFiles('#foto-input', [png(7)]); await page.waitForTimeout(300);
  check('Een vijfde foto erbij wordt geweigerd met melding', await page.evaluate(() => imgs.length === 4));

  // 3. Alleen een onleesbare foto, geen link: duidelijke fout, geen analyse en geen tegoed gebruikt
  await page.evaluate(() => { resetFormulier(); nieuwKavel(); });
  const voor = await page.evaluate(() => account.gebruikt + '/' + account.tegoed);
  await page.setInputFiles('#foto-input', [kapot]);
  await page.waitForFunction(() => imgs.length === 1);
  await page.click('#analyse-btn');
  await page.waitForSelector('#analyse-err', { state: 'visible', timeout: 8000 });
  check('Alleen onleesbare foto: duidelijke fout zonder omhaal', !/mislukt/.test(await page.textContent('#analyse-err')) && /Geen van de foto.s kon worden gelezen/.test(await page.textContent('#analyse-err')), await page.textContent('#analyse-err'));
  check('Geen tegoed gebruikt', (await page.evaluate(() => account.gebruikt + '/' + account.tegoed)) === voor);

  // 4. Een goede en een onleesbare foto met link: analyse gaat door met 1 foto en meldt dat
  await page.evaluate(() => { resetFormulier(); nieuwKavel(); });
  await page.setInputFiles('#foto-input', [png(1), kapot]);
  await page.waitForFunction(() => imgs.length === 2);
  await page.fill('#kavel-url', 'https://www.testveiling.nl/kavel/89');
  await page.click('#analyse-btn');
  await page.waitForSelector('#analyse-result .hero', { timeout: 15000 });
  const i2 = await info();
  check('De AI kreeg alleen de goede foto', i2.beelden === 1, i2);
  check('Melding dat 1 foto niet kon worden gelezen', /1 foto kon niet worden gelezen/.test(await toasts()), await toasts());

  check('Geen JavaScript-fouten', jsFouten.length === 0, jsFouten);
  await b.close();
  console.log(fouten ? '\n' + fouten + ' FOUT(EN)' : '\nALLES OK'); process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
