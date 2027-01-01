// Bouwt de website (Nederlands en Engels) naar site/www. Draai: node site/maak.mjs
// De Worker serveert site/www vanaf de hoofdmap van veilinganalyser.nl; de app staat op /app.
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = dirname(fileURLToPath(import.meta.url));
const UIT = join(HIER, 'www');
const BEDRIJF = { naam: 'Xtenate', kvk: '85656364', btw: 'NL004127521B86', adres: 'Besoyensestraat 42, 5141 AK Waalwijk', email: 'info@veilinganalyser.nl' };
const GECONTROLEERD = '29 oktober 2026';
const GECONTROLEERD_ISO = '2026-10-29';
// Aantal gratis analyses bij een nieuw account: dezelfde waarde als de server gebruikt (WELKOM_TEGOED in server/wrangler.toml),
// zodat alle teksten op de site vanzelf kloppen als je dat getal verandert. Voor een test kan WELKOM_TEGOED als omgevingsvariabele worden meegegeven.
const WELKOM = (() => {
  if (/^\d+$/.test(process.env.WELKOM_TEGOED || '')) return Number(process.env.WELKOM_TEGOED);
  const m = readFileSync(join(HIER, '..', 'server', 'wrangler.toml'), 'utf8').match(/^WELKOM_TEGOED\s*=\s*"?(\d+)"?/m);
  if (!m) throw new Error('WELKOM_TEGOED ontbreekt in server/wrangler.toml');
  return Number(m[1]);
})();

const LOGO = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#E2B051" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5 12 4l8 5.5v9.5H4z"></path><circle cx="12" cy="13" r="2.2"></circle></svg>';

