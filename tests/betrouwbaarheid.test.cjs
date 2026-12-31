// Unit-tests voor de betrouwbaarheidsscore en productherkenning (zonder AI, zonder netwerk)
const assert = require('assert');
globalThis.global = globalThis;
require('../kern.js');
const K = globalThis.VAKern;
const nu = Date.now();
const ad = (titel, prijs, soort, extra) => Object.assign({ platform: 'Marktplaats', titel, prijs, soort: soort || 'vraagprijs', url: 'https://x.nl/' + Math.random(), bevestigd: true, datum: null }, extra);
const pr = (ads, extra) => Object.assign({ live: true, opgehaald_op: nu, marktplaats: { gemiddeld: 300, vertrouwen: 'hoog' }, tweedehands: ads }, extra);
const pagina = { gevonden: true, merk: 'DeWalt', model: 'DCD791', variant: '', titel: 'DeWalt DCD791 accuboormachine', zoekterm: 'dewalt dcd791' };
let n = 0; const t = (naam, f) => { f(); n++; console.log('ok -', naam); };

t('geen advertenties = onvoldoende', () => {
  const b = K.berekenBetrouwbaarheid(pr([]), pagina, 'DeWalt DCD791', '', nu);
  assert.strictEqual(b.niveau, 'onvoldoende');
});
t('niet live = onvoldoende, ook met advertenties', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791 set', 250)], { live: false }), pagina, 'x', '', nu);
  assert.strictEqual(b.niveau, 'onvoldoende');
});
t('advertenties van een ander type tellen niet mee', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD796 boor', 200), ad('Makita boormachine', 100), ad('DeWalt DCD790', 150)]), pagina, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 0); assert.strictEqual(b.niveau, 'onvoldoende');
});
t('zes passende vraagprijzen zonder verkoop: nooit hoog', () => {
  const ads = [1, 2, 3, 4, 5, 6].map(i => ad('DeWalt DCD791 ' + i, 200 + i * 5));
  const b = K.berekenBetrouwbaarheid(pr(ads), pagina, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 6); assert.strictEqual(b.niveau, 'middel');
});
t('vijf passende met verkochte items kan hoog zijn', () => {
  const ads = [ad('DeWalt DCD791 a', 210, 'verkocht', { platform: 'eBay' }), ad('DeWalt DCD791 b', 220, 'verkocht', { platform: 'eBay' }), ad('DeWalt DCD791 c', 230, 'verkocht', { platform: 'eBay' }), ad('DeWalt DCD791 d', 240), ad('DeWalt DCD791 e', 250)];
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 230, vertrouwen: 'laag' } }), pagina, 'x', '', nu);
  assert.strictEqual(b.niveau, 'hoog', JSON.stringify(b));
});
t('AI-vertrouwen "hoog" verandert de score niet', () => {
  const a = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791', 200)], { marktplaats: { gemiddeld: 200, vertrouwen: 'hoog' } }), pagina, 'x', '', nu);
  const c = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791', 200)], { marktplaats: { gemiddeld: 200, vertrouwen: 'laag' } }), pagina, 'x', '', nu);
  assert.strictEqual(a.score, c.score); assert.strictEqual(a.niveau, 'onvoldoende');
});
t('verwachte prijs ver boven de gevonden prijzen kost punten', () => {
  const ads = [ad('DeWalt DCD791 a', 100), ad('DeWalt DCD791 b', 110), ad('DeWalt DCD791 c', 105)];
  const goed = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 100 } }), pagina, 'x', '', nu);
  const slecht = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 140 } }), pagina, 'x', '', nu);
  assert.ok(slecht.score === goed.score - 10, goed.score + ' vs ' + slecht.score);
});
t('oude advertenties verlagen de actualiteit', () => {
  const oud = new Date(nu - 200 * 864e5).toISOString().slice(0, 10);
  const ads = [ad('DeWalt DCD791 a', 200, 'vraagprijs', { datum: oud }), ad('DeWalt DCD791 b', 210, 'vraagprijs', { datum: oud })];
  const b = K.berekenBetrouwbaarheid(pr(ads), pagina, 'x', '', nu);
  assert.strictEqual(b.factoren.find(f => f.naam === 'Actualiteit').punten, 3);
});
t('variantwoord pro: iPhone 13 matcht niet met iPhone 13 Pro', () => {
  const p = { gevonden: true, merk: 'Apple', model: 'iPhone 13', variant: '128GB' };
  const b = K.berekenBetrouwbaarheid(pr([ad('Apple iPhone 13 Pro 128GB', 600), ad('Apple iPhone 13 128GB', 450)]), p, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 1);
});
t('modelnummer met streepje wordt herkend', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('Dewalt DCD-791 accuboor', 150)]), pagina, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 1);
});
t('zonder merk of model is er niets te toetsen: advertenties tellen maar worden gemeld', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('Houten kast', 80), ad('Kast eiken', 90), ad('Kastje', 70)]), { gevonden: true }, 'houten kast', '', nu);
  assert.strictEqual(b.aantal_passend, 3);
  assert.ok(/niet te toetsen/.test(b.factoren[1].tekst));
});
t('door gebruiker opgegeven naam telt als eis', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('Sony WH-1000XM4 koptelefoon', 150), ad('Sony WH-1000XM5', 250)]), { gevonden: true }, 'Sony WH-1000XM4', 'Sony WH-1000XM4', nu);
  assert.strictEqual(b.aantal_passend, 1);
});
t('titel zonder merk maar met modelnummer past; zonder typenummer is het merk nodig', () => {
  assert.strictEqual(K.berekenBetrouwbaarheid(pr([ad('DCD791 accuboor 18V', 150)]), pagina, 'x', '', nu).aantal_passend, 1);
  const p2 = { gevonden: true, merk: 'Bosch', model: 'boormachine', variant: '' };
  assert.strictEqual(K.berekenBetrouwbaarheid(pr([ad('Bosch boormachine groen', 40), ad('Makita boormachine', 45)]), p2, 'x', '', nu).aantal_passend, 1);
});
t('herkenning: merk + modelnummer in titel = zeker', () => {
  assert.strictEqual(K.bepaalHerkenning(pagina, 'DeWalt DCD791', '', null).zekerheid, 'zeker');
});
t('herkenning: geen modelnummer = onzeker', () => {
  assert.strictEqual(K.bepaalHerkenning({ gevonden: true, merk: 'Bosch', model: 'boormachine', variant: '', titel: 'Bosch boormachine' }, 'x', '', null).zekerheid, 'onzeker');
});
t('herkenning: niets herkend = onvoldoende; opgegeven door gebruiker = bevestigd', () => {
  assert.strictEqual(K.bepaalHerkenning(null, '', '', null).zekerheid, 'onvoldoende');
  assert.strictEqual(K.bepaalHerkenning(null, 'iets', 'iets', null).zekerheid, 'bevestigd');
});
t('herkenning zakt naar onzeker als advertenties niet passen', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('Makita a', 1), ad('Makita b', 1), ad('Makita c', 1)]), pagina, 'x', '', nu);
  assert.strictEqual(K.bepaalHerkenning(pagina, 'x', '', b).zekerheid, 'onzeker');
});
t('partijen van meerdere stuks tellen niet mee voor één stuk', () => {
  const p = { gevonden: true, merk: 'Pokemon', model: '', variant: '' };
  const b = K.berekenBetrouwbaarheid(pr([ad('Pokémon - 10 Booster pack - Scarlet & Violet', 8), ad('Pokémon 20 Booster pack mix van 20', 59), ad('Pokemon booster pack sv1s losse pack', 9), ad('Pokemon booster pack 151 pack', 12)]), p, 'Pokemon booster pack', '', nu);
  assert.strictEqual(b.aantal_passend, 2, JSON.stringify(b.afgekeurd));
});
t('partij-kavel mag wel partij-advertenties vergelijken', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791 set van 10', 800), ad('DeWalt DCD791 partij 10 stuks', 900)]), Object.assign({}, pagina, { aantal_stuks: 10 }), 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 2);
});
t('defecte advertentie telt niet mee bij een werkend product, en omgekeerd', () => {
  const ads = [ad('DeWalt DCD791 werkt perfect', 200), ad('DeWalt DCD791 gebarsten behuizing', 80), ad('DeWalt DCD791 accuboor', 190)];
  assert.strictEqual(K.berekenBetrouwbaarheid(pr(ads), pagina, 'x', '', nu).aantal_passend, 2);
  const defect = Object.assign({}, pagina, { staat: 'defect' });
  assert.strictEqual(K.berekenBetrouwbaarheid(pr(ads), defect, 'x', '', nu).aantal_passend, 1);
});
t('veilingkavels zijn geen marktprijs', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791 (veilingkavel, uitstekende staat)', 900), ad('DeWalt DCD791 boor', 150, 'vraagprijs', { url: 'https://www.hnvi.nl/kavel/1' }), ad('DeWalt DCD791 los', 160)]), pagina, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 1);
});
t('advertenties ouder dan een jaar tellen niet mee', () => {
  const oud = new Date(nu - 400 * 864e5).toISOString().slice(0, 10);
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791 a', 150, 'vraagprijs', { datum: oud }), ad('DeWalt DCD791 b', 160), ad('DeWalt DCD791 c', 170)]), pagina, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 2);
});
t('minder dan twee passende advertenties = onvoldoende, met uitleg', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791 los', 150), ad('DeWalt DCD796', 160)]), pagina, 'x', '', nu);
  assert.strictEqual(b.niveau, 'onvoldoende'); assert.ok(/maar één advertentie/.test(b.reden));
});
t('modelnaam met cijfers als "iPhone 13 128GB" wordt niet als partij gezien', () => {
  const p = { gevonden: true, merk: 'Apple', model: 'iPhone 13', variant: '128GB' };
  const b = K.berekenBetrouwbaarheid(pr([ad('iPhone 13 128GB blauw', 250), ad('Apple iPhone 13 128GB zwart', 240)]), p, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 2);
});
// ── A: jaartal ──
const mac = { gevonden: true };
const macExtra = 'Apple MacBook Pro 14 inch M3 2023, scherm gebarsten, werkt verder';
t('A: jaartal hoeft niet in de titel te staan', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('Apple 14" MacBook Pro M3 / 8 GB / 1 TB SSD', 1250), ad('MacBook Pro 14 inch M3 16GB', 1150)]), mac, 'Apple MacBook Pro 14 inch M3 2023', 'Apple MacBook Pro 14 inch M3 2023', nu);
  assert.strictEqual(b.aantal_passend, 2, JSON.stringify(b.afgekeurd));
});
t('A: aantoonbaar ander modeljaar (2 jaar of meer) wordt uitgesloten, een jaar verschil niet', () => {
  const p = (titels) => K.berekenBetrouwbaarheid(pr(titels.map(x => ad(x, 900))), mac, 'MacBook Pro 14 M3 2023', 'MacBook Pro 14 M3 2023', nu);
  const b = p(['MacBook Pro 14 M3 2021', 'MacBook Pro 14 M3 2024', 'MacBook Pro 14 M3 2023', 'MacBook Pro 14 M3']);
  assert.strictEqual(b.aantal_passend, 3, JSON.stringify(b.afgekeurd));
  assert.ok(/ander modeljaar/.test(JSON.stringify(b.afgekeurd)));
});
t('A: garantiejaar of aankoopjaar in de titel telt niet als modeljaar', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('MacBook Pro 14 M3 garantie tot 2027', 900), ad('MacBook Pro 14 M3 gekocht in 2021', 900)]), mac, 'MacBook Pro 14 M3 2023', 'MacBook Pro 14 M3 2023', nu);
  assert.strictEqual(b.aantal_passend, 2);
});
t('A: GPU-typenummer als RTX 2060 is geen jaartal', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('Asus RTX 2060 6GB', 150), ad('MSI RTX 2060 Super', 170)]), mac, 'RTX 2060', 'RTX 2060', nu);
  assert.strictEqual(b.jaar_eis, null); assert.ok(b.aantal_passend >= 1);
});
// ── B: staat en afkeurreden ──
const advMacWerkend = { titel: 'Apple Macbook Pro 2023 14" M3/ 8GB/ 1TB SSD / in Nieuwstaat', staat: 'zo goed als nieuw' };
t('B: werkende MacBook bij een defect kavel wordt afgekeurd, met duidelijke reden', () => {
  const pp = pr([ad(advMacWerkend.titel, 1350, 'vraagprijs', { staat: advMacWerkend.staat })]);
  const b = K.berekenBetrouwbaarheid(pp, null, 'Apple MacBook Pro 14 inch M3 2023', macExtra, nu);
  const a = pp.tweedehands[0];
  assert.strictEqual(a.past, false); assert.strictEqual(a.afkeur, 'werkend exemplaar (kavel is defect)');
  assert.ok(/gebarsten/.test(a.afkeur_detail) && /zo goed als nieuw/.test(a.afkeur_detail), a.afkeur_detail);
  assert.strictEqual(b.kavel_defect, true); assert.strictEqual(b.kavel_defect_woord, 'gebarsten');
});
t('B: defecte advertentie bij een defect kavel telt wel mee; staat-veld met defectwoord ook', () => {
  const pp = pr([ad('MacBook Pro 14 M3 scherm gebarsten', 600), ad('MacBook Pro 14 M3', 650, 'vraagprijs', { staat: 'defect' })]);
  const b = K.berekenBetrouwbaarheid(pp, null, 'Apple MacBook Pro 14 inch M3 2023', macExtra, nu);
  assert.strictEqual(b.aantal_passend, 2, JSON.stringify(pp.tweedehands.map(a => [a.afkeur, a.afkeur_detail])));
});
t('B: elke afkeuring heeft een reden en een detail', () => {
  const pp = pr([ad('DeWalt DCD796', 100), ad('DeWalt DCD791 10 stuks', 900), ad('DeWalt DCD791 veilingkavel', 900), ad('DeWalt DCD791 kapot', 20)]);
  K.berekenBetrouwbaarheid(pp, pagina, 'x', '', nu);
  pp.tweedehands.forEach(a => { assert.strictEqual(a.past, false); assert.ok(a.afkeur && a.afkeur_detail, JSON.stringify(a)); });
});
// ── C: score en onvoldoende ──
t('C: alleen passende advertenties tellen mee voor bronnen en actualiteit', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('Makita a', 100), ad('Makita b', 100), ad('Makita c', 100)]), pagina, 'x', '', nu);
  assert.strictEqual(b.factoren.find(f => f.naam === 'Kwaliteit van de bronnen').punten, 0);
  assert.strictEqual(b.factoren.find(f => f.naam === 'Actualiteit').punten, 0);
});
t('C: minder dan twee passende advertenties: score hooguit 24 en altijd onvoldoende (willekeurige invoer)', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const titels = ['DeWalt DCD791 los', 'DeWalt DCD791 set', 'DeWalt DCD796', 'Makita boor', 'DeWalt DCD791 kapot', 'DeWalt DCD791 10 stuks', 'DeWalt DCD791 veilingkavel', 'DeWalt DCD791 accu'];
  let gezien = 0;
  for (let i = 0; i < 400; i++) {
    const ads = Array.from({ length: Math.floor(rnd() * 12) }, () => ad(titels[Math.floor(rnd() * titels.length)], 50 + Math.floor(rnd() * 300), rnd() < 0.3 ? 'verkocht' : 'vraagprijs', { bevestigd: rnd() < 0.8, datum: rnd() < 0.5 ? new Date(nu - rnd() * 100 * 864e5).toISOString().slice(0, 10) : null }));
    const b = K.berekenBetrouwbaarheid(pr(ads, { live: rnd() < 0.9 }), pagina, 'x', '', nu);
    if (b.aantal_passend < 2 || !pr(ads).live) { gezien++; }
    if (b.aantal_passend < 2) { assert.ok(b.score <= 24, 'score ' + b.score); assert.strictEqual(b.niveau, 'onvoldoende'); }
  }
  assert.ok(gezien > 20);
});
t('C: de begrenzing staat in de uitleg', () => {
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791 los', 200)]), pagina, 'x', '', nu);
  assert.ok(b.score <= 24 && b.begrensd && b.factoren.some(f => f.naam === 'Begrenzing'));
});

