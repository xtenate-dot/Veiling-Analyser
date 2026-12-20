// Website: geen horizontaal scrollen, lettertypes geladen, alle interne links werken.
// Draaien: node server/kopieer-app.mjs && (cd server/public && python3 -m http.server 8090 &) && node tests/site.test.cjs uitvoer
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const out = process.argv[2];
  const paginas = ['index.html', 'prijzen.html', 'veilinggids/index.html', 'veilinggids/troostwijk.html', 'veilinggids/vavato.html', 'verhalen/margeregeling-of-btw.html', 'over.html', 'hoe-we-rekenen.html', 'en/index.html'];
  let fout = 0;
  for (const [w, h, tag] of [[390, 844, 'tel'], [1280, 900, 'pc']]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.route('https://static.cloudflareinsights.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' })); // bezoekersteller: niet echt laden in de test
    const fouten = [];
    p.on('pageerror', e => fouten.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/api\/reviews|404/.test(m.text())) fouten.push(m.text()); });
    for (const pg of paginas) {
      await p.goto('http://localhost:8090/' + pg);
      await p.evaluate(() => document.fonts.ready);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth);
      const font = await p.evaluate(() => [...document.fonts].some(f => f.family.includes('Bricolage') && f.status === 'loaded'));
      if (sw > w) { console.log('HORIZONTAAL SCROLLEN', tag, pg, sw); fout++; }
      if (!font) { console.log('LETTERTYPE NIET GELADEN', tag, pg); fout++; }
      if (pg === 'index.html' || pg === 'prijzen.html' || pg === 'veilinggids/troostwijk.html') await p.screenshot({ path: out + '/site-' + tag + '-' + pg.replace(/\//g, '_').replace('.html', '') + '.png', fullPage: true });
    }
    const links = await p.evaluate(() => [...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href')));
    if (fouten.length) { console.log('FOUTEN', tag, fouten); fout++; }
  }
  // Tekstcontroles landingspagina
  {
    const q = await b.newPage();
    await q.route('https://static.cloudflareinsights.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    await q.route('**/api/reviews', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ aantal: 0, reviews: [] }) }));
    await q.goto('http://localhost:8090/index.html');
    const voet = await q.innerText('footer.voet');
    if (!/Veiling Analyser is een handelsnaam van Xtenate/.test(voet) || /AnalyserVeiling/.test(voet.replace(/\s+/g, ''))) { console.log('VOETTEKST KLOPT NIET', voet.slice(0, 120)); fout++; }
    await q.waitForTimeout(300);
    if (await q.locator('#reviews').count() || /Wat gebruikers zeggen/.test(await q.innerText('body'))) { console.log('REVIEWSSECTIE STAAT ER ZONDER REVIEWS'); fout++; }
    await q.click('summary:has-text("Haalt een handelaar niet meer dan een particulier?")');
    await q.click('a:has-text("Lees hoe de app rekent.")');
    await q.waitForLoadState();
    if (!/hoe-we-rekenen/.test(q.url()) || !(await q.locator('h1').first().innerText()).trim()) { console.log('FAQ-LINK WERKT NIET', q.url()); fout++; }
    const r2 = await b.newPage();
    await r2.route('https://static.cloudflareinsights.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    await r2.route('**/api/reviews', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ aantal: 1, gemiddelde: 5, uitleg: 'Echte reviews van klanten.', reviews: [{ sterren: 5, tekst: 'Handig', naam: 'Test', datum: 'dec 2026' }] }) }));
    await r2.goto('http://localhost:8090/index.html');
    await r2.waitForSelector('#reviews', { timeout: 3000 }).catch(() => {});
    if (!(await r2.locator('#reviews h2:has-text("Wat gebruikers zeggen")').count())) { console.log('REVIEWSSECTIE VERSCHIJNT NIET MET REVIEWS'); fout++; }
  }
  // Alle interne links bestaan?
  const p = await b.newPage();
  const gezien = new Set(), stuk = [];
  for (const pg of paginas.concat(['veilinggids/hnvi.html','veilinggids/catawiki.html','veilinggids/nedveiling.html','verhalen/index.html','verhalen/opgeld-berekenen.html','verhalen/vijf-dure-fouten.html','en/pricing.html'])) {
    await p.goto('http://localhost:8090/' + pg);
    const hrefs = await p.evaluate(() => [...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href').split('#')[0]));
    for (const h of hrefs) {
      if (!h || gezien.has(h) || h === '/app' || h.startsWith('/app?kies=')) continue; gezien.add(h);
      let pad = h.endsWith('/') ? h + 'index.html' : (/\.\w+$/.test(h) ? h : h + '.html');
      const r = await p.request.get('http://localhost:8090' + pad);
      if (r.status() !== 200) stuk.push(h + ' (' + r.status() + ')');
    }
  }
  console.log('Interne links gecontroleerd:', gezien.size, stuk.length ? 'KAPOT: ' + stuk.join(', ') : 'alles OK');
  console.log(fout || stuk.length ? 'FOUTEN' : 'ALLES OK');
  await b.close();
})();