function kop(taal, actief) {
  const nl = taal === 'nl';
  const m = nl
    ? [['/#hoe', 'Hoe het werkt', 'hoe'], ['/prijzen', 'Prijzen', 'prijzen'], ['/veilinggids/', 'Veilinggids', 'gids'], ['/verhalen/', 'Verhalen', 'verhalen'], ['/over', 'Over ons', 'over']]
    : [['/en/#how', 'How it works', 'hoe'], ['/en/pricing', 'Pricing', 'prijzen'], ['/veilinggids/', 'Auction guide (Dutch)', 'gids']];
  return `<a class="skip" href="#inhoud">${nl ? 'Naar de inhoud' : 'Skip to content'}</a>
<header class="kop"><nav class="wrap" aria-label="${nl ? 'Hoofdmenu' : 'Main menu'}">
  <a class="merk" href="${nl ? '/' : '/en/'}"><span class="merk-teken">${LOGO}</span><span class="merk-naam">Veiling Analyser</span></a>
  <div class="menu">${m.map(([h, t, k]) => `<a href="${h}"${k === actief ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</div>
  <div class="kop-acties"><a class="taal" href="${nl ? '/en/' : '/'}" hreflang="${nl ? 'en' : 'nl'}" lang="${nl ? 'en' : 'nl'}">${nl ? 'EN' : 'NL'}</a><a class="knop knop-hoofd knop-klein" href="/app">${nl ? 'Start gratis' : 'Start free'}</a></div>
</nav></header>`;
}
function voet(taal) {
  const nl = taal === 'nl';
  return `<footer class="voet"><div class="wrap raster">
  <div><span style="font-weight:700;color:var(--ink)">Veiling Analyser</span> ${nl ? 'is een handelsnaam van' : 'is a trade name of'} ${BEDRIJF.naam}.<br>${BEDRIJF.adres}<br>KvK ${BEDRIJF.kvk} · ${nl ? 'btw' : 'VAT'} ${BEDRIJF.btw}<br><a href="mailto:${BEDRIJF.email}">${BEDRIJF.email}</a></div>
  <div><b>${nl ? 'Website' : 'Website'}</b><ul><li><a href="${nl ? '/prijzen' : '/en/pricing'}">${nl ? 'Prijzen' : 'Pricing'}</a></li><li><a href="/veilinggids/">${nl ? 'Veilinggids' : 'Auction guide (Dutch)'}</a></li>${nl ? '<li><a href="/verhalen/">Verhalen</a></li><li><a href="/hoe-we-rekenen">Zo rekent de app</a></li><li><a href="/over">Over ons en contact</a></li>' : ''}</ul></div>
  <div><b>${nl ? 'Juridisch' : 'Legal'}</b><ul><li><a href="/privacy">${nl ? 'Privacybeleid' : 'Privacy policy (Dutch)'}</a></li><li><a href="/voorwaarden">${nl ? 'Voorwaarden' : 'Terms (Dutch)'}</a></li><li><a href="/herroepen">${nl ? 'Overeenkomst hier herroepen' : 'Withdraw from contract here (Dutch)'}</a></li></ul></div>
  <div><b>${nl ? 'De app' : 'The app'}</b><ul><li><a href="/app">${nl ? 'Naar de app' : 'Open the app'}</a></li><li>© 2026 ${BEDRIJF.naam}</li></ul></div>
</div></footer>`;
}
function pagina({ taal = 'nl', titel, beschrijving, pad, actief, inhoud, script = '', jsonld = null }) {
  const alt = taal === 'nl' ? (pad === '/' ? '/en/' : pad === '/prijzen' ? '/en/pricing' : null) : (pad === '/en/' ? '/' : pad === '/en/pricing' ? '/prijzen' : null);
  return `<!DOCTYPE html>
<html lang="${taal}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${titel}</title>
<meta name="description" content="${beschrijving}">
<link rel="canonical" href="https://veilinganalyser.nl${pad}">
${alt ? `<link rel="alternate" hreflang="${taal === 'nl' ? 'en' : 'nl'}" href="https://veilinganalyser.nl${alt}">\n` : ''}<meta property="og:title" content="${titel}">
<meta property="og:description" content="${beschrijving}">
<meta property="og:type" content="${jsonld ? 'article' : 'website'}">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>\n` : ''}
<meta name="theme-color" content="#3A1F4D">
<link rel="icon" href="/icons/icon48.png">
<link rel="apple-touch-icon" href="/icons/icon512.png">
<link rel="preload" href="/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site/site.css">
</head>
<body>
${kop(taal, actief)}
<main id="inhoud">
${inhoud}
</main>
${voet(taal)}
${script}
</body>
</html>
`;
}
const euro = n => '€' + n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── Voorbeeldkaart (zelfde als in de app; alle bedragen kloppen bij 17% opgeld en 21% btw) ──
function voorbeeld(nl) {
  return `<div class="voorbeeld" role="img" aria-label="${nl ? 'Voorbeeld van een analyse: bied maximaal 45 euro' : 'Example analysis: bid at most 45 euros'}">
  <span class="pil">${nl ? 'Aanrader' : 'Recommended'}</span><span class="label">${nl ? 'Voorbeeld' : 'Example'}</span>
  <p class="titel">Bosch accuboormachine 18V</p>
  <p class="sub">${nl ? 'Huidig bod €40 · verwachte verkoop €80 · 17% opgeld' : 'Current bid €40 · expected resale €80 · 17% premium'}</p>
  <div class="regel"><span>${nl ? 'Marktplaats, gebruikt' : 'Marktplaats, used'}</span><b>€75 – €85</b></div>
  <div class="regel"><span>${nl ? 'Marktplaats, vraagprijs' : 'Marketplace, asking price'}</span><b>€78</b></div>
  <div class="regel"><span>${nl ? 'Nieuwprijs' : 'New price'}</span><b>€129</b></div>
  <div class="kaartje"><span>${nl ? 'Bied maximaal' : 'Bid at most'}</span><b>€45</b><span>${nl ? 'voor 20% marge · quitte bij €56' : 'for a 20% margin · break-even at €56'}</span></div>
</div>`;
}
const REVIEWS_CODE = (nl) => `
(function(){
  // De sectie bestaat pas als er echte reviews zijn; zonder reviews staat er niets op de pagina.
  var kop = ${nl ? "'Wat gebruikers zeggen'" : "'What users say'"};
  fetch('/api/reviews').then(function(r){ return r.ok ? r.json() : null; }).then(function(d){
    if (!d || !d.aantal) return;
    function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
    var h = '<p class="intro">' + ${nl ? "'Gemiddeld '" : "'Average '"} + String(d.gemiddelde).replace('.', ',') + ${nl ? "' van 5 sterren uit '" : "' out of 5 stars from '"} + d.aantal + (d.aantal === 1 ? ${nl ? "' review'" : "' review'"} : ${nl ? "' reviews'" : "' reviews'"}) + '.</p><div class="rij">';
    d.reviews.slice(0, 6).forEach(function(x){
      h += '<div class="review"><div class="sterren" aria-label="' + x.sterren + ${nl ? "' van 5 sterren'" : "' out of 5 stars'"} + '">' + '★★★★★'.slice(0, x.sterren) + '<span style="color:var(--line-2)">' + '★★★★★'.slice(x.sterren) + '</span></div><p style="margin:8px 0 0">' + esc(x.tekst) + '</p><p class="naam">' + esc(x.naam) + ' · ' + esc(x.datum) + '</p></div>';
    });
    h += '</div><p class="bron" style="margin-top:14px">' + esc(d.uitleg) + '</p>';
    var box = document.createElement('section'); box.id = 'reviews'; box.className = 'sectie sectie-wit reviews zichtbaar';
    box.innerHTML = '<div class="wrap"><h2>' + kop + '</h2><div id="reviews-lijst">' + h + '</div></div>';
    var vraag = document.querySelector('details.vraag'); var plek = vraag && vraag.closest('section');
    if (plek && plek.parentNode) plek.parentNode.insertBefore(box, plek); else document.querySelector('main, body').appendChild(box);
  }).catch(function(){});
})();
`;
// Als los bestand, omdat het beveiligingsbeleid geen code in de pagina toestaat
const REVIEWS_JS = (nl) => '<script src="/reviews-' + (nl ? 'nl' : 'en') + '.js"></script>';

// ── Homepagina NL ──
const HOME_NL = pagina({
  titel: 'Veiling Analyser – weet tot hoeveel je kunt bieden',
  beschrijving: 'Plak de link van een veilingkavel. Veiling Analyser zoekt echte prijzen op Marktplaats, 2dehands en eBay, rekent opgeld en btw door en zegt tot welk bod je goed zit.',
  pad: '/', actief: '',
  inhoud: `<section class="held"><div class="wrap rij">
  <div>
    <p class="boventitel">Voor veilingen in Nederland en België</p>
    <h1>Weet tot hoeveel je kunt bieden, vóór je biedt.</h1>
    <p class="intro">Plak de link van een veilingkavel. Veiling Analyser zoekt wat hetzelfde product vandaag echt kost op Marktplaats, 2dehands en eBay, rekent opgeld en btw voor je door en zegt tot welk bod je nog goed zit.</p>
    <div class="knoppen"><a class="knop knop-hoofd" href="/app">Analyseer je eerste kavel gratis</a><a class="knop knop-twee" href="#hoe">Zo werkt het</a></div>
    <p class="klein">${WELKOM} analyses cadeau bij je account. Ze verlopen niet. Geen betaalgegevens nodig.</p>
  </div>
  <div>${voorbeeld(true)}</div>
</div></section>

<section class="sectie sectie-wit" id="hoe"><div class="wrap">
  <h2>Zo werkt het</h2>
  <div class="rij">
    <div class="kaart kaart-grijs"><span class="stap-nr">1</span><h3>Plak de link</h3><p>Van elke veilingsite. Op je telefoon deel je een kavel direct naar de app. Foto's toevoegen kan ook.</p></div>
    <div class="kaart kaart-grijs"><span class="stap-nr">2</span><h3>De app zoekt de prijzen</h3><p>Echte advertenties en de nieuwprijs. Met links, zodat je alles zelf kunt nakijken. Te weinig vergelijkbaar aanbod? Dan geeft de app geen advies.</p></div>
    <div class="kaart kaart-grijs"><span class="stap-nr">3</span><h3>Bied tot het kaartje</h3><p>Het hoogste bod waarbij je na opgeld, btw en verkoopkosten nog je marge haalt.</p></div>
  </div>
</div></section>

<section class="sectie"><div class="wrap">
  <h2>Niet wat het op de veiling deed, maar wat jij eraan overhoudt</h2>
  <p class="intro" style="margin:10px 0 22px">Andere sites laten zien wat vergelijkbare kavels op veilingen opbrachten. Veiling Analyser kijkt verder: wat brengt dit product op als je het daarna doorverkoopt, en tot welk bod houd je dan je marge?</p>
  <div class="raster">
    <div class="kaart"><h3>Per veiling overzichtelijk</h3><p>Kavels van dezelfde veiling of hetzelfde faillissement staan vanzelf bij elkaar, met de sluittijd erbij.</p></div>
    <div class="kaart"><h3>Melding vóór de hamer</h3><p>Een seintje op je telefoon een kwartier voor sluiting, met je maximale bod erin.</p></div>
    <div class="kaart"><h3>In je eigen agenda</h3><p>Koppel je agenda één keer en alle sluittijden staan er vanzelf in.</p></div>
    <div class="kaart"><h3>Marge per bod</h3><p>Zie wat je overhoudt bij elk bod, en zet de hele reeks in Excel.</p></div>
  </div>
</div></section>

<section class="sectie"><div class="wrap rij">
  <div>
    <h2>Het bod is niet wat je betaalt</h2>
    <p class="intro">Bovenop je bod komen opgeld en btw, en soms vaste kosten per kavel. Een bod van €40 wordt zo al snel bijna €57. Wie dat vergeet, koopt een kavel waar niets meer aan te verdienen valt.</p>
    <p>Veiling Analyser leest de kosten van de kavelpagina en rekent ze altijd mee. <a href="/verhalen/opgeld-berekenen">Zo reken je opgeld zelf uit.</a></p>
  </div>
  <div class="kaart"><div class="tabel-box"><table class="tabel">
    <caption>Rekenvoorbeeld bij 17% opgeld en 21% btw</caption>
    <tbody><tr><td>Je bod</td><td>€40,00</td></tr><tr><td>Opgeld 17%</td><td>€6,80</td></tr><tr><td>Btw 21% over bod en opgeld</td><td>€9,83</td></tr><tr class="totaal"><td>Wat je echt betaalt</td><td>€56,63</td></tr></tbody>
  </table></div></div>
</div></section>

<section class="sectie sectie-zacht"><div class="wrap">
  <h2>Voor wie bieden leuk vindt, en voor wie ervan leeft</h2>
  <div class="rij">
    <div class="kaart"><h3>Particulieren</h3><p>Je ziet iets moois op een veiling en wilt niet meer betalen dan in de winkel of op Marktplaats.</p><ul class="lijst"><li>Zie direct of het kavel goedkoper is dan nieuw of tweedehands</li><li>Geen verrassingen door opgeld en btw</li><li>Zet de sluitingstijd met één tik in je agenda</li></ul></div>
    <div class="kaart"><h3>Handelaren</h3><p>Je koopt op veilingen om door te verkopen en wilt per kavel weten wat er overblijft.</p><ul class="lijst"><li>Maximaal bod voor de marge die jij kiest</li><li>Verkoopkosten en margeregeling meegerekend</li><li>Meerdere links tegelijk, en je winst per verkocht kavel</li></ul></div>
  </div>
</div></section>

<section class="sectie"><div class="wrap">
  <h2>Eerlijke prijzen, geen gokwerk</h2>
  <div class="rij">
    <div><h3>Echte advertenties</h3><p>De prijzen komen uit echte advertenties, met een link naar elke bron. Een verkochte prijs telt alleen mee als die bevestigd is.</p></div>
    <div><h3>Zegt het als het niet zeker is</h3><p>Weinig aanbod of twijfel over het product? Dan staat dat erbij, in plaats van een mooi maar verzonnen getal.</p></div>
    <div><h3>Jij houdt de regie</h3><p>Pas prijzen, kosten en je marge zelf aan. Het maximale bod rekent direct mee.</p></div>
  </div>
  <p class="melding" style="margin-top:24px">De app bekijkt foto's om het product te herkennen, maar ziet niet elk detail. Controleer zelf of er geen schade of defecte onderdelen zijn, het liefst op de kijkdag.</p>
</div></section>



<section class="sectie"><div class="wrap smal">
  <h2>Veelgestelde vragen</h2>
  <details class="vraag"><summary>Werkt het met elke veilingsite?</summary><p>Met de meeste: de app leest de openbare kavelpagina. Voor bekende veilinghuizen staat in de <a href="/veilinggids/">veilinggids</a> wat je bovenop je bod betaalt. Links van Marktplaats en 2dehands zelf kun je niet laten analyseren: dat zijn geen veilingen.</p></details>
  <details class="vraag"><summary>Hoe kloppen de prijzen?</summary><p>Het zijn echte vraagprijzen, met links; een verkochte prijs telt alleen mee als die bevestigd is. Zijn er te weinig vergelijkbare advertenties, dan geeft de app geen advies. De verwachte verkoopprijs is een berekening op basis daarvan, geen garantie. Vind je dat er iets niet klopt, dan meld je dat met één tik bij de analyse. <a href="/hoe-we-rekenen">Zo rekent de app precies.</a></p></details>
  <details class="vraag"><summary>Haalt een handelaar niet meer dan een particulier?</summary><p>Vaak wel. De app rekent met wat een particulier krijgt bij verkoop aan een particulier. Haal jij meer of minder, pas de verkoopprijs dan zelf aan. <a href="/hoe-we-rekenen">Lees hoe de app rekent.</a></p></details>
  <details class="vraag"><summary>Gaan mijn gratis analyses verloren?</summary><p>Nee. De ${WELKOM} analyses bij je account en losse bundels blijven staan tot je ze gebruikt.</p></details>
  <details class="vraag"><summary>Kan ik opzeggen?</summary><p>Altijd, per maand. Je abonnement loopt door tot het einde van de betaalde maand.</p></details>
  <details class="vraag"><summary>Wat gebeurt er met mijn gegevens?</summary><p>We vragen alleen je e-mailadres. Je kunt je gegevens altijd downloaden of je account verwijderen. Lees meer in het <a href="/privacy">privacybeleid</a>.</p></details>
</div></section>

<section class="sectie sectie-donker"><div class="wrap rij" style="align-items:center">
  <div><h2 style="margin-bottom:8px">Plak je eerste kavel</h2><p>${WELKOM} analyses cadeau. Geen betaalgegevens nodig.</p></div>
  <div style="flex:0 1 auto"><a class="knop knop-messing" href="/app">Start gratis</a></div>
</div></section>`,
  script: REVIEWS_JS(true)
});

// ── Prijzen ──
const PAKKETTEN = [
  { id: 'af_en_toe', nl: 'Starter', en: 'Starter', n: 20, p: '4,99', pe: '4.99', nlw: 'Voor wie een paar keer per maand op een veiling kijkt.', enw: 'For a few auctions a month.' },
  { id: 'regelmatig', nl: 'Bieder', en: 'Bidder', n: 60, p: '12,99', pe: '12.99', nlw: 'Voor wie elke week biedt of af en toe doorverkoopt.', enw: 'For weekly bidders and occasional resellers.', top: true },
  { id: 'handelaar', nl: 'Handelaar', en: 'Trader', n: 150, p: '29,99', pe: '29.99', nlw: 'Voor wie kavels koopt om door te verkopen.', enw: 'For buying lots to resell.' },
  { id: 'handelaar_plus', nl: 'Pro', en: 'Pro', n: 380, p: '69,99', pe: '69.99', nlw: 'Voor grote handelaren die dagelijks veel kavels bekijken.', enw: 'For large traders checking many lots a day.' }
];
// Eén kaart; alle kaarten hebben dezelfde opbouw, zodat titel, prijs, kenmerken en knop op één lijn staan
function pakketKaart(nl, k) {
  return `<div class="kaart pakket${k.top ? ' pakket-uit' : ''}">
    <div class="pk-kop"><h3>${k.titel}</h3>${k.top ? `<span class="badge">${nl ? 'Meest gekozen' : 'Most popular'}</span>` : ''}</div>
    <p class="pk-wie">${k.wie}</p>
    <p class="prijs">${k.prijs}${k.per ? `<small> ${k.per}</small>` : ''}</p>
    <p class="pk-aantal"><b>${k.aantal}</b><span>${k.stuk}</span></p>
    <ul class="pk-lijst">${k.kenmerken.map(x => `<li>${x}</li>`).join('')}</ul>
    <a class="knop ${k.top ? 'knop-messing' : 'knop-twee'}" href="/app?kies=${k.kies}">${k.knop}</a></div>`;
}
const perStuk = (prijs, n, nl) => { const v = Math.round(prijs / n * 100) / 100; return '€' + (nl ? v.toFixed(2).replace('.', ',') : v.toFixed(2)) + (nl ? ' per analyse' : ' per analysis'); };
function prijzenInhoud(nl) {
  const bundels = [
    { kies: 'b25', titel: nl ? '16 analyses' : '16 analyses', wie: nl ? 'Om de app rustig uit te proberen op een paar veilingen.' : 'To try the app on a few auctions.', prijs: '€' + (nl ? '4,99' : '4.99'), per: nl ? 'eenmalig' : 'one-off', aantal: '16 analyses', stuk: perStuk(4.99, 16, nl),
      kenmerken: nl ? ['Verloopt niet', 'Geen abonnement', 'Alle functies van de app'] : ['Never expires', 'No subscription', 'All app features'], knop: nl ? 'Koop bundel' : 'Buy bundle' },
    { kies: 'b60', titel: nl ? '35 analyses' : '35 analyses', wie: nl ? 'Voor wie af en toe biedt en niet vast wil zitten.' : 'For occasional bidders who want no commitment.', prijs: '€' + (nl ? '9,99' : '9.99'), per: nl ? 'eenmalig' : 'one-off', aantal: '35 analyses', stuk: perStuk(9.99, 35, nl),
      kenmerken: nl ? ['Verloopt niet', 'Geen abonnement', 'Alle functies van de app'] : ['Never expires', 'No subscription', 'All app features'], knop: nl ? 'Koop bundel' : 'Buy bundle' }
  ];
  const perUur = { af_en_toe: 20, regelmatig: 20, handelaar: 40, handelaar_plus: 60 };
  const pak = PAKKETTEN.map(x => pakketKaart(nl, {
    kies: x.id, titel: nl ? x.nl : x.en, wie: nl ? x.nlw : x.enw, top: x.top,
    prijs: '€' + (nl ? x.p : x.pe), per: nl ? 'per maand' : 'per month',
    aantal: x.n.toLocaleString('nl-NL') + (nl ? ' analyses per maand' : ' analyses a month'), stuk: perStuk(Number(x.pe), x.n, nl),
    kenmerken: nl ? ['Alle functies van de app', 'Tot ' + perUur[x.id] + ' analyses per uur', 'Maandelijks opzegbaar'] : ['All app features', 'Up to ' + perUur[x.id] + ' analyses an hour', 'Cancel monthly'],
    knop: nl ? 'Kies ' + x.nl : 'Choose ' + x.en
  })).join('');
  const functies = nl
    ? ['Echte vraagprijzen, met links om na te kijken', 'Opgeld, btw en kavelkosten van de kavelpagina', 'Maximaal bod voor de marge die jij kiest', 'Foto\'s laten bekijken bij een analyse', 'Auto\'s: gegevens uit het kentekenregister (RDW)', 'Meerdere links tegelijk analyseren', 'Kavels per veiling, meldingen en agenda voor sluittijden', 'Je kavels op al je apparaten', 'Winst per verkocht kavel bijhouden en exporteren']
    : ['Real asking prices and sold items, with links', 'Buyer\'s premium, VAT and lot fees from the lot page', 'Maximum bid for the margin you choose', 'Photo check during an analysis', 'Cars: data from the Dutch vehicle register (RDW)', 'Analyse several links at once', 'Lots grouped per auction, closing alerts and calendar', 'Your lots on all your devices', 'Track and export profit per sold lot'];
  return `<section class="held"><div class="wrap smal" style="text-align:center">
  <h1>${nl ? 'Betaal voor wat je gebruikt' : 'Pay for what you use'}</h1>
  <p class="intro" style="margin:16px auto 0">${nl ? 'Begin met ' + WELKOM + ' gratis analyses. Bied je af en toe, koop dan een losse bundel. Bied je vaak, dan is een abonnement voordeliger. Alle genoemde prijzen zijn vrijgesteld van btw op grond van artikel 25 Wet OB (kleineondernemersregeling).' : 'Start with ' + WELKOM + ' free analyses. Bid now and then? Buy a one-off bundle. Bid often? A subscription is cheaper. All prices are exempt from VAT under article 25 of the Dutch VAT Act (small businesses scheme).'}</p>
</div></section>
<section class="wrap"><div class="welkom"><div style="flex:1 1 420px"><h2 style="font-size:24px;margin-bottom:4px">${nl ? 'Welkomstbundel: ' + WELKOM + ' analyses gratis' : 'Welcome bundle: ' + WELKOM + ' free analyses'}</h2><p>${nl ? 'Eenmalig bij je account. Ze verlopen niet: je gebruikt ze wanneer je wilt.' : 'Once, with your account. They never expire.'}</p></div><a class="knop knop-hoofd" href="/app">${nl ? 'Account maken' : 'Create account'}</a></div></section>
<section class="sectie" style="padding-bottom:0"><div class="wrap">
  <h2 style="margin-bottom:6px">${nl ? 'Losse bundels' : 'One-off bundles'}</h2><p style="color:var(--ink-2)">${nl ? 'Eén keer betalen, geen abonnement. Verlopen niet.' : 'Pay once, no subscription. Never expire.'}</p>
  <div class="raster pakketten pakketten-2">${bundels.map(b => pakketKaart(nl, b)).join('')}</div>
</div></section>
<section class="sectie"><div class="wrap">
  <h2 style="margin-bottom:6px">${nl ? 'Abonnementen' : 'Subscriptions'}</h2><p style="color:var(--ink-2)">${nl ? 'Elke maand nieuwe analyses. Maandelijks opzegbaar.' : 'New analyses every month. Cancel monthly.'}</p>
  <div class="raster pakketten">${pak}</div>
</div></section>
<section class="sectie" style="padding-top:0"><div class="wrap">
  <div class="kaart kaart-grijs"><h2 style="font-size:24px;margin-bottom:12px">${nl ? 'Bij elk pakket, ook de gratis analyses' : 'Included with every plan, free analyses too'}</h2>
  <ul class="lijst pk-functies">${functies.map(x => `<li>${x}</li>`).join('')}</ul></div>
</div></section>
<section class="sectie sectie-wit"><div class="wrap smal">
  <h2>${nl ? 'Goed om te weten' : 'Good to know'}</h2>
  <ul class="lijst">${(nl ? [
    'Mislukt een analyse, dan telt hij niet mee.',
    'Hetzelfde bod opnieuw doorrekenen kost geen analyse.',
    'Met een abonnement gebruik je eerst de analyses van die maand en daarna pas je bundel.',
    'Analyses van een abonnement die je niet gebruikt, vervallen aan het eind van de maand. Bundels niet.',
    'Tegen misbruik kun je hooguit 20 analyses per uur doen; met Handelaar 40 en met Pro 60.'
  ] : [
    'A failed analysis does not count.',
    'Recalculating a different bid is free.',
    'With a subscription, the month\'s analyses are used first, then your bundle.',
    'Unused subscription analyses expire at the end of the month. Bundles do not.',
    'To prevent abuse, you can run up to 20 analyses an hour; 40 with Trader and 60 with Pro.'
  ]).map(x => `<li>${x}</li>`).join('')}</ul>
  <p style="margin-top:14px">${nl ? 'Betalen kan met' : 'Pay with'}</p><div class="betaal"><span>iDEAL</span><span>Bancontact</span><span>PayPal</span><span>${nl ? 'Creditcard' : 'Credit card'}</span></div>
  <p class="bron" style="margin-top:14px">${nl ? 'Betalen gaat via Stripe. Je betaalgegevens gaan rechtstreeks naar Stripe; wij zien ze niet.' : 'Payments are handled by Stripe. Your payment details go straight to Stripe; we never see them.'}</p>
</div></section>`;
}
const PRIJZEN_NL = pagina({ titel: 'Prijzen – Veiling Analyser', beschrijving: 'Begin met ' + WELKOM + ' gratis analyses. Losse bundels vanaf €4,99 en abonnementen vanaf €4,99 per maand.', pad: '/prijzen', actief: 'prijzen', inhoud: prijzenInhoud(true) });

// ── Veilinggids ──
// Alleen wat bij de bron is gecontroleerd. Bij twijfel: "verschilt per veiling".
const GIDS = [
  {
    slug: 'hnvi', naam: 'HNVI', land: 'Nederland', gecontroleerd: '21 december 2026', gecontroleerdIso: '2026-12-21',
    kort: '19% opgeld, btw over bod en opgeld',
    cijfers: [['Opgeld', '19%', 'bovenop je bod'], ['Btw', '21%', 'in de meeste gevallen, over bod en opgeld'], ['Vaste kosten per kavel', 'Geen', 'niet genoemd in de voorwaarden']],
    voorbeeld: { bod: 100, regels: [['Opgeld 19%', 19], ['Btw 21% over €119,00', 24.99]], totaal: 143.99 },
    tekst: '<p>Bij HNVI bied je exclusief 19% opgeld en exclusief btw, tenzij bij het kavel iets anders staat. Over het bod én het opgeld komt in de meeste gevallen 21% btw. Een bod van €100 kost je zo €143,99. Staat bij een kavel een ander opgeld of btw-tarief, dan leest de app dat van de kavelpagina.</p>',
    extra: '<h2>Ophalen en betalen</h2><ul class="lijst"><li>Ophalen kan alleen op de afhaaldag die bij de veiling staat. Opsturen is niet mogelijk.</li><li>Betaal uiterlijk 24 uur vóór de afhaaldag per bank (weekend en feestdagen tellen niet mee). Lukt dat niet, dan betaal je op de afhaaldag contant of met pin, als pinnen daar kan.</li><li>Neem zelf gereedschap en vervoer mee; ophalen en demonteren is voor eigen rekening en risico.</li></ul><h2>Let op</h2><ul class="lijst"><li>Kavels worden voetstoots verkocht, zonder garantie. Ga als het kan naar de kijkdag.</li><li>Een bod is onherroepelijk. Biedt iemand in de laatste drie minuten, dan wordt de veiling met vijf minuten verlengd.</li><li>Haal je een kavel niet (op tijd) op, dan kan HNVI een boete rekenen ter hoogte van de koopsom, of het opgeld en bijkomende kosten plus €20 administratiekosten en btw.</li></ul>',
    bron: 'Algemene voorwaarden en veelgestelde vragen HNVI', bronUrl: 'https://www.hnvi.nl/faq'
  },
  {
    slug: 'troostwijk', naam: 'Troostwijk Auctions', land: 'Nederland en België', gecontroleerd: '30 december 2026', gecontroleerdIso: '2026-12-30',
    kort: 'Opgeld verschilt per veiling, plus btw',
    cijfers: [['Opgeld', 'Per veiling', 'staat bij de veiling'], ['Btw', 'Erbij', 'volgens de veiling'], ['Vaste kosten per kavel', 'Soms', 'bij sommige kavels een vast bedrag']],
    tekst: '<p>Troostwijk rekent opgeld: een percentage over je bod, plus btw. Hoe hoog dat percentage is, staat niet in de algemene voorwaarden maar in de voorwaarden van elke veiling. Kijk dus per veiling, of laat de app het van de kavelpagina lezen.</p><p>Biedingen zijn altijd zonder opgeld en belastingen: wat je bovenop je bod betaalt, komt er na het gunnen bij.</p>',
    extra: '<h2>Let op</h2><ul class="lijst"><li>Haal je een kavel niet op tijd op, dan kan Troostwijk opslag- en administratiekosten rekenen, volgens de algemene voorwaarden minstens €350.</li><li>Herroep je als consument een aankoop, dan rekent Troostwijk volgens de voorwaarden €25 per kavel voor de kosten.</li></ul><h2>BVA Auctions</h2><p>De website van BVA Auctions (bva-auctions.com) stuurt inmiddels door naar Troostwijk Auctions (gecontroleerd op 31 oktober 2026). Beide horen bij TBAuctions. Lees meer op de pagina over <a href="/veilinggids/bva-auctions">BVA Auctions</a>.</p>',
    bron: 'Algemene voorwaarden online veiling TroostwijkAuctions.com', bronUrl: 'https://api.troostwijkauctions.com/salefile/terms/36301/0/126?language=nl'
  },
  {
    slug: 'bva-auctions', naam: 'BVA Auctions', land: 'Nederland',
    kort: 'Nu onderdeel van Troostwijk Auctions (TBAuctions)',
    cijfers: [['Eigenaar', 'TBAuctions', 'samen met Troostwijk Auctions'], ['Opgeld', 'Per veiling', 'staat bij de veiling'], ['Btw', 'Erbij', 'volgens de veiling']],
    tekst: '<p>BVA Auctions en Troostwijk Auctions zijn in 2018 samengegaan onder de holding TBAuctions. De website van BVA Auctions (bva-auctions.com) stuurt inmiddels door naar Troostwijk Auctions (gecontroleerd op 31 oktober 2026). Zoek je kosten van een kavel die oorspronkelijk bij BVA stond, kijk dan bij <a href="/veilinggids/troostwijk">Troostwijk</a>.</p><p>Het opgeld bij BVA verschilde van veiling tot veiling en staat bij de veiling zelf. Een percentage dat we niet bij de bron kunnen controleren, noemen we hier niet: een verkeerd getal kost je geld. Plak daarom de link van het kavel in de app. De app leest het opgeld en de btw van de kavelpagina.</p>',
    extra: '<h2>Let op</h2><ul class="lijst"><li>Oude kavellinks van BVA Auctions kunnen nog werken of doorsturen. Controleer altijd op de pagina zelf wat er bovenop het bod komt.</li><li>Biedingen zijn bij dit soort veilingen meestal exclusief opgeld en belastingen. Reken dus altijd met het totaalbedrag.</li></ul>',
    bron: 'Oaklins: Troostwijk Auctions has merged with BVA Auctions', bronUrl: 'https://www.oaklins.com/nl/en/deals/104146/',
    gecontroleerd: '21 december 2026', gecontroleerdIso: '2026-12-21'
  },
  {
    slug: 'catawiki', naam: 'Catawiki', land: 'Europa', gecontroleerd: '21 december 2026', gecontroleerdIso: '2026-12-21',
    kort: 'Kopersbescherming 9% + €3, inclusief btw',
    cijfers: [['Kopersbescherming', '9%', 'van je winnende bod'], ['Vast bedrag', '€3', 'per aankoop'], ['Btw', 'Inbegrepen', 'in de kopersbescherming, waar van toepassing']],
    voorbeeld: { bod: 100, regels: [['Kopersbescherming 9%', 9], ['Vast bedrag', 3]], totaal: 112, noot: 'Verzendkosten komen er nog bij.' },
    tekst: '<p>Catawiki noemt het geen opgeld maar kopersbescherming: 9% van je winnende bod plus €3. De btw zit daar volgens Catawiki al in, waar die van toepassing is. Verzendkosten komen er apart bij.</p>',
    bron: 'Catawiki Help: What is the Buyer Protection fee?', bronUrl: 'https://auction.catawiki.com/en/help/fees/what-is-the-buyer-protection-fee'
  },
  {
    slug: 'xl-auctions', naam: 'XL Auctions', land: 'Nederland', gecontroleerd: '30 december 2026', gecontroleerdIso: '2026-12-30',
    kort: 'Opgeld per veiling, bod en kosten exclusief btw',
    cijfers: [['Opgeld', 'Per veiling', 'bijvoorbeeld 10% of 15% (kavels in 2026)'], ['Btw', 'Erbij', 'bod en bijkomende kosten zijn exclusief btw'], ['Verzendkosten', 'Apart', 'inclusief btw, als verzenden kan']],
    tekst: '<p>Bij XL Auctions staat bij elk kavel hoeveel opgeld je betaalt. Bij kavels uit 2026 kwamen we 10% en 15% tegen. Je bod en eventuele bijkomende kosten zijn exclusief btw; verzendkosten zijn inclusief btw. Het percentage kan per veiling verschillen, dus kijk het na bij het kavel, of laat de app het van de kavelpagina lezen.</p>',
    bron: 'Kavelpagina XL Auctions, veiling 2769 (juni 2026)', bronUrl: 'https://xlauctions.com/en/veilingen/2769/kavels/20260618-2769-2'
  },
  {
    slug: 'venduehuis', naam: 'Venduehuis Den Haag', land: 'Nederland',
    kort: 'Margeregeling, koperscommissie inclusief btw',
    voorbeeld: { bod: 100, regels: [['Koperscommissie 30%, inclusief btw', 30]], totaal: 130, noot: 'Uitgaande van de margeregeling: dan komt er geen btw over je bod.' },
    cijfers: [['Koperscommissie (opgeld)', '30%', 'inclusief btw, tot €100.000; daarboven 24%'], ['Btw over je bod', 'Meestal niet', 'margeregeling, tenzij anders vermeld'], ['Opslag na de ophaaltermijn', '€30', 'per maand per 2 m²']],
    tekst: '<p>Bij het Venduehuis vallen kavels onder de margeregeling, tenzij er iets anders staat. Over je bod komt dan geen btw. Bovenop je bod betaal je koperscommissie (opgeld), inclusief btw. Volgens de tarievenpagina van het Venduehuis is dat 30% tot €100.000 en 24% over het meerdere. Bied je via Invaluable of Drouot, dan komt daar 5% of 3% bij.</p>',
    extra: '<h2>Let op</h2><ul class="lijst"><li>Haal je een kavel niet op tijd op, dan rekent het Venduehuis opslag: €30 per maand per 2 m².</li><li>Wordt een kavel dat je niet ophaalt opnieuw geveild, dan betaal je de kosten daarvan, minstens €150 per veiling.</li><li>Ophalen is voor jouw rekening.</li></ul>',
    bron: 'Tarieven Venduehuis Den Haag', bronUrl: 'https://www.venduehuis.com/nl/kopen/tarieven-algemene-voorwaarden/',
    gecontroleerd: '30 december 2026', gecontroleerdIso: '2026-12-30'
  },
  {
    slug: 'vavato', naam: 'Vavato', land: 'België en Nederland',
    kort: 'Veilingkosten per veiling, plus 21% btw',
    cijfers: [['Veilingkosten', 'Per veiling', 'niet in de algemene voorwaarden'], ['Btw over de veilingkosten', '21%', 'over de koopprijs alleen als die onder de btw valt'], ['Opslag bij te laat ophalen', '€30', 'per kavel per week, voertuigen €90']],
    tekst: '<p>Bij Vavato betaal je bovenop de koopprijs veilingkosten, plus 21% btw. Hoe hoog die veilingkosten zijn, staat niet in de algemene voorwaarden maar bij de veiling. Over de koopprijs zelf komt btw als het kavel daaronder valt; bij elk kavel staat bij &quot;Marge&quot; of de margeregeling geldt.</p><p>Vavato hoort bij TBAuctions, net als Troostwijk. Hetzelfde kavel kan daarom ook op andere sites van TBAuctions staan.</p>',
    extra: '<h2>Let op</h2><ul class="lijst"><li>Ophalen kan alleen op de afhaaldag die bij het kavel staat; die datum kun je niet veranderen.</li><li>Haal je een kavel bij Vavato zelf te laat op, dan betaal je opslag: €30 per kavel per week, voor voertuigen €90. Vavato kan de koop ook ontbinden en 25% van de waarde van het kavel plus de veilingkosten rekenen, minstens €25.</li><li>Betaal je niet op tijd, dan geldt diezelfde vergoeding van 25%, minstens €25.</li><li>Wil je boven €4.000 bieden, dan vraagt Vavato een borg van €200.</li></ul>',
    bron: 'Algemene voorwaarden Vavato (versie 2 mei 2024)', bronUrl: 'https://www.troostwijkauctions.com/en/vavato-terms-and-conditions'
  },
  {
    slug: 'nedveiling', naam: 'Nedveiling', land: 'Nederland',
    kort: '15% opgeld, btw over bod en opgeld',
    cijfers: [['Opgeld', '15%', 'tenzij vooraf anders vermeld'], ['Btw', '21%', 'over bod en opgeld'], ['Vaste kosten per kavel', 'Geen', 'in de voorwaarden']],
    voorbeeld: { bod: 100, regels: [['Opgeld 15%', 15], ['Btw 21% over €115,00', 24.15]], totaal: 139.15, noot: 'Geldt bij een kavel een andere btw-regel, dan staat dat bij het kavel. Bezorgkosten komen er bij als je laat bezorgen.' },
    tekst: '<p>Volgens de voorwaarden van Nedveiling is het opgeld 15% van je bod, tenzij Nedveiling vóór de veiling een ander bedrag noemt. Volgens de voorwaarden komt de btw bovenop zowel het bod als het opgeld. Vaste kosten per kavel staan niet in de voorwaarden; alleen bij te laat betalen rekent Nedveiling €10 administratiekosten.</p>',
    bron: 'Veilingvoorwaarden Nedveiling (pdf)', bronUrl: 'https://www.nedveiling.nl/files/terms.pdf',
    gecontroleerd: '30 december 2026', gecontroleerdIso: '2026-12-30'
  }
];
const NOG = ['Onlineveilingmeester', 'Klaz', 'Surplex', 'Openbare Verkopen', 'Dome Auctions', 'Auctelia', 'DTZ'];
function gidsPagina(h) {
  const v = h.voorbeeld;
  const tabel = v ? `<div class="tabel-box"><table class="tabel"><caption>Rekenvoorbeeld: bod van ${euro(v.bod)}</caption><tbody><tr><td>Bod</td><td>${euro(v.bod)}</td></tr>${v.regels.map(([a, b]) => `<tr><td>${a}</td><td>${euro(b)}</td></tr>`).join('')}<tr class="totaal"><td>Totaal</td><td>${euro(v.totaal)}</td></tr></tbody></table></div>${v.noot ? `<p class="bron">${v.noot}</p>` : ''}` : '';
  return pagina({
    titel: `Kosten bij ${h.naam}: wat betaal je bovenop je bod? – Veiling Analyser`,
    beschrijving: `Opgeld, btw en andere kosten bij ${h.naam}, met een rekenvoorbeeld. ${h.kort}.`,
    pad: `/veilinggids/${h.slug}`, actief: 'gids',
    jsonld: {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'Article', headline: `Kosten bij ${h.naam}: wat betaal je bovenop je bod?`, description: `Opgeld, btw en andere kosten bij ${h.naam}. ${h.kort}.`, inLanguage: 'nl', dateModified: h.gecontroleerdIso || GECONTROLEERD_ISO, mainEntityOfPage: `https://veilinganalyser.nl/veilinggids/${h.slug}`, author: { '@type': 'Organization', name: BEDRIJF.naam }, publisher: { '@type': 'Organization', name: 'Veiling Analyser', url: 'https://veilinganalyser.nl' } },
        { '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Veiling Analyser', item: 'https://veilinganalyser.nl/' },
          { '@type': 'ListItem', position: 2, name: 'Veilinggids', item: 'https://veilinganalyser.nl/veilinggids/' },
          { '@type': 'ListItem', position: 3, name: h.naam, item: `https://veilinganalyser.nl/veilinggids/${h.slug}` }
        ] }
      ]
    },
    inhoud: `<section class="sectie"><div class="wrap smal artikel">
  <p class="kruimel"><a href="/veilinggids/">Veilinggids</a> › ${h.naam}</p>
  <h1 style="font-size:clamp(32px,4.4vw,48px)">Kosten bij ${h.naam}: wat betaal je bovenop je bod?</h1>
  <p class="intro" style="margin-top:14px">Een onafhankelijke uitleg.</p>
  <div class="cijfers">${h.cijfers.map(([a, b, c]) => `<div><span>${a}</span><b>${b}</b>${c ? `<small>${c}</small>` : ''}</div>`).join('')}</div>
  ${h.tekst}
  ${tabel}
  ${h.extra || ''}
  <div class="melding" style="margin:28px 0 16px;display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center"><p style="margin:0;flex:1 1 300px;font-weight:600">Wil je weten tot hoeveel je op een kavel van ${h.naam} kunt bieden? Plak de link in de app.</p><a class="knop knop-hoofd" href="/app">Analyseer een kavel</a></div>
  <h2>Meer lezen</h2><ul class="lijst"><li><a href="/verhalen/opgeld-berekenen">Wat is opgeld en hoe reken je het uit?</a></li><li><a href="/verhalen/margeregeling-of-btw">Margeregeling of 21% btw</a></li><li><a href="/hoe-we-rekenen">Zo rekent de app</a></li>${GIDS.filter(x => x.slug !== h.slug).slice(0, 3).map(x => `<li><a href="/veilinggids/${x.slug}">Kosten bij ${x.naam}</a></li>`).join('')}<li><a href="/veilinggids/">Alle veilinghuizen in de veilinggids</a></li></ul>
  <p class="bron">Bron: ${h.bronUrl ? `<a href="${h.bronUrl}" rel="nofollow noopener" target="_blank">${h.bron}</a>` : h.bron}. Gecontroleerd op ${h.gecontroleerd || GECONTROLEERD}. Kosten kunnen per veiling verschillen; de voorwaarden van het veilinghuis gaan altijd voor.</p>
</div></section>`
  });
}
const GIDS_INDEX = pagina({
  titel: 'Veilinggids: kosten per veilinghuis – Veiling Analyser',
  beschrijving: 'Wat betaal je bovenop je bod bij HNVI, Troostwijk, BVA Auctions, Catawiki, Nedveiling en andere veilinghuizen? Opgeld, btw en vaste kosten, gecontroleerd bij de bron.',
  pad: '/veilinggids/', actief: 'gids',
  inhoud: `<section class="sectie"><div class="wrap">
  <h1 style="font-size:clamp(34px,4.6vw,52px)">Veilinggids</h1>
  <p class="intro" style="margin:14px 0 28px">Wat betaal je bovenop je bod? Per veilinghuis het opgeld, de btw en andere kosten, met de bron erbij.</p>
  <ul class="gidslijst">${GIDS.map(h => `<li><a href="/veilinggids/${h.slug}"><b>${h.naam}</b><span>${h.kort}</span></a></li>`).join('')}</ul>
  <h2 style="font-size:24px;margin:40px 0 12px">Binnenkort</h2>
  <p style="color:var(--ink-2)">Deze veilinghuizen voegen we toe zodra we hun kosten bij de bron hebben gecontroleerd. Tot die tijd leest de app de kosten van de kavelpagina zelf.</p>
  <ul class="gidslijst">${NOG.map(n => `<li><span class="nog">${n}</span></li>`).join('')}</ul>
</div></section>`
});