// Ontkenningen: "geen schade" is geen defectmelding, echte defectmeldingen blijven gevonden
t('negatie: ontkende defectwoorden zijn geen defect', () => {
  ['geen schade', 'Geen schade aan het toestel', 'niet defect', 'zonder schade', 'zonder defecten', 'vrij van gebreken', 'Vrij van schade en gebreken',
   'geen enkele schade', 'niet beschadigd', 'nooit defect geweest', 'geen gebreken', 'geen defecten bekend', 'nergens schade', 'zonder krassen of schade',
   'in perfecte staat, geen schade of defect', 'NIET kapot', 'niet gebarsten'].forEach(z => assert.strictEqual(K.defectWoord(z), null, z));
});
t('negatie: echte defectmeldingen blijven gevonden', () => {
  ['defect', 'Scherm gebarsten', 'kapot scherm', 'waterschade', 'water schade aanwezig', 'beschadigd', 'niet werkend', 'werkt niet meer', 'voor onderdelen',
   'met schade', 'heeft gebreken', 'defecte accu', 'gebroken scherm', 'MacBook Pro, scherm kapot'].forEach(z => assert.ok(K.defectWoord(z), z));
});
t('negatie: ontkenning in andere zin geldt niet', () => {
  assert.ok(K.defectWoord('Geen krassen. Scherm defect'));
  assert.ok(K.defectWoord('niet origineel, wel defect'));
  assert.ok(K.defectWoord('Geen doos, schade aan behuizing'));
});
t('negatie: contrastwoord heft ontkenning op', () => {
  assert.ok(K.defectWoord('niet origineel wel defect'));
  assert.ok(K.defectWoord('geen doos maar schade aan scherm'));
});
t('negatie: gemengd, eerste echte melding wordt gevonden', () => {
  assert.strictEqual(K.defectWoord('geen schade, maar accu defect').toLowerCase(), 'defect');
  assert.strictEqual(K.defectWoord('zonder schade of gebreken'), null);
});
t('negatie: niet-werkend blijft defect ondanks "niet"', () => {
  assert.ok(K.defectWoord('toestel is niet werkend'));
  assert.ok(K.defectWoord('werkt niet'));
});
t('negatie: kavel met "geen schade" is niet defect, advertentie met "defect" wordt dan afgekeurd', () => {
  const pg = { gevonden: true, merk: 'DeWalt', model: 'DCD791', variant: '', titel: 'DeWalt DCD791 zonder schade', staat: 'goed, vrij van gebreken', zoekterm: 'dewalt dcd791' };
  const ads = [ad('DeWalt DCD791 defect', 100), ad('DeWalt DCD791 a', 200), ad('DeWalt DCD791 b', 210), ad('DeWalt DCD791 c', 220)];
  const b = K.berekenBetrouwbaarheid(pr(ads), pg, 'DeWalt DCD791', '', nu);
  assert.strictEqual(b.kavel_defect, false); assert.strictEqual(b.aantal_passend, 3);
});
t('negatie: kavel met "geen schade" in titel en defect in advertentie: advertentie afgekeurd, niet omgekeerd', () => {
  const pg = { gevonden: true, merk: 'DeWalt', model: 'DCD791', variant: '', titel: 'DeWalt DCD791 geen schade', zoekterm: 'x' };
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791 niet defect', 200), ad('DeWalt DCD791 defect', 90)]), pg, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 1); assert.strictEqual(b.kavel_defect, false);
});
t('negatie: echt defect kavel blijft defect', () => {
  const pg = { gevonden: true, merk: 'DeWalt', model: 'DCD791', variant: '', titel: 'DeWalt DCD791 defect', zoekterm: 'x' };
  const b = K.berekenBetrouwbaarheid(pr([ad('DeWalt DCD791 a', 200)]), pg, 'x', '', nu);
  assert.strictEqual(b.kavel_defect, true);
});

