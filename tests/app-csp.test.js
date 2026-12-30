// Klikt door de app op veilinganalyser.nl (nagebootst) mét het echte beveiligingsbeleid uit server/public/_headers.
// Draai: node server/kopieer-app.mjs && node server/test/lokaal.mjs 8787 http://localhost:8080 & node tests/app-csp.test.js
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const fs = require('fs'), path = require('path');
const pub = path.join(__dirname, '..', 'server', 'public');
const csp = fs.readFileSync(path.join(pub, '_headers'), 'utf8').match(/Content-Security-Policy: (.*)/)[1];
let fouten = 0;
function check(naam, ok, extra) { console.log((ok ? 'OK   ' : 'FOUT ') + naam + (ok || extra === undefined ? '' : '  → ' + JSON.stringify(extra))); if (!ok) fouten++; }
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } })).newPage();
  page.setDefaultTimeout(6000);
  const schendingen = [], jsFouten = [];
  await page.exposeFunction('meld', x => schendingen.push(x));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', e => window.meld(e.violatedDirective + ' ' + e.blockedURI + ' ' + location.pathname)));
  page.on('pageerror', e => jsFouten.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.host !== 'veilinganalyser.nl') return r.abort();
    if (u.pathname.startsWith('/api/')) {
      const h = Object.assign({}, r.request().headers(), { origin: 'http://localhost:8080' }); delete h.host;
      const res = await fetch('http://localhost:8787' + u.pathname + u.search, { method: r.request().method(), headers: h, body: r.request().postData() || undefined });
      return r.fulfill({ status: res.status, contentType: res.headers.get('content-type'), body: await res.text() });
    }
    let p = path.join(pub, u.pathname === '/app' ? 'app.html' : u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    if (!fs.existsSync(p)) p += '.html';
    if (!fs.existsSync(p)) return r.fulfill({ status: 404, body: '' });
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
    return r.fulfill({ body: fs.readFileSync(p), headers: { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp } });
  });
  const ev = f => page.evaluate(f);
  // Schermen wisselen met een vloeiende overgang, dus even op het resultaat wachten
  const tabIs = tab => page.waitForFunction(t => huidigeTab === t, tab, { timeout: 3000 }).then(() => true, () => false);
  const titel = () => ev(() => document.getElementById('modal').classList.contains('open') ? document.getElementById('modal-title').textContent : '');
  const dicht = () => ev(() => closeModal());
  const stap = async (naam, fn) => { try { await fn(); } catch (e) { check(naam + ' (liep vast)', false, e.message.split('\n')[0]); await dicht().catch(() => {}); } };

  await page.goto('https://veilinganalyser.nl/app'); await page.waitForTimeout(600);
  check('Scriptbeleid zonder unsafe-inline', !/script-src[^;]*unsafe/.test(csp), csp);

  await stap('Account maken', async () => {
    await page.click('#welkom-knoppen >> text=Account maken');
    check('Knop opent het aanmeldvenster', await titel() === 'Account maken', await titel());
    await page.click('#modal-body [data-klik="inloggen"][data-a="inloggen"]');
    check('Tabblad Inloggen werkt', await titel() === 'Inloggen');
    await page.click('#modal-body [data-klik="inloggen"][data-a="registreren"]');
    await page.waitForTimeout(150); // venster zet eerst de cursor in het eerste veld
    await page.fill('#li-email', 'csp' + Date.now() + '@voorbeeld.nl'); await page.fill('#li-ww', 'geheim123');
    await page.press('#li-ww', 'Enter');
    await page.waitForFunction(() => window.account && window.account.email);
    check('Enter in het wachtwoordveld maakt het account', true);
    await dicht();
  });

  await stap('Navigatie', async () => {
    for (const tab of ['overzicht', 'gewonnen', 'handleiding', 'home']) {
      await page.click('.sidebar [data-klik="tab"][data-a="' + tab + '"]');
      check('Menu: ' + tab, await tabIs(tab), await ev(() => huidigeTab));
    }
    const voor = await ev(() => themaActief()); await page.click('.sidebar [data-klik="thema"]');
    check('Thema wisselt', await ev(() => themaActief()) !== voor);
    await page.click('.sidebar [data-klik="toonAccount"]');
    check('Account opent', /account/i.test(await titel()), await titel());
    await page.click('#modal-body [data-klik="vraagVerwijderen"]');
    await page.fill('#vw-ww', 'fout-wachtwoord'); await page.press('#vw-ww', 'Enter'); await page.waitForTimeout(400);
    check('Enter bij account verwijderen bereikt de server', /klopt niet/.test(await ev(() => document.getElementById('modal-body').textContent + document.body.textContent)));
    await dicht();
    await page.click('.sidebar [data-klik="beheerVeilingen"]');
    const rijen = () => page.locator('#modal-body [data-klik="bhVerwijder"]').count();
    const n = await rijen(); await page.click('#modal-body [data-klik="bhVoegToe"]');
    check('Veilinghuis toevoegen', await rijen() === n + 1);
    await page.locator('#modal-body [data-klik="bhVerwijder"]').last().click();
    check('Veilinghuis verwijderen', await rijen() === n);
    await dicht();
  });

  await stap('Lang venster op een telefoon', async () => {
    const tel = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true });
    const t = await tel.newPage();
    await t.route('**/*', r => { const u = new URL(r.request().url()); const f = path.join(pub, u.pathname === '/app' ? 'app.html' : u.pathname); return u.host === 'veilinganalyser.nl' && fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ path: f }) : r.abort(); });
    await t.goto('https://veilinganalyser.nl/app'); await t.waitForTimeout(500);
    await t.evaluate(() => beheerVeilingen()); await t.waitForTimeout(400);
    const m = await t.evaluate(() => { const b = document.getElementById('modal-body'); b.scrollTop = 200; return { kan: b.scrollHeight > b.clientHeight, schoof: b.scrollTop, veld: !!document.activeElement.closest('#modal-body'), pagina: getComputedStyle(document.body).overflow, anim: getComputedStyle(document.querySelector('.modal')).animationName }; });
    check('Veilinghuizen: venster kan schuiven, geen veld vanzelf actief, pagina erachter staat vast', m.kan && m.schoof === 200 && !m.veld && m.pagina === 'hidden' && m.anim === 'vaag', m);
    await t.evaluate(() => closeModal());
    check('Na sluiten schuift de pagina weer', await t.evaluate(() => getComputedStyle(document.body).overflow) !== 'hidden');
    await tel.close();
  });

  await stap('Analyse', async () => {
    await page.click('.sidebar [data-klik="tab"][data-a="home"]');
    await page.fill('#home form input', 'https://www.testveiling.nl/kavel/88');
    await page.press('#home form input', 'Enter');
    await page.waitForSelector('#analyse-result .hero', { timeout: 15000 });
    check('Link plakken op de startpagina en Enter: resultaat', page.url().endsWith('/app'), page.url());
    const r = '#analyse-result ';
    await page.locator(r + '[data-klik="wisselAdvertentie"]').first().click();
    check('Advertentie wegstrepen', /Door jou weggestreept/.test(await page.textContent('#analyse-result')));
    await page.locator(r + '[data-klik="wisselAdvertentie"]', { hasText: 'Toch meetellen' }).click();
    await page.click(r + '.res-bar [data-klik="wijzigBod"]');
    await page.click('#wb-eigen'); check('Soort bod wisselen', await ev(() => document.getElementById('wb-eigen').classList.contains('active')));
    await dicht();
    for (const [actie, naam] of [['kiesGroep', 'Groep'], ['pasTariefAan', 'Kosten aanpassen'], ['vraagFeedback', 'Feedback']]) {
      await page.locator(r + '[data-klik="' + actie + '"]').first().click();
      check(naam + ' opent een venster', (await titel()) !== '', await titel());
      await dicht();
    }
    await ev(() => document.querySelectorAll('#analyse-result details').forEach(d => d.open = true));
    await page.click('#ctl-partij'); await page.fill('#ctl-aantal', '4'); await page.fill('#ctl-stuk', '20');
    check('Partij: totaal rekent mee tijdens typen', /80/.test(await ev(() => document.getElementById('ctl-partij').closest('.card, section, div.ctl, #analyse-result').textContent)));
    await page.click(r + '[data-klik="bewaarControle"]');
    check('Controle opslaan', await ev(() => !!kavels[0].controle));
    await page.click(r + '.res-bar [data-klik="tab"]');
    check('Terug naar Mijn kavels', await tabIs('overzicht'));
  });

  await stap('Overzicht', async () => {
    await page.fill('[data-invoer="setZoek"]', 'zzzz-bestaat-niet'); await page.waitForTimeout(300);
    check('Zoeken filtert', await page.locator('.kavel-row').count() === 0);
    await page.fill('[data-invoer="setZoek"]', ''); await page.waitForTimeout(300);
    await page.selectOption('[data-wijzig="setSorteer"]', { index: 1 });
    await page.click('[data-klik="toggleSelectie"]');
    await page.click('[data-klik="allesAanvinken"]');
    check('Alles aanvinken', await ev(() => geselecteerd.size > 0));
    const n = await ev(() => geselecteerd.size);
    await ev(() => document.querySelector('.kavel-row a[data-stop]').addEventListener('click', e => e.preventDefault()));
    await page.click('.kavel-row a[data-stop]');
    check('Link "Bekijk kavel" vinkt de kaart niet aan of uit', await ev(() => geselecteerd.size) === n);
  });

  await stap('Vreemde code', async () => {
    await ev(() => { const d = document.createElement('div'); d.innerHTML = '<img src="/bestaat-niet" onerror="window.gehackt=1">'; document.body.appendChild(d); });
    await page.waitForTimeout(400);
    check('Ingevoegde code wordt niet uitgevoerd', await ev(() => !window.gehackt));
  });
  const verwacht = schendingen.filter(x => /^script-src-attr inline/.test(x));
  check('Alleen die ene ingevoegde code is geblokkeerd', verwacht.length === 1 && schendingen.length === 1, schendingen);

  schendingen.length = 0;
  await stap('Website', async () => {
    for (const u of ['/', '/en/', '/prijzen', '/voorwaarden', '/privacy', '/veilinggids/nedveiling']) { await page.goto('https://veilinganalyser.nl' + u); await page.waitForTimeout(400); }
  });
  check('Website: niets geblokkeerd', schendingen.length === 0, schendingen);
  check('Geen JavaScript-fouten', jsFouten.length === 0, jsFouten);
  await browser.close();
  console.log(fouten ? fouten + ' FOUT(EN)' : 'ALLES OK');
  process.exit(fouten ? 1 : 0);
})();