// ── Verhalen ──
const VERHALEN = [
  {
    slug: 'opgeld-berekenen', titel: 'Wat is opgeld en hoe reken je het uit?',
    kort: 'Het bedrag bovenop je bod, met een rekenvoorbeeld en een handige vuistregel.',
    inhoud: `<p>Opgeld is het bedrag dat een veilinghuis bovenop je bod rekent. Het is meestal een percentage van je bod, vaak tussen de 15 en 25 procent. Daar komt in veel gevallen btw over.</p>
<h2>Zo reken je het uit</h2>
<p>Bij een veiling die btw rekent over het bod én het opgeld, betaal je:</p>
<p><b>bod × (1 + opgeld) × 1,21</b></p>
<p>Bij 18% opgeld is dat bod × 1,18 × 1,21 = bod × 1,428. Elke euro die je biedt, kost je dus bijna €1,43.</p>
<div class="tabel-box"><table class="tabel"><caption>Bij 18% opgeld en 21% btw over bod en opgeld</caption><thead><tr><th>Bod</th><th>Wat je betaalt</th></tr></thead><tbody><tr><td>€50</td><td>€71,39</td></tr><tr><td>€100</td><td>€142,78</td></tr><tr><td>€250</td><td>€356,95</td></tr></tbody></table></div>
<h2>Vuistregel</h2>
<p>Wil je weten wat je maximaal kunt bieden? Deel het bedrag dat je in totaal wilt uitgeven door 1,43 (bij 18% opgeld en 21% btw). Wil je hooguit €100 kwijt zijn, bied dan niet meer dan €70.</p>
<h2>Let op de uitzonderingen</h2>
<p>Niet elke veiling rekent btw over het bod. Bij gebruikte goederen gebruiken veilinghuizen vaak de margeregeling: dan komt er geen btw over het bod, wel over het opgeld. <a href="/verhalen/margeregeling-of-btw">Dat scheelt flink.</a> En sommige veilingen rekenen een vast bedrag per kavel. Kijk altijd in de voorwaarden van de veiling, of laat Veiling Analyser het van de kavelpagina lezen.</p>`
  },
  {
    slug: 'margeregeling-of-btw', titel: 'Margeregeling of 21% btw: waarom dat bij een veiling zoveel uitmaakt',
    kort: 'Hetzelfde bod, een verschil van ruim twintig euro.',
    inhoud: `<p>Bij een veiling betaal je bijna altijd btw over het opgeld. Maar of je ook btw betaalt over je bod, hangt af van de regeling die de veiling gebruikt. Dat staat in de voorwaarden of bij het kavel.</p>
<h2>Volledige btw</h2>
<p>De veiling rekent 21% btw over het bod en over het opgeld. Dat zie je vaak bij nieuwe goederen en bij kavels van bedrijven.</p>
<h2>Margeregeling</h2>
<p>Bij gebruikte goederen gebruiken veilinghuizen vaak de bijzondere regeling voor gebruikte goederen, de margeregeling. Dan komt er geen btw over het bod, wel over het opgeld.</p>
<div class="tabel-box"><table class="tabel"><caption>Bod van €100 bij 18% opgeld</caption><thead><tr><th>Regeling</th><th>Wat je betaalt</th></tr></thead><tbody><tr><td>Volledige btw: €100 + €18 opgeld + €24,78 btw</td><td>€142,78</td></tr><tr><td>Margeregeling: €100 + €18 opgeld + €3,78 btw over het opgeld</td><td>€121,78</td></tr></tbody></table></div>
<p>Hetzelfde bod kost je dus €21 meer of minder. Bij een bod van €500 is dat al ruim €100.</p>
<h2>Opgeld inclusief btw</h2>
<p>Sommige veilingen noemen een opgeld waar de btw al in zit, zoals de kopersbescherming bij <a href="/veilinggids/catawiki">Catawiki</a>. Dan komt er niets meer bij.</p>
<p>Veiling Analyser rekent met alle drie de regelingen. Leest de app de regeling niet van de kavelpagina, dan kun je hem zelf kiezen bij de kosten.</p>
<p class="bron">Dit is een algemene uitleg, geen belastingadvies. Twijfel je, kijk dan in de voorwaarden van de veiling.</p>`
  },
  {
    slug: 'vijf-dure-fouten', titel: 'Vijf dure fouten bij online veilingen',
    kort: 'Van vergeten opgeld tot doorbieden in de laatste minuut.',
    inhoud: `<h2>1. Alleen naar het bod kijken</h2>
<p>Opgeld en btw maken van €40 al snel bijna €57. Reken altijd met wat je echt betaalt. <a href="/verhalen/opgeld-berekenen">Zo reken je het uit.</a></p>
<h2>2. Vaste kosten en ophalen vergeten</h2>
<p>Sommige veilingen rekenen een vast bedrag per kavel. En wie niet op de ophaaldag komt, kan opslagkosten krijgen. Reken ook je eigen reistijd en benzine mee.</p>
<h2>3. Vergelijken met vraagprijzen</h2>
<p>Op Marktplaats staat een product vaak voor meer dan waarvoor het echt verkocht wordt. Verkochte items op eBay zeggen meer over wat mensen echt betalen.</p>
<h2>4. Doorbieden in de laatste minuut</h2>
<p>Veel online veilingen verlengen de sluitingstijd als er vlak voor het einde wordt geboden. Wie op het moment zelf beslist, biedt al snel meer dan hij wilde. Bepaal je maximale bod vooraf en houd je eraan.</p>
<h2>5. Alleen op de foto's vertrouwen</h2>
<p>Foto's laten niet alles zien. Kom naar de kijkdag als dat kan, en controleer of er geen schade of defecte onderdelen zijn. Ook Veiling Analyser ziet op foto's niet elk detail.</p>`
  }
];
function verhaalPagina(v) {
  return pagina({
    titel: `${v.titel} – Veiling Analyser`, beschrijving: v.kort, pad: `/verhalen/${v.slug}`, actief: 'verhalen',
    inhoud: `<section class="sectie"><article class="wrap smal artikel">
  <p class="kruimel"><a href="/verhalen/">Verhalen</a></p>
  <h1 style="font-size:clamp(32px,4.4vw,48px)">${v.titel}</h1>
  <p class="intro" style="margin:14px 0 8px">${v.kort}</p>
  ${v.inhoud}
  <div class="melding" style="margin:32px 0 0;display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center"><p style="margin:0;flex:1 1 300px;font-weight:600">Laat de app het rekenwerk doen: plak de link van een kavel en zie tot hoeveel je kunt bieden.</p><a class="knop knop-hoofd" href="/app">Probeer het gratis</a></div>
</article></section>`
  });
}
const VERHALEN_INDEX = pagina({
  titel: 'Verhalen en uitleg – Veiling Analyser', beschrijving: 'Uitleg over opgeld, btw en slim bieden op online veilingen.', pad: '/verhalen/', actief: 'verhalen',
  inhoud: `<section class="sectie"><div class="wrap">
  <h1 style="font-size:clamp(34px,4.6vw,52px)">Verhalen en uitleg</h1>
  <p class="intro" style="margin:14px 0 28px">Slimmer bieden op online veilingen, in gewone taal.</p>
  <ul class="gidslijst">${VERHALEN.map(v => `<li><a href="/verhalen/${v.slug}"><b>${v.titel}</b><span>${v.kort}</span></a></li>`).join('')}</ul>
</div></section>`
});

