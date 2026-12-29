// Verkoop- en verzendkosten bij een analyse: eigen bedrag per kavel, 0 = bewust geen kosten, leeg = standaardinstelling
// Start de server met: node server/test/lokaal.mjs 8787 http://localhost:8080
// De nagebootste AI geeft verkoopprijs €80, bod €40, opgeld 17%, btw 21%; gewenste marge 20% → zonder verkoopkosten max. bod €45
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
let fouten = 0;
function check(naam, ok, extra) { console.log((ok ? 'OK   ' : 'FOUT ') + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!ok) fouten++; }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const jsFouten = []; page.on('pageerror', e => jsFouten.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: "window.VA_CONFIG = { api: 'http://localhost:8787' };" }));
  await page.goto('http://localhost:8080/app.html');
  await page.waitForFunction(() => window.serverInfo);
  await page.click('#welkom-knoppen >> text=Account maken');
  await page.fill('#li-email', 'vk' + Date.now() + '@voorbeeld.nl'); await page.fill('#li-ww', 'geheim123');
  await page.click('#modal-actions .btn-primary');
  await page.waitForFunction(() => window.account && window.account.email);
  const analyse = async (url, vk) => {
    await page.evaluate(() => { resetFormulier(); nieuwKavel(); });
    await page.fill('#kavel-url', url);
    if (vk !== undefined) await page.fill('#verkoopkosten-in', vk);
    await page.click('#analyse-btn');
    await page.waitForSelector('#analyse-result .hero', { timeout: 15000 });
    return page.evaluate(() => kavels[0]);
  };
  // Ongeldig bedrag: melding en geen analyse
  await page.evaluate(() => nieuwKavel());
  check('Veld Verkoop- en verzendkosten staat op het formulier', await page.waitForSelector('#verkoopkosten-in', { state: 'visible', timeout: 5000 }).then(() => true, () => false));
  await page.fill('#kavel-url', 'https://www.testveiling.nl/kavel/88');
  await page.fill('#verkoopkosten-in', 'veel');
  await page.click('#analyse-btn');
  check('Ongeldig bedrag: duidelijke melding', /bedrag tussen 0 en 5\.000/.test(await page.textContent('#analyse-err')) && await page.evaluate(() => kavels.length === 0 && account.gebruikt === 0));

  // 1. Eigen bedrag €12: (80 × 0,8 − 12) / 1,4157 = 36,7 → max. bod €36
  let k = await analyse('https://www.testveiling.nl/kavel/88', '12');
  check('Eigen verkoopkosten €12 worden bij het kavel bewaard', k.verkoopkosten === 12, k.verkoopkosten);
  check('Maximaal bod daalt van €45 naar €36', k.maxBod === 36, k.maxBod);
  check('Marge houdt rekening met de verkoopkosten: 80 − 56,628 − 12 = 11,372', Math.abs(k.kosten.marge - 11.372) < 1e-9, k.kosten.marge);
  check('Uitslag noemt de verkoopkosten', /12/.test(await page.textContent('#analyse-result')) && /verkoopkosten/i.test(await page.textContent('#analyse-result')));
  // Opnieuw analyseren neemt het bedrag over in het formulier
  await page.evaluate(() => heranalyseer(0));
  check('Opnieuw analyseren vult het bedrag weer in', (await page.inputValue('#verkoopkosten-in')) === '12', await page.inputValue('#verkoopkosten-in'));

  // Standaardinstelling €10 per kavel
  await page.evaluate(() => bewaarInst({ doelmarge: 0.2, verkoopkosten: 10, verzend: 0, reparatie: 0, platform: 0, model: getInst().model }));
  // 2. 0 ingevuld: bewust geen kosten, ondanks de instelling → €45
  k = await analyse('https://www.testveiling.nl/kavel/89', '0');
  check('0 ingevuld: geen verkoopkosten, ondanks standaard €10', k.verkoopkosten === 0 && k.maxBod === 45, [k.verkoopkosten, k.maxBod]);
  const uitslag = await page.textContent('#analyse-result');
  check('Bij €0: uitslag zegt dat verkoopkosten niet zijn meegeteld', /niet meegeteld/.test(uitslag) && /Zonder verkoop- en verzendkosten/.test(uitslag));
  check('Uitslag waarschuwt btw-plichtige ondernemers', /Btw-plichtige ondernemer\?/.test(uitslag));
  // 3. Leeg: standaardinstelling €10 → (64 − 10) / 1,4157 = 38,1 → €38
  k = await analyse('https://www.testveiling.nl/kavel/90');
  check('Leeg: de standaardinstelling (€10) geldt', k.verkoopkosten == null && k.maxBod === 38, [k.verkoopkosten, k.maxBod]);

  check('Geen JavaScript-fouten', jsFouten.length === 0, jsFouten);
  await b.close();
  console.log(fouten ? '\n' + fouten + ' FOUT(EN)' : '\nALLES OK'); process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
