// Veilingkosten: Catawiki rekent met 9% + € 3 inclusief btw en valt niet terug op de algemene standaard (18% + 21% btw).
// Draaien: python3 -m http.server 8080 (in de hoofdmap), dan: node tests/app-catawiki.test.js
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
let fouten = 0;
function check(naam, ok, extra) { console.log((ok ? 'OK   ' : 'FOUT ') + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!ok) fouten++; }
const dicht = (a, b) => Math.abs(a - b) < 0.005;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const jsFouten = []; page.on('pageerror', e => jsFouten.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('http://localhost:8080/app.html');
  await page.waitForFunction(() => typeof detecteerVeiling === 'function');

  const t = await page.evaluate(() => detecteerVeiling('https://www.catawiki.com/nl/l/123456-iphone-13'));
  check('Catawiki wordt herkend met 9% opgeld, € 3 vast en geen btw erbovenop', t.naam === 'Catawiki' && t.opgeld === 0.09 && t.vast === 3 && t.regeling === 'geen' && t.bron === 'huis', t);
  const kosten = await page.evaluate(() => berekenKosten(100, normTarief(detecteerVeiling('https://www.catawiki.com/nl/l/1'))).totaal);
  check('Bod € 100 kost in totaal € 112 (9% + € 3, zoals de help-pagina van Catawiki)', dicht(kosten, 112), kosten);
  const kosten2 = await page.evaluate(() => berekenKosten(250, normTarief(detecteerVeiling('https://www.catawiki.com/en/l/2'))).totaal);
  check('Bod € 250 kost € 275,50', dicht(kosten2, 275.5), kosten2);
  const max = await page.evaluate(() => afrondBod(bodVoorTotaal(112, normTarief(detecteerVeiling('https://www.catawiki.com/nl/l/1')))));
  check('Omgekeerd: voor een totaal van € 112 mag je € 100 bieden (geen rekenfout van een euro)', max === 100, max);
  check('Afronden: 99,5 blijft 99', await page.evaluate(() => afrondBod(99.5)) === 99);
  const oud = await page.evaluate(() => berekenKosten(100, normTarief({ opgeld: 0.18, btw: 0.21, vast: 0, regeling: 'volledig' })).totaal);
  check('Ter vergelijking: de oude terugval gaf € 142,78 (27% te hoog)', dicht(oud, 142.78), oud);
  check('Catawiki staat als bevestigd bij de bron', await page.evaluate(() => bronLabel(huisOpNaam('Catawiki'))) === 'bevestigd');
  check('Troostwijk blijft "niet geverifieerd"', await page.evaluate(() => bronLabel(huisOpNaam('Troostwijk'))) === 'niet geverifieerd');
  check('Een onbekend huis valt nog terug op de standaard', (await page.evaluate(() => detecteerVeiling('https://www.onbekendeveiling.nl/kavel/1'))).bron === 'standaard');

  // Het formulier toont de juiste waarden voor een Catawiki-link
  await page.evaluate(() => nieuwKavel());
  await page.fill('#kavel-url', 'https://www.catawiki.com/nl/l/777-horloge');
  await page.evaluate(() => syncVeilingVelden());
  const velden = await page.evaluate(() => ({ o: document.getElementById('vk-opgeld').value, v: document.getElementById('vk-vast').value, r: document.getElementById('vk-regeling').value, hint: document.querySelector('.veiling-hint').textContent }));
  check('Formulier: 9% opgeld, € 3 vast, regeling "Geen btw"', velden.o === '9' && velden.v === '3' && velden.r === 'geen', velden);
  check('Hint noemt het vaste bedrag en geen waarschuwing "niet geverifieerd"', /€ 3 vast/.test(velden.hint) && !/niet geverifieerd/.test(velden.hint), velden.hint);

  // Eerder bewaarde instellingen (zonder Catawiki) krijgen Catawiki erbij; wie het zelf verwijderde houdt het weg
  await page.evaluate(() => localStorage.setItem('va_veilingen', JSON.stringify({ huizen: [{ naam: 'HNVI', match: 'hnvi.nl', opgeld: 0.2, btw: 0.21, vast: 0, regeling: 'volledig' }], standaard: { opgeld: 0.18, btw: 0.21, vast: 0, regeling: 'volledig' } })));
  await page.reload(); await page.waitForFunction(() => typeof detecteerVeiling === 'function');
  const namen = await page.evaluate(() => getVeilingCfg().huizen.map(h => h.naam + ':' + h.opgeld));
  check('Oude bewaarde lijst: eigen HNVI-waarde blijft, Catawiki komt erbij', namen.includes('HNVI:0.2') && namen.includes('Catawiki:0.09') && !namen.some(n => n.startsWith('Troostwijk')), namen);
  await page.evaluate(() => { const c = getVeilingCfg(); c.huizen = c.huizen.filter(h => h.naam !== 'Catawiki'); bewaarVeilingCfg(c); });
  await page.reload(); await page.waitForFunction(() => typeof detecteerVeiling === 'function');
  check('Zelf verwijderd: Catawiki komt niet terug', !(await page.evaluate(() => getVeilingCfg().huizen.map(h => h.naam))).includes('Catawiki'));
  check('Geen JavaScript-fouten', jsFouten.length === 0, jsFouten);
  await b.close();
  console.log(fouten ? '\n' + fouten + ' FOUT(EN)' : '\nALLES OK');
  process.exit(fouten ? 1 : 0);
})();