// ── Over ons en contact ──
const OVER = pagina({
  titel: 'Over ons en contact – Veiling Analyser', beschrijving: 'Veiling Analyser is een handelsnaam van Xtenate uit Waalwijk. Zo neem je contact op.', pad: '/over', actief: 'over',
  inhoud: `<section class="sectie"><div class="wrap smal artikel">
  <h1 style="font-size:clamp(34px,4.6vw,52px)">Over Veiling Analyser</h1>
  <p class="intro" style="margin:14px 0 8px">Veiling Analyser helpt je bepalen tot welk bedrag je op een veilingkavel kunt bieden, met echte prijzen en alle kosten meegerekend.</p>
  <h2>Waarom deze app</h2>
  <p>Iedereen die online op veilingen biedt, kent het: je ziet een kavel dat een koopje lijkt, de klok tikt af en je biedt nog één keer. Pas na het gunnen zie je wat je echt betaalt: opgeld, btw, soms kavelkosten. En dan nog de vraag of je het ooit voor meer verkoopt dan je ervoor gaf.</p>
  <p>Dat uitzoeken kost per kavel al snel een kwartier: de voorwaarden lezen, advertenties vergelijken, rekenen. Veiling Analyser doet het in ongeveer een halve minuut. Je plakt de link, en je ziet wat het kavel je in totaal kost, wat het tweedehands opbrengt en tot welk bod het de moeite waard is.</p>
  <h2>Waar we op letten</h2>
  <ul class="lijst">
    <li><b>Eerlijk boven mooi.</b> Weinig vergelijkbaar aanbod of twijfel over het product? Dan staat dat erbij, in plaats van een verzonnen getal.</li>
    <li><b>Alle kosten mee.</b> Opgeld, btw en vaste kosten komen van de kavelpagina en tellen altijd mee.</li>
    <li><b>Jij beslist.</b> Prijzen, kosten en je marge pas je zelf aan; het maximale bod rekent direct mee.</li>
    <li><b>Zo min mogelijk gegevens.</b> We vragen alleen je e-mailadres en verkopen niets door.</li>
  </ul>
  <h2>Wie zit erachter</h2>
  <p>Veiling Analyser is een handelsnaam van ${BEDRIJF.naam}, een klein bedrijf uit Waalwijk. We bouwen en onderhouden de app zelf. Elke melding die je via <i>Klopt er iets niet?</i> stuurt, lezen we zelf, en daarmee maken we de app beter.</p>
  <h2>Contact</h2>
  <p>Vragen, ideeën of iets dat niet klopt? Mail naar <a href="mailto:${BEDRIJF.email}">${BEDRIJF.email}</a>. We reageren meestal binnen twee werkdagen.</p>
  <div class="tabel-box"><table class="tabel"><tbody>
    <tr><td>Bedrijf</td><td>${BEDRIJF.naam}</td></tr>
    <tr><td>Adres</td><td>${BEDRIJF.adres}</td></tr>
    <tr><td>KvK-nummer</td><td>${BEDRIJF.kvk}</td></tr>
    <tr><td>Btw-nummer</td><td>${BEDRIJF.btw}</td></tr>
    <tr><td>E-mail</td><td><a href="mailto:${BEDRIJF.email}">${BEDRIJF.email}</a></td></tr>
  </tbody></table></div>
</div></section>`
});