// Hoeveelheid: inhoud van één product, aantal producten in een advertentie, partij
t('hoeveelheid: inhoud van één pack is geen aantal producten', () => {
  ['Pokémon booster pack (5 kaarten)', 'Pokemon Scarlet & Violet booster pack 5 kaarten', 'Japans boosterpack met 5 kaarten', 'Booster pack 10 kaarten per pack',
   'Pokémon pack - 11 cards', 'Pokemon booster, vijf kaarten', 'Sealed booster pack (5 kaartjes)', 'Pokemon deck 60 kaarten', 'Elite Trainer Box 9 boosters'.replace('9 boosters', ''), 'Pokémon blister 10 kaarten',
   'Booster pack Wild Force 5 cards inside', 'Pokémon tin met 10 kaarten', 'Magic booster 15 kaarten'].forEach(z => assert.strictEqual(K.partijWoord(z), null, z));
});
t('hoeveelheid: meerdere producten in één advertentie blijft partij', () => {
  ['10 boosterpacks Pokémon', '10 booster packs Scarlet Violet', 'Pokemon 3 boosters', '2x Pokémon booster pack', 'Pokémon booster pack 10x', 'tien boosterpacks Pokémon',
   '5 packs Pokemon Japans', 'Pokémon 6 pakjes', '24 boosters Pokémon', '3 boxes Pokémon 151', 'Pokémon 2 displays', '4 tins Pokémon', 'Partij Pokémon boosters', 'Pokémon bulk', 'Pokémon collectie',
   'lot van 12 packs', 'drie packs Pokémon', '10 boosterpacks (5 kaarten per pack)', '8 stuks Pokémon packs'].forEach(z => assert.ok(K.partijWoord(z), z));
});
t('hoeveelheid: kaarten zonder verpakking zijn wel een aantal', () => {
  ['50 kaarten Pokémon', '100 kaarten Pokémon', '1000 kaarten Pokémon', 'Pokemon 20 cards', 'twintig'.replace('twintig', '12 kaarten Pokémon')].forEach(z => assert.ok(K.partijWoord(z), z));
});
t('hoeveelheid: modelnamen en setnamen met getallen zijn geen aantal', () => {
  ['iPhone 13 128GB', 'Pokémon 151 booster pack', 'Scarlet & Violet 151 pack', 'Samsung Galaxy S23', 'DeWalt DCD791 18V 2.0Ah', 'RTX 3060 12GB', 'Nintendo Switch OLED', 'Pokémon SV5 booster pack'].forEach(z => assert.strictEqual(K.partijWoord(z), null, z));
});
t('hoeveelheid: advertentie met "5 kaarten" voor een los pack wordt niet afgekeurd, 10 packs wel', () => {
  const pg = { gevonden: true, merk: 'Pokémon', model: 'Scarlet & Violet booster pack', variant: 'Japans', titel: 'Pokémon booster pack Japans', zoekterm: 'pokemon booster pack' };
  const ads = [ad('Pokémon Booster pack - Scarlet & Violet - Wild (Japans, ongeopend, 5 kaarten)', 8), ad('Pokemon Scarlet Violet booster pack Japans sealed', 7), ad('10 boosterpacks Pokémon Scarlet Violet Japans', 70), ad('Pokémon Scarlet Violet 3 packs Japans', 24)];
  const b = K.berekenBetrouwbaarheid(pr(ads), pg, 'Pokemon booster pack Japans', '', nu);
  assert.strictEqual(b.aantal_passend, 2);
  assert.ok(ads[2].afkeur === 'meerdere stuks' && ads[3].afkeur === 'meerdere stuks');
  assert.ok(ads[0].past !== false && ads[1].past !== false);
});
t('hoeveelheid: een partij-kavel mag partij-advertenties vergelijken', () => {
  assert.ok(K.partijWoord('Partij 10 boosterpacks Pokémon'));
  const pg = { gevonden: true, merk: 'Pokémon', model: 'booster pack', variant: '', titel: '10 boosterpacks Pokémon', aantal_stuks: 10, zoekterm: 'x' };
  const b = K.berekenBetrouwbaarheid(pr([ad('10 boosterpacks Pokémon', 70), ad('12 booster packs Pokémon', 80)]), pg, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 2);
});

// Chipvergelijking: de volledige chipvariant moet gelijk zijn
const chips = ['M1', 'M1 Pro', 'M1 Max', 'M1 Ultra', 'M2', 'M2 Pro', 'M2 Max', 'M2 Ultra', 'M3', 'M3 Pro', 'M3 Max', 'M4', 'M4 Pro', 'M4 Max'];
t('chip: chipsVan leest alle varianten', () => {
  chips.forEach(c => assert.deepStrictEqual(K.chipsVan('MacBook Pro 14 ' + c + ' 16GB'), [c.toLowerCase().replace(' ', '')], c));
  assert.deepStrictEqual(K.chipsVan('MacBook Pro M3Pro'), ['m3pro']);
  assert.deepStrictEqual(K.chipsVan('MacBook Pro 14 M3 pro 18GB'), ['m3pro']);
  assert.deepStrictEqual(K.chipsVan('MacBook Pro 14 M3 ProMotion scherm'), ['m3']);
  assert.deepStrictEqual(K.chipsVan('MacBook Pro 14 inch 2023 18GB'), []);
});
t('chip: elke chip past alleen bij zichzelf (volledige matrix)', () => {
  chips.forEach(kavel => {
    const e = K.matchEisen({ merk: 'Apple', model: 'MacBook Pro 14 inch ' + kavel, variant: '' }, null, '');
    chips.forEach(adChip => {
      const r = K.toetsEisen('Apple MacBook Pro 14 inch ' + adChip + ' 512GB', e);
      assert.strictEqual(r.past, kavel === adChip, 'kavel ' + kavel + ' / advertentie ' + adChip + ' -> ' + JSON.stringify(r));
    });
  });
});
t('chip: M3 tegenover M3 Pro of M3 Max met "Pro" in de productnaam', () => {
  const pg = { gevonden: true, merk: 'Apple', model: 'MacBook Pro 14 inch M3', variant: '2023', titel: 'Apple MacBook Pro 14 inch M3 2023', zoekterm: 'macbook pro 14 m3' };
  const ads = [ad('MacBook Pro 14" M3 Pro 18GB 512GB', 1500), ad('MacBook Pro 14 M3 Max 36GB', 2500), ad('Apple MacBook Pro 14 inch M3 8GB 512GB', 1200), ad('MacBook Pro 14 inch (M3, 2023) 16GB', 1300)];
  const b = K.berekenBetrouwbaarheid(pr(ads), pg, 'Apple MacBook Pro 14 inch M3 2023', '', nu);
  assert.strictEqual(b.aantal_passend, 2);
  assert.ok(/andere chip/.test(ads[0].afkeur_detail) && /andere chip/.test(ads[1].afkeur_detail), ads[0].afkeur_detail);
  assert.ok(/M3 Pro/.test(ads[0].afkeur_detail) && /M3 Max/.test(ads[1].afkeur_detail));
});
t('chip: M3 Pro kavel sluit gewone M3 uit en accepteert M3 Pro in andere schrijfwijze', () => {
  const pg = { gevonden: true, merk: 'Apple', model: 'MacBook Pro 14 inch M3 Pro', variant: '', titel: 'x', zoekterm: 'x' };
  const ads = [ad('MacBook Pro 14 M3 8GB', 1200), ad('MacBook Pro 14" M3 Pro 18GB', 1700), ad('MacBook Pro 14 M3Pro 18 GB', 1650), ad('MacBook Pro 14 inch M3 pro', 1600)];
  K.berekenBetrouwbaarheid(pr(ads), pg, 'Apple MacBook Pro 14 inch M3 Pro', '', nu);
  assert.deepStrictEqual(ads.map(a => a.past), [false, true, true, true]);
});
t('chip: advertentie met meerdere chips is geen eerlijke vergelijking', () => {
  const e = K.matchEisen({ merk: 'Apple', model: 'MacBook Pro 14 inch M3' }, null, '');
  assert.strictEqual(K.toetsEisen('MacBook Pro 14 M3 of M3 Pro te koop', e).past, false);
});
t('chip: producten zonder chip worden niet geraakt', () => {
  const e = K.matchEisen({ merk: 'Apple', model: 'iPhone 13', variant: '128GB' }, null, '');
  assert.strictEqual(e.chip, null);
  assert.strictEqual(K.toetsEisen('Apple iPhone 13 128GB blauw', e).past, true);
});