// ── Zo rekent de app ──
const REKENEN = pagina({
  titel: 'Zo rekent de app – Veiling Analyser', beschrijving: 'Wat Veiling Analyser meerekent in het maximale bod, wat niet, en waarom een particulier en een handelaar een andere opbrengst halen.', pad: '/hoe-we-rekenen', actief: '',
  inhoud: `<section class="sectie"><div class="wrap smal artikel">
  <h1 style="font-size:clamp(34px,4.6vw,52px)">Zo rekent de app</h1>
  <p class="intro" style="margin:14px 0 8px">Het maximale bod is een rekensom met twee kanten: wat het kavel je kost, en wat je er later voor krijgt. Hier staat precies wat erin zit, wat niet, en waar de uitkomst voor jou anders kan uitvallen.</p>

  <h2>1. Wat het kavel je kost</h2>
  <ul class="lijst">
    <li><b>Je bod</b>, of het huidige bod als je zelf niets invult.</li>
    <li><b>Opgeld</b>: het percentage dat het veilinghuis bovenop je bod rekent.</li>
    <li><b>Vaste kosten per kavel</b>, zoals kavelkosten of administratiekosten, als de veiling die heeft.</li>
    <li><b>Btw</b> volgens de regeling van het kavel: over bod en opgeld, alleen over het opgeld (margeregeling), of niet.</li>
    <li><b>Je eigen verkoopkosten</b> per kavel, als je die in de instellingen invult (bijvoorbeeld verzending of platformkosten).</li>
  </ul>
  <p>De kosten leest de app van de kavelpagina. Staan ze daar niet, dan gebruikt de app jouw instelling voor dat veilinghuis of een standaardwaarde, en zegt dat erbij. De voorwaarden van het veilinghuis gaan altijd voor.</p>

  <h2>2. Wat je er later voor krijgt</h2>
  <p>De <b>verwachte verkoopprijs</b> is wat een particulier er in Nederland of België realistisch voor krijgt als hij het binnen een paar weken verkoopt aan een andere particulier. De app baseert dat op advertenties van hetzelfde product in een vergelijkbare staat en, waar die er zijn, op verkochte items. Vraagprijzen liggen meestal hoger dan wat er echt betaald wordt; daar corrigeert de app voor.</p>
  <p>Bij <b>auto's en andere voertuigen</b> met een Nederlands kenteken haalt de app het exacte model, de eerste toelating, de catalogusprijs en het oordeel over de tellerstand uit de open data van de RDW. Vraagprijzen van autobedrijven staan apart: die zijn inclusief garantie, afleveringskosten en hun marge. Als particulier krijg je meestal 8 tot 15% minder dan zo'n vraagprijs.</p>

  <h2>3. Het maximale bod</h2>
  <p>De app zoekt het hoogste bod waarbij na alle kosten jouw <b>gewenste marge</b> overblijft (standaard 20% van de verkoopprijs; je kunt die zelf instellen). Het <b>break-evenbod</b> is het bod waarbij je precies quitte speelt.</p>
  <div class="tabel-box"><table class="tabel"><caption>Voorbeeld: verwachte verkoop €1.000, 20% marge, 17% opgeld, btw over bod en opgeld</caption><tbody>
    <tr><td>Verwachte verkoopprijs</td><td>€1.000</td></tr>
    <tr><td>Daarvan wil je overhouden (20%)</td><td>€200</td></tr>
    <tr><td>Mag het kavel in totaal kosten</td><td>€800</td></tr>
    <tr class="totaal"><td>Maximaal bod (€800 ÷ 1,17 ÷ 1,21)</td><td>€565</td></tr>
  </tbody></table></div>

  <h2>4. Wat de app niet meerekent</h2>
  <ul class="lijst">
    <li>Transport, ophalen en eventuele kosten als je te laat ophaalt</li>
    <li>Reparatie, onderdelen, schoonmaken en keuring (zoals APK)</li>
    <li>Garantie die jij aan je koper geeft</li>
    <li>Onderhandelen: kopers bieden vaak minder dan je vraagt</li>
    <li>Jouw eigen btw of belasting over de winst als je zakelijk doorverkoopt</li>
    <li>Opslag, je tijd en het risico dat iets langer blijft staan of niet verkoopt</li>
    <li>Schade of gebreken die niet op de pagina of de foto's staan</li>
  </ul>
  <p>Wil je die toch meetellen, vul ze dan in als verkoopkosten of kies een hogere gewenste marge.</p>

  <h2>5. Particulier of handelaar: wie verkoopt maakt uit</h2>
  <p>Hetzelfde kavel levert niet voor iedereen hetzelfde op. Een handelaar met een vaste klantenkring, een showroom of garantie kan vaak meer vragen dan een particulier. Verkoop je juist aan een handelaar, opkoper of als inruil, dan krijg je meestal minder. De app rekent met de verkoop van particulier aan particulier, omdat dat voor iedereen het eerlijkste vergelijkingspunt is.</p>
  <p><b>Btw-plichtige ondernemer?</b> De app rekent niet met de btw die je over je verkoop afdraagt. Je winst valt dan lager uit dan getoond, en bij margekavels is ook het maximale bod te hoog. Met de kleineondernemersregeling (KOR) geldt dit niet. Twijfel je, vraag het je boekhouder.</p>
  <p>Weet je uit ervaring dat jij meer of minder haalt? Pas de verwachte verkoopprijs bij het kavel dan zelf aan. Het maximale bod rekent direct mee.</p>

  <h2>6. Een hulpmiddel, geen garantie</h2>
  <p>De prijzen komen van advertenties van anderen en, als die bevestigd zijn, van verkochte items. Die kunnen onvolledig of verouderd zijn of over een net iets ander product gaan. Bij te weinig vergelijkbaar aanbod (minder dan drie passende advertenties met een controleerbare link) geeft de app geen advies. Jij beslist of en hoeveel je biedt. Zie ook artikel 3 van de <a href="/voorwaarden">voorwaarden</a>.</p>
</div></section>`
});

// ── Engels ──
const HOME_EN = pagina({
  taal: 'en', titel: 'Veiling Analyser – know how much to bid',
  beschrijving: 'Paste the link of an auction lot. Veiling Analyser finds real prices on Marktplaats, 2dehands and eBay, adds the buyer\'s premium and VAT, and tells you how much you can bid.',
  pad: '/en/', actief: '',
  inhoud: `<section class="held"><div class="wrap rij">
  <div>
    <p class="boventitel">For auctions in the Netherlands and Belgium</p>
    <h1>Know how much to bid, before you bid.</h1>
    <p class="intro">Paste the link of an auction lot. Veiling Analyser checks what the same product really sells for today on Marktplaats, 2dehands and eBay, adds the buyer's premium and VAT, and tells you the highest bid that still makes sense.</p>
    <div class="knoppen"><a class="knop knop-hoofd" href="/app">Analyse your first lot for free</a><a class="knop knop-twee" href="#how">How it works</a></div>
    <p class="klein">${WELKOM} free analyses with your account. They never expire. No payment details needed. The app itself is in Dutch.</p>
  </div>
  <div>${voorbeeld(false)}</div>
</div></section>
<section class="sectie sectie-wit" id="how"><div class="wrap">
  <h2>How it works</h2>
  <div class="rij">
    <div class="kaart kaart-grijs"><span class="stap-nr">1</span><h3>Paste the link</h3><p>From any auction site. On your phone, share a lot straight to the app. You can add photos too.</p></div>
    <div class="kaart kaart-grijs"><span class="stap-nr">2</span><h3>The app finds prices</h3><p>Real listings and sold items from today, plus the new price. With links, so you can check everything yourself.</p></div>
    <div class="kaart kaart-grijs"><span class="stap-nr">3</span><h3>Bid up to the tag</h3><p>The highest bid that still leaves your margin after premium, VAT and selling costs.</p></div>
  </div>
</div></section>
<section class="sectie"><div class="wrap rij">
  <div><h2>The bid is not what you pay</h2><p class="intro">Auction houses add a buyer's premium and VAT, sometimes a fixed fee per lot. A €40 bid quickly becomes almost €57. Veiling Analyser reads the costs from the lot page and always includes them.</p></div>
  <div class="kaart"><div class="tabel-box"><table class="tabel"><caption>Example at 17% premium and 21% VAT</caption><tbody><tr><td>Your bid</td><td>€40.00</td></tr><tr><td>Premium 17%</td><td>€6.80</td></tr><tr><td>VAT 21% on bid and premium</td><td>€9.83</td></tr><tr class="totaal"><td>What you really pay</td><td>€56.63</td></tr></tbody></table></div></div>
</div></section>
<section class="sectie sectie-zacht"><div class="wrap">
  <h2>Honest prices, no guesswork</h2>
  <div class="rij">
    <div><h3>Real listings</h3><p>Prices come from today's listings and sold items, with a link to every source.</p></div>
    <div><h3>Says so when it is unsure</h3><p>Few listings or doubt about the product? It tells you, instead of showing a nice but made-up number.</p></div>
    <div><h3>You stay in control</h3><p>Adjust prices, costs and your margin. The maximum bid updates instantly.</p></div>
  </div>
  <p class="melding" style="margin-top:24px">The app looks at photos to recognise the product, but it cannot see every detail. Always check for damage or defective parts yourself, ideally on the viewing day.</p>
</div></section>

<section class="sectie sectie-donker"><div class="wrap rij" style="align-items:center">
  <div><h2 style="margin-bottom:8px">Paste your first lot</h2><p>${WELKOM} free analyses. No payment details needed.</p></div>
  <div style="flex:0 1 auto"><a class="knop knop-messing" href="/app">Start free</a></div>
</div></section>`,
  script: REVIEWS_JS(false)
});
const PRIJZEN_EN = pagina({ taal: 'en', titel: 'Pricing – Veiling Analyser', beschrijving: 'Start with ' + WELKOM + ' free analyses. One-off bundles from €4.99 and subscriptions from €4.99 a month.', pad: '/en/pricing', actief: 'prijzen', inhoud: prijzenInhoud(false) });