// ── Veilinghuizen, minimum van 3 passende advertenties en weigerregels ──────────────────────────────────────────────
const T19 = 'Pokemon booster pack Japans, Scarlet & Violet, nieuw';
const T29 = 'Apple MacBook Pro 14 inch M3 2023, scherm gebarsten, werkt verder';
const eb = (titel, prijs, extra) => ad(titel, prijs, 'vraagprijs', Object.assign({ platform: 'eBay' }, extra));
t('veilinghuis: Catawiki in titel, staat, bron of link wordt afgekeurd met reden', () => {
  const ads = [
    ad('Pokémon Booster pack - Scarlet & Violet - Wild (Japans, ongeopend, Catawiki-advertentie)', 8),
    ad('Pokemon booster pack Japans Scarlet Violet', 7, 'vraagprijs', { staat: 'via Catawiki, ongeopend' }),
    ad('Pokemon booster pack Japans Scarlet Violet sealed', 9, 'vraagprijs', { platform: 'Catawiki' }),
    ad('Pokemon booster pack Japans Scarlet Violet nieuw', 9, 'vraagprijs', { url: 'https://www.catawiki.com/nl/l/123-pokemon' }),
    ad('Pokemon booster pack Japans Scarlet Violet BVA Auctions kavel 12', 9), ad('Pokemon booster pack Japans Troostwijk', 9), ad('Pokemon booster pack Japans Scarlet Violet los pack', 7)
  ];
  const b = K.berekenBetrouwbaarheid(pr(ads), null, T19, T19, nu);
  assert.strictEqual(b.aantal_passend, 1);
  ads.slice(0, 6).forEach((a, i) => { assert.strictEqual(a.past, false, 'ad ' + i); assert.strictEqual(a.afkeur, 'veilingkavel', 'ad ' + i); assert.ok(/veilinghuis|veiling/.test(a.afkeur_detail), a.afkeur_detail); });
  assert.ok(/catawiki/i.test(ads[0].afkeur_detail) && /titel/.test(ads[0].afkeur_detail));
  assert.ok(/staat/.test(ads[1].afkeur_detail) && /bron/.test(ads[2].afkeur_detail));
  assert.strictEqual(ads[6].past !== false, true);
});
t('veilinghuis: gewone advertenties met een toevallig vergelijkbaar woord worden niet afgekeurd', () => {
  const ads = [ad('Pokemon booster pack Japans Scarlet Violet', 8), ad('Pokemon booster pack Japans Scarlet Violet, catalogus nieuw', 8)];
  K.berekenBetrouwbaarheid(pr(ads), null, T19, T19, nu);
  assert.ok(ads.every(a => a.past !== false));
});
t('veilinghuis: een veilingprijs telt niet mee voor de passende advertenties en niet voor de mediaan', () => {
  const pg = { gevonden: true, merk: 'DeWalt', model: 'DCD791', variant: '', titel: 'DeWalt DCD791', zoekterm: 'x' };
  const ads = [ad('DeWalt DCD791 a', 200), ad('DeWalt DCD791 b', 210), ad('DeWalt DCD791 c', 220), ad('DeWalt DCD791 Catawiki hamerprijs', 20), ad('DeWalt DCD791 Troostwijk kavel', 30)];
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 205 } }), pg, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 3); assert.strictEqual(b.mediaan_passend, 210);
});
t('T19 Pokémon: twee passende advertenties geven geen biedadvies, ook niet zonder veilingkavel', () => {
  const ads = [ad('Pokemon Scarlet & Violet booster pack Japans sealed', 7), ad('Pokémon Booster pack Scarlet & Violet Japans ongeopend (5 kaarten)', 8)];
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 7 } }), null, T19, T19, nu);
  assert.strictEqual(b.aantal_passend, 2); assert.strictEqual(b.niveau, 'onvoldoende'); assert.ok(b.score <= 24 && b.begrensd);
  assert.ok(/minstens 3/.test(b.reden) && /onvoldoende/.test(b.reden), b.reden);
});
t('T19 Pokémon: veilingkavel + één passende advertentie = onvoldoende, reden bij elke afkeuring', () => {
  const ads = [ad('Pokémon Booster pack - Scarlet & Violet - Wild (Japans, ongeopend, Catawiki-advertentie)', 8), eb('Pokemon Card Scarlet & Violet Booster pack Japanese', 9)];
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 8 } }), null, T19, T19, nu);
  assert.strictEqual(b.niveau, 'onvoldoende'); assert.strictEqual(ads[0].afkeur, 'veilingkavel'); assert.ok(ads[0].afkeur_detail);
  assert.strictEqual(b.afgekeurd.veilingkavel, 1);
});
t('T19 Pokémon: een te algemeen product (niet te toetsen) heeft minstens 5 passende advertenties nodig', () => {
  const drie = [ad('Pokemon Scarlet Violet booster pack Japans', 7), ad('Pokémon booster pack Japans Scarlet Violet', 8), ad('Pokemon Japans Scarlet Violet booster pack sealed', 9)];
  const b3 = K.berekenBetrouwbaarheid(pr(drie, { marktplaats: { gemiddeld: 8 } }), null, T19, T19, nu);
  assert.strictEqual(b3.aantal_passend, 3); assert.strictEqual(b3.niveau, 'onvoldoende'); assert.ok(/geen typenummer of uitvoering vaststellen/.test(b3.weigerreden), b3.reden);
  const vijf = drie.concat([ad('Pokemon booster pack Japans Scarlet Violet nieuw', 8), ad('Japans Pokemon Scarlet Violet booster pack', 9)]);
  const b5 = K.berekenBetrouwbaarheid(pr(vijf, { marktplaats: { gemiddeld: 8 } }), null, T19, T19, nu);
  assert.notStrictEqual(b5.niveau, 'onvoldoende');
});
const mb = (titel, prijs, staat) => eb(titel, prijs, { staat: staat || 'Beschadigd scherm, parts only' });
t('T29 MacBook: twee passende advertenties geven geen biedadvies', () => {
  const ads = [mb('Apple MacBook Pro 14" 2023 M3 8-Core 16GB 512GB A2918 - Damaged Display', 475), mb('Apple MacBook Pro 14" 2023 A2918 / M3 schermprobleem for parts', 520, 'Defect scherm, voor onderdelen')];
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 480 } }), null, T29, T29, nu);
  assert.strictEqual(b.aantal_passend, 2); assert.strictEqual(b.niveau, 'onvoldoende'); assert.strictEqual(b.kavel_defect, true);
});
t('T29 MacBook: drie vergelijkbare defecte-scherm-advertenties kunnen wel een (voorzichtig) advies geven', () => {
  const ads = [mb('Apple MacBook Pro 14" 2023 M3 8-Core 16GB 512GB A2918 - Damaged Display', 475), mb('Apple MacBook Pro 14" 2023 A2918 / M3 schermprobleem for parts', 520, 'Defect scherm, voor onderdelen'), mb('MacBook Pro 14 inch M3 2023 cracked screen werkt verder', 560, 'Gebarsten scherm, rest werkt')];
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 480, laag: 400, hoog: 600 } }), null, T29, T29, nu);
  assert.strictEqual(b.aantal_passend, 3); assert.notStrictEqual(b.niveau, 'onvoldoende', JSON.stringify(b)); assert.ok(['laag', 'middel'].includes(b.niveau));
});
t('T29 MacBook: M3 Pro, werkende exemplaren en veilingkavels tellen niet mee, ook niet als er drie "passend" lijken', () => {
  const ads = [mb('Apple MacBook Pro 14" 2023 A2918 M3 Damaged Display', 475), mb('MacBook Pro 14" 2023 M3 Pro 18GB Cracked Screen', 640), mb('MacBook Pro 14 2023 M3 Max cracked screen', 900),
    ad('Macbook Pro 14 2023 M3 8GB 1TB in nieuwstaat', 1350, 'vraagprijs', { staat: 'Werkend, zo goed als nieuw' }), mb('MacBook Pro 14 M3 2023 Catawiki cracked screen', 300)];
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 480 } }), null, T29, T29, nu);
  assert.strictEqual(b.aantal_passend, 1); assert.strictEqual(b.niveau, 'onvoldoende');
  assert.deepStrictEqual(ads.map(a => a.afkeur), [null, 'ander merk, type of uitvoering', 'ander merk, type of uitvoering', 'werkend exemplaar (kavel is defect)', 'veilingkavel']);
});
t('T01 iPhone 13: bestaand advies blijft werken', () => {
  const pg = { gevonden: true, merk: 'Apple', model: 'iPhone 13', variant: '128GB', titel: 'Apple iPhone 13 128GB', staat: 'gebruikt', zoekterm: 'apple iphone 13 128gb' };
  const prijzen = [200, 160, 190, 225, 230, 239, 250, 250, 250, 300];
  const ads = prijzen.map((p, i) => ad('Apple iPhone 13 128GB variant ' + i, p));
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 220 } }), pg, 'Apple iPhone 13 128GB', '', nu);
  assert.strictEqual(b.aantal_passend, 10); assert.strictEqual(b.niveau, 'middel'); assert.strictEqual(b.weigerreden, null);
  const vier = K.berekenBetrouwbaarheid(pr(ads.slice(0, 4), { marktplaats: { gemiddeld: 190 } }), pg, 'Apple iPhone 13 128GB', '', nu);
  assert.ok(['laag', 'middel'].includes(vier.niveau), vier.niveau);
});
t('weigeren ondanks drie advertenties: prijzen lopen te ver uiteen', () => {
  const pg = { gevonden: true, merk: 'Apple', model: 'iPhone 13', variant: '128GB' };
  const ads = [ad('Apple iPhone 13 128GB a', 100), ad('Apple iPhone 13 128GB b', 250), ad('Apple iPhone 13 128GB c', 450)];
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 250 } }), pg, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 3); assert.strictEqual(b.niveau, 'onvoldoende'); assert.ok(/lopen te ver uiteen/.test(b.weigerreden)); assert.ok(b.score <= 24);
});
t('weigeren ondanks drie advertenties: de verwachte prijs wordt niet door de advertenties gedragen', () => {
  const pg = { gevonden: true, merk: 'Apple', model: 'iPhone 13', variant: '128GB' };
  const ads = [ad('Apple iPhone 13 128GB a', 200), ad('Apple iPhone 13 128GB b', 210), ad('Apple iPhone 13 128GB c', 220)];
  assert.strictEqual(K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 400 } }), pg, 'x', '', nu).niveau, 'onvoldoende');
  assert.strictEqual(K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 90 } }), pg, 'x', '', nu).niveau, 'onvoldoende');
  assert.notStrictEqual(K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 190 } }), pg, 'x', '', nu).niveau, 'onvoldoende');
});
t('verkochte prijs zonder bevestigde link telt niet als verkocht en niet voor "hoog"', () => {
  const pg = { gevonden: true, merk: 'DeWalt', model: 'DCD791', variant: '' };
  const ads = [1, 2, 3, 4, 5].map(i => ad('DeWalt DCD791 ' + i, 200 + i, 'verkocht', { platform: 'eBay', bevestigd: false }));
  const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 205 } }), pg, 'x', '', nu);
  assert.strictEqual(b.aantal_verkocht, 0); assert.notStrictEqual(b.niveau, 'hoog');
  assert.ok(b.factoren.some(f => /zonder bevestigde link/.test(f.tekst)));
  const goed = ads.map(a => Object.assign({}, a, { bevestigd: true }));
  const b2 = K.berekenBetrouwbaarheid(pr(goed, { marktplaats: { gemiddeld: 205 } }), pg, 'x', '', nu);
  assert.strictEqual(b2.aantal_verkocht, 5); assert.strictEqual(b2.niveau, 'hoog');
});
t('"hoog" blijft minstens één bevestigd verkocht item én vijf passende advertenties vragen', () => {
  const pg = { gevonden: true, merk: 'DeWalt', model: 'DCD791', variant: '' };
  const vraag = [1, 2, 3, 4, 5, 6].map(i => ad('DeWalt DCD791 ' + i, 200 + i));
  assert.notStrictEqual(K.berekenBetrouwbaarheid(pr(vraag, { marktplaats: { gemiddeld: 203 } }), pg, 'x', '', nu).niveau, 'hoog');
  const vier = [1, 2, 3, 4].map(i => ad('DeWalt DCD791 ' + i, 200 + i, 'verkocht', { platform: 'eBay' }));
  assert.notStrictEqual(K.berekenBetrouwbaarheid(pr(vier, { marktplaats: { gemiddeld: 203 } }), pg, 'x', '', nu).niveau, 'hoog');
});
t('onvoldoende bij minder dan 3: willekeurige invoer geeft nooit advies (eigenschap)', () => {
  const pg = { gevonden: true, merk: 'DeWalt', model: 'DCD791', variant: '' };
  for (let i = 0; i < 300; i++) {
    const n = Math.floor(Math.random() * 7);
    const ads = Array.from({ length: n }, (_, j) => ad(Math.random() < 0.4 ? 'DeWalt DCD796 x' + j : 'DeWalt DCD791 x' + j, 50 + Math.floor(Math.random() * 400), Math.random() < 0.3 ? 'verkocht' : 'vraagprijs', { bevestigd: Math.random() < 0.7 }));
    const b = K.berekenBetrouwbaarheid(pr(ads, { marktplaats: { gemiddeld: 50 + Math.floor(Math.random() * 400) } }), pg, 'x', '', nu);
    if (b.aantal_passend < 3) { assert.strictEqual(b.niveau, 'onvoldoende'); assert.ok(b.score <= 24); }
    if (b.niveau !== 'onvoldoende') assert.ok(b.aantal_passend >= 3 && b.weigerreden === null);
  }
});

// ── Fase 2b: typenummer gaat voor op maat-/vermogensgegevens, en afmetingen alleen maken een product niet toetsbaar ──────────
t('typecode: wat is een typenummer en wat een maat- of vermogensgegeven', () => {
  ['dcd791', 'qe55q60b', 'dhp484', '75192', '70114', 'gsr18v55'].forEach(x => assert.ok(K.isTypecode(x), x));
  ['13', '128gb', '18v', '5ah', '180x90', 'm3', 'ps5', 'a2918', '2023', '4k'].forEach(x => assert.ok(!K.isTypecode(x), x));
  ['18v', '5ah', '65cm', '100x58x201', '180x90', '180x90cm', '2000w', '50hz'].forEach(x => assert.ok(K.isSpecMaat(x), x));
  ['128gb', '13', '256gb', 'dcd791', '1tb'].forEach(x => assert.ok(!K.isSpecMaat(x), x));
});
const dewalt = () => K.matchEisen({ merk: 'DeWalt', model: 'DCD791 accuboormachine 18V', variant: '' }, null, '');
t('typecode: DeWalt DCD791 zonder "18V" of met "XR Brushless" in de titel past nu wel', () => {
  const e = dewalt();
  ['DeWalt DCD791 met accu 5Ah', 'Dewalt Accuboormachine DCD791 - zo goed als nieuw', 'DeWalt DCD791 Accuboormachine 18V XR Brushless', 'DeWalt DCD791 body'].forEach(z => assert.strictEqual(K.toetsEisen(z, e).past, true, z));
});
t('typecode: een ander typenummer of een titel zonder typenummer blijft afgekeurd', () => {
  const e = dewalt();
  assert.strictEqual(K.toetsEisen('DeWalt DCD796 accuboormachine 18V', e).past, false);
  assert.strictEqual(K.toetsEisen('DeWalt accuboormachine 18V 5Ah', e).past, false);
  assert.strictEqual(K.toetsEisen('DeWalt boormachine 18V XR', e).past, false);
});
t('typecode: zonder typenummer blijft elk getal een eis (iPhone, Playmobil, IKEA)', () => {
  const ip = K.matchEisen({ merk: 'Apple', model: 'iPhone 13', variant: '128GB' }, null, '');
  assert.strictEqual(K.toetsEisen('Apple iPhone 13 zwart', ip).past, false); // opslag blijft een eis
  assert.strictEqual(K.toetsEisen('Apple iPhone 13 128GB zwart', ip).past, true);
  const pm = K.matchEisen({ merk: 'Playmobil', model: '70114 Piratenschip' }, null, '');
  assert.strictEqual(K.toetsEisen('Playmobil Piratenschip compleet', pm).past, false); // zonder typenummer in de titel kunnen we het niet controleren
  assert.strictEqual(K.toetsEisen('Playmobil 70114 Piratenschip', pm).past, true);
  const pax = K.matchEisen({ merk: 'IKEA', model: 'PAX kledingkast 100x58x201 cm' }, null, '');
  assert.strictEqual(K.toetsEisen('IKEA PAX kledingkast', pax).past, false);
});
t('typecode: xr bij een iPhone (geen typecode) blijft een andere uitvoering', () => {
  const e = K.matchEisen({ merk: 'Apple', model: 'iPhone 11', variant: '' }, null, '');
  assert.strictEqual(K.toetsEisen('Apple iPhone 11 XR 64GB', e).past, false);
});
t('merkloos product met alleen afmetingen is niet toetsbaar en heeft minstens 5 passende advertenties nodig (T23)', () => {
  const T23 = 'Eikenhouten eettafel 180x90 cm, merk onbekend, gebruikt';
  const vier = [ad('Massief eiken eettafel 180x90 cm', 120), ad('Zo goed als nieuw eettafel 180x90 cm in goede staat', 50), ad('Houten eettafel 180x90 cm (licht eiken)', 50), ad('Eikenhouten tafel 180x90 cm, mooi in de lak', 75)];
  const b4 = K.berekenBetrouwbaarheid(pr(vier, { marktplaats: { gemiddeld: 60 } }), null, T23, T23, nu);
  assert.strictEqual(b4.niveau, 'onvoldoende'); assert.ok(/geen typenummer of uitvoering vaststellen/.test(b4.weigerreden), b4.reden);
  const vijf = vier.concat([ad('Eiken eettafel 180x90 cm', 90)]);
  assert.notStrictEqual(K.berekenBetrouwbaarheid(pr(vijf, { marktplaats: { gemiddeld: 75 } }), null, T23, T23, nu).niveau, 'onvoldoende');
});
t('een voltage- of vermogenproduct zonder typenummer is niet toetsbaar', () => {
  const e = K.matchEisen({ merk: '', model: 'accuboormachine 18V' }, null, '');
  assert.deepStrictEqual(K.berekenBetrouwbaarheid(pr([ad('accuboormachine 18V a', 50), ad('accuboormachine 18V b', 60), ad('accuboormachine 18V c', 70)], { marktplaats: { gemiddeld: 60 } }), null, 'accuboormachine 18V', 'accuboormachine 18V', nu).niveau, 'onvoldoende');
  assert.strictEqual(K.toetsEisen('boormachine', e).past, null); // niet te toetsen: de advertentie wordt niet afgekeurd, maar er zijn dan 5 passende nodig
});
t('fase 3: minder dan 3 advertenties met bevestigde link geeft geen advies, ook met 6 passende', () => {
  const ads = [1, 2, 3, 4, 5, 6].map(i => ad('DeWalt DCD791 ' + i, 200 + i * 5, 'vraagprijs', { bevestigd: i <= 2 }));
  const b = K.berekenBetrouwbaarheid(pr(ads), pagina, 'x', '', nu);
  assert.strictEqual(b.niveau, 'onvoldoende'); assert.ok(/controleerbare bronnen/.test(b.weigerreden), b.reden);
});
t('fase 3: precies 3 bevestigde links van 6 passende volstaat', () => {
  const ads = [1, 2, 3, 4, 5, 6].map(i => ad('DeWalt DCD791 ' + i, 200 + i * 5, 'vraagprijs', { bevestigd: i <= 3 }));
  assert.notStrictEqual(K.berekenBetrouwbaarheid(pr(ads), pagina, 'x', '', nu).niveau, 'onvoldoende');
});
t('fase 3: merkloos product met 5 bevestigde advertenties maar prijzen 3x uiteen: geen advies (T23)', () => {
  const T23 = 'Eikenhouten eettafel 180x90 cm, merk onbekend, gebruikt';
  const vijf = [75, 150, 50, 50, 120].map((p, i) => ad('Eiken eettafel 180x90 cm ' + i, p));
  const b = K.berekenBetrouwbaarheid(pr(vijf, { marktplaats: { gemiddeld: 80 } }), null, T23, T23, nu);
  assert.strictEqual(b.niveau, 'onvoldoende'); assert.ok(/geen typenummer of uitvoering vaststellen/.test(b.weigerreden), b.reden);
});
t('fase 3: merkloos product met 5 advertenties maar slechts 4 bevestigd: geen advies', () => {
  const T23 = 'Eikenhouten eettafel 180x90 cm, merk onbekend, gebruikt';
  const vijf = [80, 90, 100, 85, 95].map((p, i) => ad('Eiken eettafel 180x90 cm ' + i, p, 'vraagprijs', { bevestigd: i < 4 }));
  assert.strictEqual(K.berekenBetrouwbaarheid(pr(vijf, { marktplaats: { gemiddeld: 90 } }), null, T23, T23, nu).niveau, 'onvoldoende');
});
t('fase 3: link zonder URL wordt alleen hersteld bij een eenduidige titel uit de zoekresultaten', () => {
  const bronnen = [{ url: 'https://www.marktplaats.nl/a/1', titel: 'Dewalt DCD791 met accu 5ah' }, { url: 'https://www.marktplaats.nl/a/2', titel: 'Twee keer dezelfde titel' }, { url: 'https://www.marktplaats.nl/a/3', titel: 'Twee keer dezelfde titel' }];
  const lijst = [{ titel: 'Dewalt DCD791 met accu 5ah (Den Haag)', prijs: 135, url: null, bevestigd: false }, { titel: 'Twee keer dezelfde titel', prijs: 100, url: null, bevestigd: false }, { titel: 'Heel andere advertentie die niet bestaat', prijs: 90, url: null, bevestigd: false }];
  K.herstelLinks(lijst, bronnen);
  assert.strictEqual(lijst[0].url, 'https://www.marktplaats.nl/a/1'); assert.strictEqual(lijst[0].bevestigd, true); assert.strictEqual(lijst[0].url_hersteld, true);
  assert.strictEqual(lijst[1].url, null); assert.strictEqual(lijst[2].url, null); assert.strictEqual(lijst[2].bevestigd, false);
});
t('fase 3: webwinkels voor nieuwe producten tellen niet als tweedehands vergelijking', () => {
  const ads = [ad('DeWalt DCD791 a', 150, 'vraagprijs', { url: 'https://www.coolblue.nl/product/1' , platform: 'Coolblue' }), ad('DeWalt DCD791 b', 140), ad('DeWalt DCD791 c', 145), ad('DeWalt DCD791 d', 150)];
  const b = K.berekenBetrouwbaarheid(pr(ads), pagina, 'x', '', nu);
  assert.strictEqual(b.aantal_passend, 3); assert.strictEqual(ads[0].afkeur, 'nieuwe webwinkel');
});
t('fase 3: nieuw en gebruikt worden niet vermengd, in beide richtingen', () => {
  const gebruiktPag = Object.assign({}, pagina, { staat: 'gebruikt' });
  const ads = [ad('DeWalt DCD791 gloednieuw in doos', 200, 'vraagprijs', { staat: 'nieuw' }), ad('DeWalt DCD791 a', 140, 'vraagprijs', { staat: 'gebruikt' }), ad('DeWalt DCD791 b', 130, 'vraagprijs', { staat: 'zo goed als nieuw' }), ad('DeWalt DCD791 met nieuwe accu', 150, 'vraagprijs', { staat: '' })];
  K.berekenBetrouwbaarheid(pr(ads), gebruiktPag, 'x', '', nu);
  assert.strictEqual(ads[0].afkeur, 'nieuw aangeboden (kavel is gebruikt)');
  assert.strictEqual(ads[1].afkeur, null); assert.strictEqual(ads[2].afkeur, null); assert.strictEqual(ads[3].afkeur, null); // "zo goed als nieuw" en "nieuwe accu" blijven tweedehands
  const nieuwPag = Object.assign({}, pagina, { staat: 'nieuw in doos' });
  const ads2 = [ad('DeWalt DCD791 nieuw in doos', 200, 'vraagprijs', { staat: 'nieuw' }), ad('DeWalt DCD791 gebruikt', 120, 'vraagprijs', { staat: 'gebruikt' })];
  K.berekenBetrouwbaarheid(pr(ads2), nieuwPag, 'x', '', nu);
  assert.strictEqual(ads2[0].afkeur, null); assert.strictEqual(ads2[1].afkeur, 'gebruikt aangeboden (kavel is nieuw)');
});
t('fase 3: nieuwprijs van een tweedehandssite wordt genegeerd; winkels met bevestigde link worden bewaard', () => {
  const r = { bevestigd: u => /coolblue|bol\.com/.test(u), bronnen: [], zoekvragen: [] };
  const p1 = K.normPrijzen({ nieuwprijs: 99, nieuwprijs_url: 'https://www.marktplaats.nl/v/x', marktplaats: { gemiddeld: 50 }, tweedehands: [] }, r, true);
  assert.strictEqual(p1.nieuwprijs, null); assert.ok(p1.controles.some(c => /genegeerd/.test(c)));
  const p2 = K.normPrijzen({ nieuwprijs: 200, nieuwprijs_url: 'https://www.coolblue.nl/p/1', nieuw_winkels: [{ winkel: 'Coolblue', prijs: 200, url: 'https://www.coolblue.nl/p/1' }, { winkel: 'bol', prijs: 210, url: 'https://www.bol.com/p/2' }, { winkel: 'Verzonnen', prijs: 150, url: 'https://www.ebay.nl/itm/1' }], marktplaats: { gemiddeld: 100 }, tweedehands: [] }, r, true);
  assert.strictEqual(p2.nieuw_winkels.length, 2); assert.ok(p2.nieuw_winkels.every(w => w.bevestigd)); assert.ok(!p2.controles.some(c => /minder dan twee winkels/.test(c)));
  const p3 = K.normPrijzen({ nieuwprijs: 200, nieuwprijs_url: 'https://www.coolblue.nl/p/1', marktplaats: { gemiddeld: 100 }, tweedehands: [] }, r, true);
  assert.ok(p3.controles.some(c => /minder dan twee winkels/.test(c)));
});
t('Btw-regeling: margevoertuig met twee citaten achter elkaar (echt kavel HNVI)', () => {
  const pagina = 'Margeproduct opgeld + 0% BTW VOLKSWAGEN Kever type 113. Het betreft een margevoertuig. U betaalt geen BTW over uw bod, enkel over de veilingkosten.';
  const bron = 'Kavelpagina: "Het betreft een margevoertuig. U betaalt geen BTW over uw bod, enkel over de veilingkosten." Voorwaarden HNVI: "Biedingen vinden plaats exclusief 19% opgeld en exclusief BTW ( in de meeste gevallen 21% )."';
  for (const r of ['opgeld', 'onbekend', 'volledig']) assert.strictEqual(K.kostenVanPagina({ opgeld_pct: 19, btw_pct: 21, btw_regeling: r, bron }, pagina).btw_regeling, 'opgeld', r);
  // Staat de zin niet op de pagina, of staat er juist dat het geen margeproduct is, dan verandert er niets
  assert.strictEqual(K.kostenVanPagina({ opgeld_pct: 19, btw_regeling: 'opgeld', bron }, 'Opgeld 19% excl. btw').btw_regeling, null);
  assert.strictEqual(K.kostenVanPagina({ opgeld_pct: 19, btw_regeling: 'volledig', bron: 'Dit is geen margeproduct.' }, 'Dit is geen margeproduct. Opgeld 19%.').btw_regeling, 'volledig');
});
t('Btw-regeling van de pagina: margeregeling alleen met letterlijke bron in de paginatekst', () => {
  const pagina = 'Kavel 5. Dit kavel wordt verkocht onder de margeregeling. Opgeld 19%.';
  const ok = K.kostenVanPagina({ opgeld_pct: 19, btw_regeling: 'opgeld', bron: 'verkocht onder de margeregeling' }, pagina);
  assert.strictEqual(ok.btw_regeling, 'opgeld'); assert.strictEqual(ok.regeling_onbewezen, false);
  const geenCitaat = K.kostenVanPagina({ opgeld_pct: 19, btw_regeling: 'opgeld', bron: '' }, pagina);
  assert.strictEqual(geenCitaat.btw_regeling, null); assert.strictEqual(geenCitaat.regeling_onbewezen, true);
  const nietOpPagina = K.kostenVanPagina({ opgeld_pct: 19, btw_regeling: 'opgeld', bron: 'margeregeling van toepassing' }, 'Opgeld 19% excl. btw');
  assert.strictEqual(nietOpPagina.btw_regeling, null);
  const zonderPagina = K.kostenVanPagina({ opgeld_pct: 19, btw_regeling: 'opgeld', bron: 'margeregeling' }, null);
  assert.strictEqual(zonderPagina.btw_regeling, null);
  const geen = K.kostenVanPagina({ opgeld_pct: 22.99, vaste_kosten: 5, btw_regeling: 'geen', bron: 'geen btw' }, 'tekst zonder regeling');
  assert.strictEqual(geen.btw_regeling, null); assert.strictEqual(geen.opgeld_pct, null); assert.strictEqual(geen.vaste_kosten, null);
  const vol = K.kostenVanPagina({ opgeld_pct: 19, btw_regeling: 'volledig', bron: '' }, pagina);
  assert.strictEqual(vol.btw_regeling, 'volledig');
});
t('Linksoort: losse advertentie of zoekpagina', () => {
  assert.strictEqual(K.linkSoort('https://www.marktplaats.nl/l/telecommunicatie/q/iphone+13+128gb/'), 'zoekpagina');
  assert.strictEqual(K.linkSoort('https://www.marktplaats.nl/v/audio/koptelefoons/m2414'), 'advertentie');
  assert.strictEqual(K.linkSoort('https://www.ebay.nl/itm/12345'), 'advertentie');
  assert.strictEqual(K.linkSoort('https://www.ebay.nl/sch/i.html?_nkw=x'), 'zoekpagina');
});
t('Oude advertenties tellen minder zwaar mee (gewogen mediaan)', () => {
  const nu = Date.parse('2026-12-19');
  assert.strictEqual(K.leeftijdGewicht('2026-12-01', nu), 1);
  assert.strictEqual(K.leeftijdGewicht('2026-10-01', nu), 0.5);
  assert.strictEqual(K.leeftijdGewicht('2026-07-13', nu), 0.25);
  assert.strictEqual(K.leeftijdGewicht(null, nu), 1);
  assert.strictEqual(K.gewogenMediaan([{ prijs: 100, w: 1 }, { prijs: 200, w: 1 }]), 150);
  // Een dure, oude advertentie trekt de mediaan minder omhoog
  assert.strictEqual(K.gewogenMediaan([{ prijs: 100, w: 1 }, { prijs: 120, w: 1 }, { prijs: 300, w: 1 }]), 120);
  assert.ok(K.gewogenMediaan([{ prijs: 100, w: 1 }, { prijs: 120, w: 1 }, { prijs: 300, w: 0.25 }, { prijs: 310, w: 0.25 }]) <= 120);
  // Resultaat van de betrouwbaarheidsberekening noemt het aantal oude advertenties
  const ads = [['iPhone 13 128GB blauw', 200, '2026-12-10'], ['iPhone 13 128GB zwart', 210, '2026-12-11'], ['iPhone 13 128GB rood', 220, '2026-12-12'], ['iPhone 13 128GB wit', 400, '2026-08-01']].map(a => ({ titel: a[0], prijs: a[1], datum: a[2], soort: 'vraagprijs', platform: 'Marktplaats', url: 'https://www.marktplaats.nl/v/x/m' + a[1], bevestigd: true }));
  const r = K.berekenBetrouwbaarheid({ tweedehands: ads, marktplaats: { gemiddeld: 215, vertrouwen: 'middel' }, live: true, opgehaald_op: nu }, {}, 'Apple iPhone 13 128GB', '', nu);
  assert.strictEqual(r.oude_advertenties, 1);
  assert.ok(r.mediaan_gewogen > 0 && r.mediaan_gewogen <= 220, r.mediaan_gewogen);
});
t('Andere valuta: telt nooit mee, wordt niet omgerekend en niet als euro getoond', () => {
  assert.strictEqual(K.valutaVan({ prijs: 200, url: 'https://www.marktplaats.nl/v/x' }), 'EUR');
  assert.strictEqual(K.valutaVan({ prijs: 200, valuta: 'EUR', url: 'https://www.ebay.nl/itm/1' }), 'EUR');
  assert.strictEqual(K.valutaVan({ prijs: 200, valuta: 'EUR', url: 'https://www.ebay.de/itm/1' }), 'EUR');
  assert.strictEqual(K.valutaVan({ prijs: 1777, valuta: 'USD' }), 'USD');
  assert.strictEqual(K.valutaVan({ prijs: 'US$1777' }), 'USD');
  assert.strictEqual(K.valutaVan({ prijs: '£50' }), 'GBP');
  assert.strictEqual(K.valutaVan({ prijs: 1777, valuta: 'EUR', titel: 'Lift (prijs in USD, VS)' }), '?');
  assert.strictEqual(K.valutaVan({ prijs: 1777, url: 'https://www.ebay.com/itm/1' }), '?');
  const r = { bevestigd: () => true, bronnen: [], zoekvragen: [] };
  const a = (titel, prijs, valuta, site) => ({ platform: site === 'marktplaats.nl/v' ? 'Marktplaats' : 'eBay', titel, prijs, valuta, soort: 'vraagprijs', url: 'https://www.' + site + '/' + encodeURIComponent(titel) });
  const nl = [180, 200, 220].map((p, i) => a('DeWalt DCD791 nr ' + i, p, 'EUR', 'marktplaats.nl/v'));
  const us = [900, 1000, 1100].map((p, i) => a('DeWalt DCD791 us ' + i, p, 'USD', 'ebay.com/itm'));
  const p = K.normPrijzen({ marktplaats: { laag: 180, gemiddeld: 200, hoog: 220 }, ebay: { gemiddeld: 1000 }, tweedehands: nl.concat(us) }, r, true);
  assert.strictEqual(p.mediaan_advertenties, 200); assert.strictEqual(p.ebay, null); assert.strictEqual(p.tweedehands.length, 6);
  const b = K.berekenBetrouwbaarheid(p, pagina, 'DeWalt DCD791', '', nu);
  assert.strictEqual(b.aantal_passend, 3);
  assert.ok(p.tweedehands.slice(3).every(x => x.past === false && x.afkeur === 'andere valuta' && x.valuta === 'USD'));
  // Alleen dollars: geen afgeleide verkoopprijs, en nooit genoeg bewijs
  assert.throws(() => K.normPrijzen({ tweedehands: us }, r, true));
  const alleenUs = K.normPrijzen({ marktplaats: { gemiddeld: 900 }, tweedehands: us }, r, true);
  assert.strictEqual(K.berekenBetrouwbaarheid(alleenUs, pagina, 'DeWalt DCD791', '', nu).niveau, 'onvoldoende');
  // Een nieuwprijs in dollars vervalt
  assert.strictEqual(K.normPrijzen({ nieuwprijs: 99, nieuwprijs_bron: 'Amazon, 99 USD', marktplaats: { gemiddeld: 50 }, tweedehands: [] }, r, true).nieuwprijs, null);
});
const kever = { gevonden: true, voertuig: true, merk: 'Volkswagen', model: 'Kever 1300', variant: '1973', titel: 'Volkswagen Kever 1300 1973', bouwjaar: 1973 };
const auto = (titels, pag, prod) => { const a = titels.map((x, i) => ad(x, 9000 + i * 300)); const p = pr(a, { marktplaats: { gemiddeld: 8800, vertrouwen: 'middel' } }); const b = K.berekenBetrouwbaarheid(p, pag, prod || pag.titel, '', nu); return { b, a }; };
t('oldtimer: bouwjaar is geen typenummer, en VW, Käfer, Beetle en 1.3 zijn dezelfde auto', () => {
  const { b, a } = auto(['Volkswagen Kever 1303 1974', 'VW Kever 1300 bj 1972', 'Volkswagen Käfer 1300', 'VW Beetle 1300 oldtimer', 'Volkswagen Kever 1.3', 'Kever 1300 1973'], kever);
  a.forEach(x => assert.strictEqual(x.past, true, x.titel + ': ' + x.afkeur_detail));
  assert.notStrictEqual(b.niveau, 'onvoldoende', b.reden); assert.strictEqual(a[0].andere_motor, true); assert.strictEqual(a[4].andere_motor, false);
});
t('oldtimer: cabrio, project, schaalmodel, ander model en veel ander bouwjaar vallen af', () => {
  const { a } = auto(['VW Kever 1300 cabrio 1973', 'VW Kever 1300 restauratieproject', 'Schaalmodel VW Kever 1:18', 'VW Transporter T2 1973', 'VW Kever 1956', 'VW New Beetle 2001', 'Onderdelen VW Kever 1300'], kever);
  a.forEach(x => assert.strictEqual(x.past, false, x.titel));
  const cab = auto(['VW Kever 1300 1973', 'VW Kever cabriolet 1973'], Object.assign({}, kever, { variant: 'Cabriolet' })).a;
  assert.deepStrictEqual(cab.map(x => x.past), [false, true]);
});
t('oldtimer via kenteken (RDW) zonder merk en model van de pagina', () => {
  const { a } = auto(['VW Kever 1300 1971', 'Volkswagen Käfer'], { gevonden: true, voertuig: true, bouwjaar: 1973, rdw: { merk: 'VOLKSWAGEN', model: '1300', bouwjaar: 1973 } }, 'VOLKSWAGEN 1300 Benzine 1973 (VW Kever)');
  a.forEach(x => assert.strictEqual(x.past, true, x.titel + ': ' + x.afkeur_detail));
});
t('oldtimer: een project telt niet mee en "type" is geen modelnaam (echt kavel: Kever type 113 uit 1959)', () => {
  const pag = { gevonden: true, voertuig: true, titel: 'VOLKSWAGEN Kever type 113 met kenteken', zoekterm: 'VW Kever 1200 type 113', bouwjaar: 1959, rdw: { merk: 'VOLKSWAGEN', model: '113', inrichting: 'sedan', aandrijving: 'benzine', bouwjaar: 1959 } };
  const a = [ad('Volkswagen Kever 1200 uit 1959', 11950), ad('Mooie Volkswagen Kever 1959', 13950), ad('Vw kever bouwjaar 1959, geen project', 21500), ad('VW Kever 1959 orig. lak project semafoor', 4995), ad('Vw kever 1959', 5200, null, { staat: 'winterproject' }), ad('Volkswagen Type 3 1600 1961', 9000)];
  const b = K.berekenBetrouwbaarheid(pr(a, { marktplaats: { gemiddeld: 9000 } }), pag, K.bepaalProduct('', pag, ''), '', nu);
  assert.deepStrictEqual(a.map(x => x.past), [true, true, true, false, false, false]);
  assert.notStrictEqual(b.niveau, 'onvoldoende', b.reden);
});
t('moderne auto blijft streng: typenummer verplicht, hooguit één jaar verschil, jaartal als modelnaam blijft model', () => {
  const bmw = { gevonden: true, voertuig: true, merk: 'BMW', model: '320d', variant: '', titel: 'BMW 320d 2019', bouwjaar: 2019 };
  assert.deepStrictEqual(auto(['BMW 320d 2019', 'BMW 320d 2018', 'BMW 320d 2015', 'BMW 318d 2019'], bmw).a.map(x => x.past), [true, true, false, false]);
  const peugeot = { gevonden: true, voertuig: true, merk: 'Peugeot', model: '2008', variant: '', titel: 'Peugeot 2008 uit 2021', bouwjaar: 2021 };
  assert.deepStrictEqual(auto(['Peugeot 2008 1.2 2021', 'Peugeot 3008 2021', 'Peugeot 2008 2016'], peugeot).a.map(x => x.past), [true, false, false]);
  const golf = { gevonden: true, voertuig: true, merk: 'Volkswagen', model: 'Golf', variant: '', titel: 'VW Golf 2017', bouwjaar: 2017 };
  assert.deepStrictEqual(auto(['VW Golf 1.0 TSI 2017', 'Volkswagen Polo 2017', 'Golf 1.6 TDI'], golf).a.map(x => x.past), [true, false, true]);
});
t('autosites: zoekpagina van AutoScout24 herkend en een link om zelf te kijken', () => {
  assert.strictEqual(K.linkSoort('https://www.autoscout24.nl/lst/volkswagen/kever'), 'zoekpagina');
  assert.ok(K.marktplaatsLinks('VW Kever').autoscout.includes('autoscout24.nl'));
});
// ── Computers: ontbrekende specificaties zijn geen afkeurreden, andere specificaties wel ──
{
  const lap = { merk: 'HP', model: 'ProBook 450 G10', variant: 'i5-1335U 16GB 512GB SSD 15,6 inch' };
  const past = (titel, pagina) => K.toetsEisen(titel, K.matchEisen(pagina || lap, 'x', '')).past;
  for (const t of ['HP ProBook 450 G10 - Intel Core i5-1335U - 16GB - 512GB SSD', 'Hp probook 450 g10 laptop', 'HP ProBook 450 G10 i5 16/512', 'HP ProBook 450 G10 13e gen 15.6 inch W11'])
    assert.strictEqual(past(t), true, 'passend: ' + t);
  for (const t of ['HP ProBook 450 G9 i5 16GB 512GB', 'HP ProBook 440 G10 i5 16GB', 'HP ProBook G10 i5 16GB', 'HP ProBook 450 G10 i7 16GB 512GB', 'HP ProBook 450 G10 i5-1235U', 'HP ProBook 450 G10 i5 8GB 512GB', 'HP ProBook 450 G10 i5 16GB 256GB', 'HP ProBook 450 G10 8/256'])
    assert.strictEqual(past(t), false, 'afgekeurd: ' + t);
  const ultra = { merk: 'HP', model: 'ProBook 460 G11', variant: 'Intel Core Ultra 5 125U, 16GB, 512GB' };
  assert.strictEqual(past('HP ProBook 460 G11 16 inch', ultra), true);
  assert.strictEqual(past('HP ProBook 460 G11 Core Ultra 5 125U', ultra), true);
  assert.strictEqual(past('HP ProBook 460 G11 Core Ultra 7 155H', ultra), false);
  const game = { merk: 'Terra', model: 'Mobile 1777T', variant: 'i7-11800H 16GB 1TB RTX 3050 4GB 17.3 inch' };
  assert.strictEqual(past('Terra Mobile 1777T i7 RTX 3050 1TB', game), true);
  assert.strictEqual(past('Terra Mobile 1777T i7 RTX 3060', game), false);
  // Niet-computers blijven streng: opslag van een telefoon moet in de titel staan
  assert.strictEqual(K.toetsEisen('Apple iPhone 13', K.matchEisen({ merk: 'Apple', model: 'iPhone 13', variant: '128GB' }, 'x', '')).past, false);
}