// ── Wegschrijven ──
const BESTANDEN = {
  'index.html': HOME_NL, 'prijzen.html': PRIJZEN_NL, 'over.html': OVER, 'hoe-we-rekenen.html': REKENEN,
  'veilinggids/index.html': GIDS_INDEX, 'verhalen/index.html': VERHALEN_INDEX,
  'en/index.html': HOME_EN, 'en/pricing.html': PRIJZEN_EN
};
GIDS.forEach(h => { BESTANDEN['veilinggids/' + h.slug + '.html'] = gidsPagina(h); });
VERHALEN.forEach(v => { BESTANDEN['verhalen/' + v.slug + '.html'] = verhaalPagina(v); });
const urls = Object.keys(BESTANDEN).map(p => 'https://veilinganalyser.nl/' + p.replace(/index\.html$/, '').replace(/\.html$/, ''));
BESTANDEN['sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map(u => '  <url><loc>' + u + '</loc></url>').join('\n') + '\n</urlset>\n';
BESTANDEN['robots.txt'] = 'User-agent: *\nDisallow: /api/\nAllow: /\nSitemap: https://veilinganalyser.nl/sitemap.xml\n';

rmSync(UIT, { recursive: true, force: true });
for (const [pad, inhoud] of Object.entries(BESTANDEN)) {
  const doel = join(UIT, pad);
  mkdirSync(dirname(doel), { recursive: true });
  writeFileSync(doel, inhoud);
}
for (const nl of [true, false]) writeFileSync(new URL('./www/reviews-' + (nl ? 'nl' : 'en') + '.js', import.meta.url), REVIEWS_CODE(nl));
console.log('Website gebouwd: ' + Object.keys(BESTANDEN).length + ' bestanden in site/www');