// ── Kernzoekterm, vergelijkbare uitvoeringen, winkels en Duitse advertenties ──
{
  assert.strictEqual(K.kernZoekterm('x', { merk: 'HP', model: 'ProBook 450 G10', variant: 'i5-1335U 16GB 512GB' }, ''), 'HP ProBook 450 G10');
  assert.strictEqual(K.kernZoekterm('x', { merk: 'Terra', model: 'Mobile 1777T', variant: 'i7-11800H' }, ''), 'Terra Mobile 1777T');
  assert.strictEqual(K.kernZoekterm('x', { merk: 'Apple', model: 'iPhone 13', variant: '128GB blauw' }, ''), 'Apple iPhone 13 128GB');
  assert.strictEqual(K.kernZoekterm('x', { voertuig: true, merk: 'Volkswagen', model: 'Kever', bouwjaar: 1973 }, ''), 'Volkswagen Kever 1973');

  const lap = { gevonden: true, merk: 'HP', model: 'ProBook 450 G10', variant: 'i5-1335U 16GB 512GB' };
  const adv = (titel, prijs, extra) => Object.assign({ titel, prijs, platform: 'Marktplaats', url: 'https://www.marktplaats.nl/v/x/m' + prijs, soort: 'vraagprijs', bevestigd: true }, extra);
  const ronde = (ads, gemiddeld) => ({ live: true, tweedehands: ads, marktplaats: { laag: 300, gemiddeld, hoog: 500 }, usd: 0.08 });
  const naam = 'HP ProBook 450 G10';
  // Exact te weinig, met 8GB/256GB erbij genoeg: vergelijkbare uitvoeringen, hooguit laag, nooit hoger dan de mediaan
  let c = K.combineerRondes(ronde([adv('HP ProBook 450 G10 i5 16GB 512GB', 420)], 480), ronde([adv('HP ProBook 450 G10 i5 8GB 256GB', 340), adv('HP ProBook 450 G10 i5 8GB 512GB', 380), adv('HP ProBook 450 G10 i7 16GB', 600)], 480), lap, naam, '');
  let b = K.berekenBetrouwbaarheid(c, lap, naam, '');
  assert.strictEqual(c.ruim, true); assert.strictEqual(b.aantal_passend, 3); assert.strictEqual(b.niveau, 'laag'); assert.strictEqual(c.marktplaats.gemiddeld, 380); assert.strictEqual(c.usd, 0.16);
  // Samen wel genoeg exacte: gewone uitkomst
  c = K.combineerRondes(ronde([adv('HP ProBook 450 G10 i5 16GB 512GB', 420), adv('HP ProBook 450 G10 laptop', 400)], 410), ronde([adv('HP ProBook 450 G10 i5-1335U', 430), adv('HP ProBook 450 G10 laptop', 400)], 410), lap, naam, '');
  assert.strictEqual(c.ruim, false); assert.strictEqual(c.tweedehands.length, 3);
  // "16GB in plaats van 8GB" in de titel telt niet als treffer op 8GB
  const acht = { gevonden: true, merk: 'HP', model: 'ProBook 440 G10', variant: 'i5-1335U 8GB 256GB' };
  assert.strictEqual(K.toetsEisen('HP ProBook 440 G10 (i5, 16GB RAM, 256GB SSD; afwijkend: 16GB in plaats van 8GB)', K.matchEisen(acht, 'HP ProBook 440 G10', '')).past, false);
  // 8GB-kavel met alleen 16GB-advertenties: richtprijs met € 25 aftrek, hooguit laag
  const zestien = [adv('HP ProBook 440 G10 i5 16GB 256GB', 340), adv('HP ProBook 440 G10 i5 16GB 512GB', 399), adv('HP ProBook 440 G10 16/512', 420)];
  const r8 = K.combineerRondes(ronde([], 450), ronde(zestien, 450), acht, 'HP ProBook 440 G10', '');
  const b8 = K.berekenBetrouwbaarheid(r8, acht, 'HP ProBook 440 G10', '');
  assert.strictEqual(r8.ruim, true); assert.strictEqual(b8.niveau, 'laag'); assert.strictEqual(r8.marktplaats.gemiddeld, 374);
  assert.deepStrictEqual(r8.ram_correctie, { aftrek: 25, advertenties: 3, totaal: 3, ref_gb: 16, kavel_gb: 8 });
  // Twee advertenties blijft te weinig
  assert.strictEqual(K.berekenBetrouwbaarheid(K.combineerRondes(ronde([], 450), ronde(zestien.slice(0, 2), 450), acht, 'HP ProBook 440 G10', ''), acht, 'HP ProBook 440 G10', '').niveau, 'onvoldoende');
  // Handelaarsadvertenties op Marktplaats: wel refurbished, btw-factuur en winkelgarantie; niet de fabrieksgarantie
  const staten = (titel, staat) => { const x = { live: true, marktplaats: { gemiddeld: 400 }, tweedehands: [adv(titel, 400, { staat })] }; K.berekenBetrouwbaarheid(x, lap, naam, ''); return x.tweedehands[0].afkeur || null; };
  const weg = 'refurbished of winkelgarantie';
  [['HP ProBook 450 G10', 'Refurbished met garantie, dealer'], ['HP ProBook 450 G10 - Incl. Garantie', 'Gebruikt'], ['HP ProBook 450 G10', 'Zo goed als nieuw, met garantie'],
    ['HP ProBook 450 G10 12 maanden garantie', ''], ['HP ProBook 450 G10 btw-factuur', '']].forEach(([t, s]) => assert.strictEqual(staten(t, s), weg, t + ' | ' + s));
  [["HP ProBook 450 G10 15.6'' Garantie", 'Gebruikt, HP-garantie tot 6 februari 2027'], ['HP ProBook 450 G10', 'Nog 1 jaar garantie'], ['HP ProBook 450 G10', 'Particulier, geen garantie'],
    ['HP ProBook 450 G10', 'Niet refurbished, met fabrieksgarantie']].forEach(([t, s]) => assert.notStrictEqual(staten(t, s), weg, t + ' | ' + s));
  // Refurbished winkel en Mobile.de tellen niet mee
  const p = { live: true, marktplaats: { gemiddeld: 400 }, tweedehands: [adv('HP ProBook 450 G10', 739, { platform: 'IT-Resale', url: 'https://www.it-resale.nl/x' }), adv('HP ProBook 450 G10', 700, { url: 'https://suchen.mobile.de/x', platform: 'Mobile.de' })] };
  K.berekenBetrouwbaarheid(p, lap, naam, '');
  assert.deepStrictEqual(p.tweedehands.map(a => a.afkeur), ['refurbished winkel', 'Duitse advertentie']);
}

console.log(n + ' tests ok');



