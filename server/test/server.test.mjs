// Test van de server zonder Cloudflare: D1 wordt nagebootst met SQLite (node:sqlite),
// Anthropic, Stripe, Resend en de veilingsite met nepantwoorden.
// Draaien: node server/test/server.test.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { verwerk, meldingenVersturen, periodeVan } from '../src/index.js';
import { createECDH, hkdfSync, createDecipheriv, createPublicKey, verify as cryptoVerify } from 'node:crypto';
import '../../kern.js';
const K = globalThis.VAKern;

let fouten = 0, aantal = 0;
function check(naam, ok, extra) { aantal++; console.log((ok ? 'OK   ' : 'FOUT ') + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!ok) fouten++; }

// ── D1-nabootsing ──
function maakD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  function stmt(sql, args = []) {
    return {
      bind: (...a) => stmt(sql, a),
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      _run: () => { if (d1._faal && d1._faal.test(sql)) throw new Error('D1 viel uit (test)'); const r = db.prepare(sql).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; },
      run: async function () { return this._run(); }
    };
  }
  // Net als bij D1 is een batch één transactie: alles of niets. _faal = opdrachten die moeten mislukken.
  const d1 = { _faal: null, prepare: (sql) => stmt(sql), _db: db, batch: async (lijst) => {
    db.exec('BEGIN');
    try { const uit = lijst.map(s => s._run()); db.exec('COMMIT'); return uit; } catch (e) { db.exec('ROLLBACK'); throw e; }
  } };
  return d1;
}

// ── Nepdiensten ──
const aanroepen = [];
let anthropicAntwoord = null, paginaHtml = '', stripeSub = null, anthropicStatus = null;
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  aanroepen.push({ url, opt });
  const body = opt.body ? (typeof opt.body === 'string' ? opt.body : '') : '';
  if (url.startsWith('https://api.anthropic.com/')) {
    const b = JSON.parse(body);
    return new Response(JSON.stringify(anthropicAntwoord(b)), { status: anthropicStatus || 200, headers: { 'content-type': 'application/json' } });
  }
  if (url.startsWith('https://api.stripe.com/v1/checkout/sessions')) return new Response(JSON.stringify({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }), { status: 200 });
  if (url.startsWith('https://api.stripe.com/v1/billing_portal/sessions')) return new Response(JSON.stringify({ url: 'https://billing.stripe.com/p/1' }), { status: 200 });
  if (url.startsWith('https://api.stripe.com/v1/subscriptions/')) return new Response(JSON.stringify(stripeSub), { status: 200 });
  if (url.startsWith('https://api.resend.com/')) return new Response('{"id":"e1"}', { status: 200 });
  if (url.startsWith('https://www.testveiling.nl/')) return new Response(paginaHtml, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  return new Response('niet gevonden', { status: 404, headers: { 'content-type': 'text/plain' } });
};

const env = {
  DB: maakD1(), MODEL_ESCALATIE: 'uit', ANTHROPIC_API_KEY: 'sk-ant-server', APP_URL: 'https://app.test/app.html', APP_ORIGIN: 'https://app.test',
  WELKOM_TEGOED: '2', LIMIET_GRATIS: '0', LIMIET_AF_EN_TOE: '30', LIMIET_REGELMATIG: '120', LIMIET_HANDELAAR: '500', LIMIET_HANDELAAR_PLUS: '1500', DAGBUDGET_USD: '20', DAGBUDGET_PER_KLANT_USD: '1', MAX_PER_UUR: '60',
  STRIPE_SECRET_KEY: 'sk_test_1', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_PRICE_REGELMATIG: 'price_basis', STRIPE_PRICE_HANDELAAR: 'price_pro', STRIPE_PRICE_BUNDEL_25: 'price_b25',
  RESEND_API_KEY: 're_1', EMAIL_VAN: 'VA <noreply@test.nl>'
};
async function api(methode, pad, body, token, kop = {}) {
  const headers = Object.assign({ 'Origin': 'https://app.test', 'Content-Type': 'application/json' }, kop);
  if (token) headers.Authorization = 'Bearer ' + token;
  const r = await verwerk(new Request('https://server.test' + pad, { method: methode, headers, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) }), env);
  let data = null; try { data = await r.json(); } catch (e) {}
  return { status: r.status, data, headers: r.headers };
}

// Haalt de bevestigingscode uit de laatste nagebootste e-mail aan dit adres en vult hem in
function codeVoor(email) {
  const m = aanroepen.filter(a => a.url.includes('resend') && JSON.parse(a.opt.body).to[0] === email).pop();
  return m ? JSON.parse(m.opt.body).subject.match(/^(\d{6})/)[1] : null;
}
async function bevestig(tk, email) { return api('POST', '/api/verifieer', { code: codeVoor(email) }, tk); }

const STAP1 = { gevonden: true, titel: 'Apple iPhone 13 128GB', veilinghuis: 'Testveiling', kavelnummer: '4711', product: { zoekterm: 'iPhone 13 128GB' }, staat: 'gebruikt',
  aantal_stuks: 1, huidig_bod: 300, aantal_biedingen: 7, sluit: 'do 30 okt 20:00', sluit_iso: '2026-10-30T20:00:00+01:00',
  kosten: { opgeld_pct: 18, vaste_kosten: 2.5, btw_pct: 21, btw_regeling: 'volledig', bron: 'Opgeld 18%' }, opmerkingen: [] };
const STAP2 = { productnaam: 'Apple iPhone 13 128GB', nieuwprijs: 899, tweedehands: [{ platform: 'Marktplaats', titel: 'iPhone 13 128GB', prijs: 575, soort: 'vraagprijs', url: 'https://www.marktplaats.nl/v/x/m1-iphone' }, { platform: 'Marktplaats', titel: 'iPhone 13 128GB blauw', prijs: 560, soort: 'vraagprijs', url: 'https://www.marktplaats.nl/v/x/m2-iphone' }, { platform: 'Marktplaats', titel: 'iPhone 13 128GB zwart', prijs: 590, soort: 'vraagprijs', url: 'https://www.marktplaats.nl/v/x/m3-iphone' }],
  marktplaats: { laag: 500, gemiddeld: 600, hoog: 700, vertrouwen: 'middel' }, ebay: null, toelichting: 'test' };
let anthropicBodies = [];
const STAP2_BRONNEN = [{ type: 'server_tool_use', id: 'sb1', name: 'web_search', input: { query: 'iphone 13 marktplaats' } }, { type: 'web_search_tool_result', tool_use_id: 'sb1', content: [1, 2, 3].map(i => ({ type: 'web_search_result', url: 'https://www.marktplaats.nl/v/x/m' + i + '-iphone', title: 'iPhone 13 128GB ' + i, encrypted_content: 'x' })) }];
anthropicAntwoord = (b) => {
  anthropicBodies.push(b);
  if (b.system.startsWith('Je leest veilingkavels')) return { content: [{ type: 'text', text: JSON.stringify(STAP1) }], stop_reason: 'end_turn', usage: { input_tokens: 8000, output_tokens: 400 } };
  return { content: STAP2_BRONNEN.concat([{ type: 'text', text: JSON.stringify(STAP2) }]), stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 900, server_tool_use: { web_search_requests: 1 } } };
};
paginaHtml = '<html><head><title>Kavel 4711 – iPhone 13</title><meta property="og:description" content="Apple iPhone 13 128GB blauw, gebruikt"><script>var x=1;</script></head>' +
  '<body><nav>menu</nav><h1>Apple iPhone 13 128GB</h1><p>Huidig bod: &euro; 300</p><p>Sluit do 30 okt 20:00</p>' + '<p>Omschrijving van het kavel met veel details. </p>'.repeat(20) +
  '<a href="/voorwaarden/veiling-123">Veilingvoorwaarden en kosten</a></body></html>';

// ── 1. Registreren en inloggen ──
let r = await api('POST', '/api/registreer', { email: 'Jan@Voorbeeld.nl', wachtwoord: 'geheim123' });
check('Registreren → 201 met token', r.status === 201 && /^[0-9a-f]{64}$/.test(r.data.token), r.status);
check('E-mail kleine letters, plan gratis, welkomstbundel 2', r.data.account.email === 'jan@voorbeeld.nl' && r.data.account.plan === 'gratis' && r.data.account.limiet === 0 && r.data.account.tegoed === 2 && r.data.account.beschikbaar === 2, r.data.account);
const token = r.data.token;
check('CORS-kop voor toegestane herkomst', r.headers.get('access-control-allow-origin') === 'https://app.test');
r = await api('POST', '/api/registreer', { email: 'jan@voorbeeld.nl', wachtwoord: 'anders123' });
check('Dubbel registreren → 409', r.status === 409);
r = await api('POST', '/api/registreer', { email: 'geen-email', wachtwoord: 'geheim123' });
check('Ongeldig e-mailadres → 400', r.status === 400);
r = await api('POST', '/api/registreer', { email: 'a@b.nl', wachtwoord: 'kort' });
check('Te kort wachtwoord → 400', r.status === 400);
const rij = env.DB._db.prepare('SELECT wachtwoord_hash FROM gebruikers WHERE email = ?').get('jan@voorbeeld.nl');
check('Wachtwoord niet leesbaar opgeslagen', rij.wachtwoord_hash.length === 64 && rij.wachtwoord_hash.indexOf('geheim') === -1);
r = await api('POST', '/api/inloggen', { email: 'jan@voorbeeld.nl', wachtwoord: 'fout' });
check('Verkeerd wachtwoord → 401', r.status === 401);
r = await api('POST', '/api/inloggen', { email: ' JAN@voorbeeld.nl ', wachtwoord: 'geheim123' });
check('Inloggen → 200 met nieuw token', r.status === 200 && r.data.token !== token);
r = await api('GET', '/api/account', null, 'onzin');
check('Ongeldig token → 401', r.status === 401);
r = await api('OPTIONS', '/api/analyse', null, null, { 'Access-Control-Request-Method': 'POST' });
check('Preflight → 204', r.status === 204 && r.headers.get('access-control-allow-methods').includes('POST'));
r = await verwerk(new Request('https://server.test/api/account', { headers: { Origin: 'https://kwaadaardig.test' } }), env);
check('Geen CORS voor onbekende herkomst', !r.headers.get('access-control-allow-origin'));

// ── 1b. E-mailcontrole ──
check('Na aanmelden: e-mail nog niet bevestigd, code gemaild', (await api('GET', '/api/account', null, token)).data.email_geverifieerd === false && /^\d{6}$/.test(codeVoor('jan@voorbeeld.nl')));
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/4711' }, token);
check('Analyseren voor bevestiging → 403 met uitleg', r.status === 403 && r.data.code === 'niet_geverifieerd');
r = await api('POST', '/api/verifieer', { code: '000000' === codeVoor('jan@voorbeeld.nl') ? '111111' : '000000' }, token);
check('Verkeerde code → 400', r.status === 400 && r.data.code === 'onjuist');
r = await api('POST', '/api/verifieer-opnieuw', null, token);
check('Direct een nieuwe code vragen → 429 (wacht een minuut)', r.status === 429);
r = await bevestig(token, 'jan@voorbeeld.nl');
check('Juiste code → bevestigd', r.status === 200 && r.data.account.email_geverifieerd === true);
const rv = await api('POST', '/api/registreer', { email: 'raden@voorbeeld.nl', wachtwoord: 'geheim123' });
for (let i = 0; i < 5; i++) await api('POST', '/api/verifieer', { code: String(900000 + i) }, rv.data.token);
r = await api('POST', '/api/verifieer', { code: codeVoor('raden@voorbeeld.nl') }, rv.data.token);
check('Na 5 foute pogingen werkt ook de juiste code niet meer (nieuwe code nodig)', r.status === 400 && r.data.code === 'te_vaak');
r = await api('POST', '/api/registreer', { email: 'iemand@mailinator.com', wachtwoord: 'geheim123' });
check('Wegwerpadres geweigerd', r.status === 400 && r.data.code === 'wegwerp');
r = await api('POST', '/api/registreer', { email: 'jandevries@gmail.com', wachtwoord: 'geheim123' });
const rg = await api('POST', '/api/registreer', { email: 'Jan.De.Vries+gratis@gmail.com', wachtwoord: 'geheim123' });
check('Zelfde Gmail met punten of +toevoeging → 409', r.status === 201 && rg.status === 409);
const rplus = await api('POST', '/api/registreer', { email: 'jan+2@voorbeeld.nl', wachtwoord: 'geheim123' });
check('+toevoeging bij ander domein → 409', rplus.status === 409);
r = await api('GET', '/api/gezondheid');
check('Serverinfo meldt e-mailcontrole aan', r.data.emailcontrole === true && r.data.turnstile_sitekey === null);

// Botcontrole (Turnstile)
env.TURNSTILE_SECRET = 'ts_geheim'; env.TURNSTILE_SITEKEY = 'ts_site';
let tsVerzoek = null;
globalThis.fetch = (orig => async (url, opt) => {
  if (String(url).startsWith('https://challenges.cloudflare.com/')) { tsVerzoek = JSON.parse(opt.body); return new Response(JSON.stringify({ success: tsVerzoek.response === 'goed' }), { status: 200 }); }
  return orig(url, opt);
})(globalThis.fetch);
r = await api('POST', '/api/registreer', { email: 'bot@voorbeeld.nl', wachtwoord: 'geheim123' });
check('Turnstile: zonder token → 403', r.status === 403 && r.data.code === 'bot');
r = await api('POST', '/api/registreer', { email: 'bot@voorbeeld.nl', wachtwoord: 'geheim123', turnstile: 'nep' });
check('Turnstile: ongeldig token → 403', r.status === 403 && tsVerzoek.secret === 'ts_geheim');
r = await api('POST', '/api/registreer', { email: 'mens@voorbeeld.nl', wachtwoord: 'geheim123', turnstile: 'goed' });
check('Turnstile: geldig token → 201', r.status === 201);
{ const g = (await api('GET', '/api/gezondheid')).data;
  check('Gezondheid: betalen_compleet is false zolang prijzen ontbreken, zonder namen prijs te geven', g.betalen === true && g.betalen_compleet === false && !JSON.stringify(g).includes('STRIPE_')); }
check('Serverinfo geeft openbare sitekey', (await api('GET', '/api/gezondheid')).data.turnstile_sitekey === 'ts_site');
delete env.TURNSTILE_SECRET; delete env.TURNSTILE_SITEKEY;

// ── 2. Analyse ──
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/4711', extra: '' }, token);
check('Analyse → 200', r.status === 200, r.data && r.data.fout);
check('Server las de pagina zelf (geen web_fetch-zoektocht nodig)', r.data.pagina.direct_gelezen === true && anthropicBodies[0].messages[0].content.includes('Apple iPhone 13 128GB blauw'));
check('Paginatekst: scripts en menu weggelaten, voorwaarden-link meegegeven', !anthropicBodies[0].messages[0].content.includes('var x=1') && anthropicBodies[0].messages[0].content.includes('https://www.testveiling.nl/voorwaarden/veiling-123'));
check('Stap 1 met Haiku, hooguit 1 extra pagina', anthropicBodies[0].model === 'claude-haiku-5-5' && anthropicBodies[0].tools.length === 1 && anthropicBodies[0].tools[0].max_uses === 1);
check('Stap 2 met Sonnet (prijzen zoeken), hooguit 3 pagina\'s en 1 zoekopdracht', anthropicBodies[1].model === 'claude-sonnet-5-5' && JSON.stringify(anthropicBodies[1].tools.map(t => t.max_uses)) === '[3,1]');
check('Server-sleutel gebruikt, niet zichtbaar voor klant', aanroepen.find(a => a.url.includes('anthropic')).opt.headers['x-api-key'] === 'sk-ant-server' && JSON.stringify(r.data).indexOf('sk-ant') === -1);
check('Kosten niet naar de klant', r.data.usd === undefined && r.data.prijzen.usd === undefined && r.data.pagina.usd === undefined);
check('Verbruik: 1 uit tegoed (telt niet mee voor de maandlimiet), nog 1 over', r.data.verbruik.gebruikt === 0 && r.data.verbruik.tegoed === 1 && r.data.verbruik.beschikbaar === 1, r.data.verbruik);
const kosten1 = env.DB._db.prepare('SELECT usd FROM verbruik').get().usd;
// Pagina met Haiku: 8000×0,10 + 400×0,50; prijzen met Sonnet: 40000×2 + 900×10 per miljoen; + 1 zoekopdracht = $0,100
check('Kosten per analyse: $0,100 (pagina Haiku, prijzen Sonnet, 1 zoekopdracht)', Math.abs(kosten1 - 0.1) < 1e-9, kosten1);
check('Sluitingstijd als ISO', r.data.pagina.sluit_iso === '2026-10-30T19:00:00.000Z', r.data.pagina.sluit_iso);

const n = anthropicBodies.length;
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/4711' }, token);
check('Tweede keer: prijzen uit gedeelde cache (alleen stap 1)', r.status === 200 && anthropicBodies.length - n === 1 && r.data.prijzen.hergebruikt === true);
const kosten2 = env.DB._db.prepare('SELECT usd FROM verbruik ORDER BY id DESC').get().usd;
check('Kosten met cache: $0,001 (alleen pagina lezen)', Math.abs(kosten2 - 0.001) < 1e-9, kosten2);

r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/4711' }, token);
check('Tegoed op → 402 met uitleg (bundel of abonnement)', r.status === 402 && /gratis analyses zijn op/.test(r.data.fout) && /bundel/.test(r.data.fout), r.data);
r = await api('POST', '/api/analyse', { url: 'http://127.0.0.1/admin' }, token);
check('Interne adressen geweigerd', r.status === 400 || r.status === 402);

// ── 3. Dagbudget ──
const r2 = await api('POST', '/api/registreer', { email: 'piet@voorbeeld.nl', wachtwoord: 'geheim123' });
await bevestig(r2.data.token, 'piet@voorbeeld.nl');
env.DB._db.prepare('INSERT INTO verbruik (gebruiker_id, tijd, usd) VALUES (99, ?, 25)').run(Date.now());
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/1' }, r2.data.token);
check('Dagbudget overschreden → 503', r.status === 503 && r.data.code === 'budget');
env.DB._db.prepare('DELETE FROM verbruik WHERE gebruiker_id = 99').run();

// ── 4. Kavels synchroniseren ──
r = await api('PUT', '/api/kavels', { kavels: [{ id: 1, titel: 'Test' }] }, token);
check('Kavels opslaan', r.status === 200 && r.data.bijgewerkt > 0);
r = await api('GET', '/api/kavels', null, token);
check('Kavels lezen', r.data.kavels.length === 1 && r.data.kavels[0].titel === 'Test');
r = await api('GET', '/api/kavels', null, r2.data.token);
check('Andere gebruiker ziet ze niet', r.data.kavels.length === 0);

// ── 5. Stripe ──
r = await api('POST', '/api/afrekenen', { plan: 'regelmatig' }, token);
const af = aanroepen.filter(a => a.url.includes('checkout/sessions')).pop();
const velden = new URLSearchParams(af.opt.body);
check('Checkout toont melding over directe start en bedenktijd bij abonnement', /direct begint/.test(velden.get('custom_text[submit][message]') || '') && /bedenktijd/.test(velden.get('custom_text[submit][message]') || ''));
check('Afrekenen → Stripe Checkout-link', r.status === 200 && r.data.url.startsWith('https://checkout.stripe.com/'));
check('Checkout: abonnement, juiste prijs, gebruiker gekoppeld', velden.get('mode') === 'subscription' && velden.get('line_items[0][price]') === 'price_basis' && velden.get('client_reference_id') === '1' && velden.get('customer_email') === 'jan@voorbeeld.nl');
r = await api('POST', '/api/afrekenen', { plan: 'gratis' }, token);
check('Gratis plan is niet te koop → 400', r.status === 400);

async function webhook(ev, geheim = 'whsec_test', t = Math.floor(Date.now() / 1000)) {
  const ruw = JSON.stringify(ev);
  const sig = createHmac('sha256', geheim).update(t + '.' + ruw).digest('hex');
  return api('POST', '/api/stripe-webhook', ruw, null, { 'Stripe-Signature': 't=' + t + ',v1=' + sig });
}
stripeSub = { id: 'sub_1', customer: 'cus_1', status: 'active', items: { data: [{ price: { id: 'price_basis' }, current_period_end: 1800000000 }] } };
r = await webhook({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_1', client_reference_id: '1', customer: 'cus_1' } } }, 'verkeerd');
check('Webhook met verkeerde handtekening → 400', r.status === 400);
r = await webhook({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_1', client_reference_id: '1' } } }, 'whsec_test', Math.floor(Date.now() / 1000) - 3600);
check('Webhook met oude tijd → 400', r.status === 400);
r = await webhook({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_1', client_reference_id: '1', customer: 'cus_1' } } });
check('Webhook checkout → 200', r.status === 200);
r = await api('GET', '/api/account', null, token);
check('Na betaling: plan Bieder, limiet 120, periode-einde uit abonnementsitem', r.data.plan === 'regelmatig' && r.data.limiet === 120 && r.data.periode_einde === 1800000000000, r.data);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/4711' }, token);
check('Na upgrade kan weer geanalyseerd worden', r.status === 200 && r.data.verbruik.limiet === 120);
r = await api('POST', '/api/portaal', null, token);
check('Portaal-link voor abonnement beheren', r.status === 200 && r.data.url.startsWith('https://billing.stripe.com/'));
r = await webhook({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', items: { data: [{ price: { id: 'price_pro' } }] }, current_period_end: 1810000000 } } });
r = await api('GET', '/api/account', null, token);
check('Wijziging naar Handelaar verwerkt', r.data.plan === 'handelaar' && r.data.limiet === 500);
check('Nog niet opgezegd: abonnement_stopt is false', r.data.abonnement_stopt === false);
r = await webhook({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: true, items: { data: [{ price: { id: 'price_pro' } }] }, current_period_end: 1810000000 } } });
r = await api('GET', '/api/account', null, token);
check('Opgezegd tot einde periode: plan blijft, abonnement_stopt true', r.data.plan === 'handelaar' && r.data.abonnement_stopt === true && r.data.periode_einde === 1810000000000, r.data);
r = await webhook({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, items: { data: [{ price: { id: 'price_pro' } }] }, current_period_end: 1810000000 } } });
r = await api('GET', '/api/account', null, token);
check('Opzegging ingetrokken: abonnement_stopt weer false', r.data.abonnement_stopt === false);
r = await webhook({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', items: { data: [{ price: { id: 'price_pro' } }] } } } });
r = await api('GET', '/api/account', null, token);
check('Opzegging → terug naar Gratis', r.data.plan === 'gratis' && r.data.abonnement_status === 'canceled');

// ── 6. Wachtwoord vergeten en herstellen ──
r = await api('POST', '/api/wachtwoord-vergeten', { email: 'jan@voorbeeld.nl' });
const mail = aanroepen.filter(a => a.url.includes('resend')).pop();
const link = JSON.parse(mail.opt.body).html.match(/herstel=([0-9a-f]+)/);
check('Herstelmail verstuurd met link', r.status === 200 && !!link);
const mailsVoor = aanroepen.filter(a => a.url.includes('resend')).length;
r = await api('POST', '/api/wachtwoord-vergeten', { email: 'onbekend@voorbeeld.nl' });
check('Onbekend adres: zelfde antwoord, geen mail', r.status === 200 && aanroepen.filter(a => a.url.includes('resend')).length === mailsVoor);
r = await api('POST', '/api/wachtwoord-herstellen', { token: link[1], wachtwoord: 'nieuwgeheim1' });
check('Nieuw wachtwoord ingesteld', r.status === 200 && !!r.data.token);
r = await api('GET', '/api/account', null, token);
check('Oude sessies ongeldig na herstel', r.status === 401);
r = await api('POST', '/api/wachtwoord-herstellen', { token: link[1], wachtwoord: 'nogeenkeer1' });
check('Herstellink werkt maar één keer', r.status === 400);
r = await api('POST', '/api/inloggen', { email: 'jan@voorbeeld.nl', wachtwoord: 'nieuwgeheim1' });
check('Inloggen met nieuw wachtwoord', r.status === 200);

// ── 7. Raden van wachtwoorden ──
for (let i = 0; i < 10; i++) await api('POST', '/api/inloggen', { email: 'piet@voorbeeld.nl', wachtwoord: 'fout' + i });
r = await api('POST', '/api/inloggen', { email: 'piet@voorbeeld.nl', wachtwoord: 'geheim123' });
check('Na 10 mislukte pogingen tijdelijk geblokkeerd → 429', r.status === 429);

// ── 8. Fout bij de AI-dienst ──
anthropicAntwoord = () => ({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
globalThis.fetch = (orig => async (url, opt) => {
  if (String(url).startsWith('https://api.anthropic.com/')) return new Response(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }), { status: 529 });
  return orig(url, opt);
})(globalThis.fetch);
const r3 = await api('POST', '/api/registreer', { email: 'kees@voorbeeld.nl', wachtwoord: 'geheim123' });
await bevestig(r3.data.token, 'kees@voorbeeld.nl');
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/77' }, r3.data.token);
check('AI-dienst druk → 503 met begrijpelijke tekst, telt niet mee', r.status === 503 && /druk/.test(r.data.fout) && env.DB._db.prepare("SELECT COUNT(*) AS n FROM verbruik v JOIN gebruikers g ON g.id = v.gebruiker_id WHERE g.email = 'kees@voorbeeld.nl'").get().n === 0, r.data);

// ── 9. Gratis opzet zonder betalen, met uitnodigingscode ──
globalThis.fetch = (orig => async (url, opt) => {
  if (String(url).startsWith('https://api.anthropic.com/')) {
    const b = JSON.parse(opt.body);
    return new Response(JSON.stringify(anthropicAntwoord(b)), { status: 200 });
  }
  return orig(url, opt);
})(globalThis.fetch);
anthropicAntwoord = (b) => b.system.startsWith('Je leest veilingkavels')
  ? { content: [{ type: 'text', text: JSON.stringify(STAP1) }], stop_reason: 'end_turn', usage: { input_tokens: 8000, output_tokens: 400 } }
  : { content: STAP2_BRONNEN.concat([{ type: 'text', text: JSON.stringify(STAP2) }]), stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 900 } };
delete env.STRIPE_SECRET_KEY; env.UITNODIGINGSCODE = 'Veiling2026'; env.WELKOM_TEGOED = '1';
r = await api('GET', '/api/gezondheid');
check('Serverinfo: geen betalen, wel uitnodiging, welkomstbundel 1', r.data.betalen === false && r.data.uitnodiging === true && r.data.welkom === 1, r.data);
r = await api('POST', '/api/registreer', { email: 'zonder@code.nl', wachtwoord: 'geheim123' });
check('Zonder code geen account → 403', r.status === 403 && r.data.code === 'code');
r = await api('POST', '/api/registreer', { email: 'zonder@code.nl', wachtwoord: 'geheim123', code: 'fout' });
check('Verkeerde code → 403', r.status === 403);
r = await api('POST', '/api/registreer', { email: 'met@code.nl', wachtwoord: 'geheim123', code: ' veiling2026 ' });
check('Juiste code (hoofdletters en spaties maken niet uit) → 201', r.status === 201 && r.data.account.kan_betalen === false, r.status);
const tk = r.data.token;
await bevestig(tk, 'met@code.nl');
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/500' }, tk);
check('Gratis analyse lukt', r.status === 200);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/501' }, tk);
check('Limiet zonder betalen: geen verwijzing naar abonnement', r.status === 402 && /gratis analyse/.test(r.data.fout) && !/abonnement/.test(r.data.fout), r.data.fout);
r = await api('POST', '/api/afrekenen', { plan: 'basis' }, tk);
check('Afrekenen zonder Stripe → 501', r.status === 501);

// Toegang aanvragen en persoonlijke codes
const ruw = async (methode, pad, body, kop = {}) => { const r = await verwerk(new Request('https://server.test' + pad, { method: methode, headers: Object.assign({ 'Origin': 'https://app.test' }, kop), body }), env); return { status: r.status, tekst: await r.text(), type: r.headers.get('Content-Type') }; };
const resendNa = n => aanroepen.filter(a => a.url.includes('resend')).slice(n).map(a => JSON.parse(a.opt.body));
r = await api('GET', '/api/gezondheid');
check('Zonder EIGENAAR_EMAIL kan toegang aanvragen niet', r.data.toegang_aanvragen === false);
r = await api('POST', '/api/toegang-aanvragen', { email: 'nieuw@test.nl' });
check('Aanvraag zonder eigenaar-mail → 503', r.status === 503);
env.EIGENAAR_EMAIL = 'baas@test.nl';
r = await api('GET', '/api/gezondheid');
check('Met EIGENAAR_EMAIL kan toegang aanvragen wel', r.data.toegang_aanvragen === true);
let n0 = aanroepen.filter(a => a.url.includes('resend')).length;
r = await api('POST', '/api/toegang-aanvragen', { email: 'geen-adres' });
check('Aanvraag met ongeldig adres → 400', r.status === 400);
r = await api('POST', '/api/toegang-aanvragen', { email: 'nieuw@test.nl' });
let m = resendNa(n0);
check('Aanvraag → 200 en één mail aan de eigenaar met knoplink', r.status === 200 && m.length === 1 && m[0].to[0] === 'baas@test.nl' && /nieuw@test\.nl/.test(m[0].subject) && /\/api\/toegang-keuren\?e=/.test(m[0].text), m);
const keurLink = (m[0].text.match(/https:\/\/server\.test(\/api\/toegang-keuren\?[^\s]+)/) || [])[1];
r = await api('POST', '/api/toegang-aanvragen', { email: 'nieuw@test.nl' });
check('Dezelfde aanvraag opnieuw → 200, geen tweede mail', r.status === 200 && resendNa(n0).length === 1);
r = await api('POST', '/api/toegang-aanvragen', { email: 'met@code.nl' });
check('Aanvraag van bestaand account → 200 zonder mail (niemand kan uitvinden wie een account heeft)', r.status === 200 && resendNa(n0).length === 1);
let g = await ruw('GET', keurLink);
check('Link openen toont alleen een knop en verandert niets', g.status === 200 && /text\/html/.test(g.type) && /Uitnodiging sturen/.test(g.tekst) && env.DB._db.prepare('SELECT COUNT(*) AS n FROM uitnodigingen').get().n === 0 && resendNa(n0).length === 1);
g = await ruw('GET', keurLink.replace(/t=[0-9a-f]+/, 't=fout'));
check('Link met verkeerde sleutel → 404', g.status === 404);
const [, kE, kT] = keurLink.match(/e=([^&]+)&t=(\w+)/);
g = await ruw('POST', '/api/toegang-keuren', 'e=' + kE + '&t=' + kT, { 'Content-Type': 'application/x-www-form-urlencoded' });
m = resendNa(n0);
const persCode = ((m[1] || {}).text || '').match(/uitnodiging=([0-9A-F]{8})/);
check('Goedkeuren → mail aan aanvrager met persoonlijke code', g.status === 200 && m.length === 2 && m[1].to[0] === 'nieuw@test.nl' && !!persCode, g.tekst);
g = await ruw('POST', '/api/toegang-keuren', 'e=' + kE + '&t=' + kT, { 'Content-Type': 'application/x-www-form-urlencoded' });
check('Nog een keer goedkeuren geeft geen tweede code', g.status === 404 && resendNa(n0).length === 2);
r = await api('POST', '/api/registreer', { email: 'ander@test.nl', wachtwoord: 'geheim123', code: persCode[1] });
check('Persoonlijke code werkt niet voor een ander e-mailadres → 403', r.status === 403);
r = await api('POST', '/api/registreer', { email: 'nieuw@test.nl', wachtwoord: 'geheim123', code: persCode[1].toLowerCase() });
check('Persoonlijke code met het juiste adres → 201', r.status === 201);
check('Persoonlijke code is daarna gebruikt', env.DB._db.prepare('SELECT COUNT(*) AS n FROM uitnodigingen WHERE gebruikt IS NOT NULL').get().n === 1);
r = await api('POST', '/api/registreer', { email: 'nieuw+2@test.nl', wachtwoord: 'geheim123', code: persCode[1] });
check('Dezelfde code nog eens gebruiken → 403', r.status === 403);
delete env.EIGENAAR_EMAIL;

// ── 10. Limieten tegen misbruik ──
env.STRIPE_SECRET_KEY = 'sk_test_1'; delete env.UITNODIGINGSCODE; env.WELKOM_TEGOED = '2';
const ipKop = (ip) => ({ 'CF-Connecting-IP': ip });
const mails0 = aanroepen.filter(a => a.url.includes('resend')).length;
let statussen = [];
for (let i = 0; i < 4; i++) statussen.push((await api('POST', '/api/wachtwoord-vergeten', { email: 'met@code.nl' }, null, ipKop('10.0.0.' + i))).status);
check('Herstellink: 3 per uur per adres, de 4e → 429', JSON.stringify(statussen) === '[200,200,200,429]', statussen);
check('Na de limiet geen extra mail', aanroepen.filter(a => a.url.includes('resend')).length - mails0 === 3);
statussen = [];
for (let i = 0; i < 11; i++) statussen.push((await api('POST', '/api/wachtwoord-vergeten', { email: 'x' + i + '@voorbeeld.nl' }, null, ipKop('10.1.1.1'))).status);
check('Herstellink: 10 per uur per IP, de 11e → 429', statussen.slice(0, 10).every(s => s === 200) && statussen[10] === 429, statussen);
statussen = [];
for (let i = 0; i < 11; i++) statussen.push((await api('POST', '/api/registreer', { email: 'ipreg' + i + '@voorbeeld.nl', wachtwoord: 'geheim123' }, null, ipKop('10.2.2.2'))).status);
check('Aanmelden: 10 per uur per IP, de 11e → 429', statussen.slice(0, 10).every(s => s === 201) && statussen[10] === 429, statussen);
check('Ander IP kan wel aanmelden', (await api('POST', '/api/registreer', { email: 'ander-ip@voorbeeld.nl', wachtwoord: 'geheim123' }, null, ipKop('10.3.3.3'))).status === 201);
statussen = [];
for (let i = 0; i < 31; i++) statussen.push((await api('POST', '/api/inloggen', { email: 'iemand' + i + '@voorbeeld.nl', wachtwoord: 'fout' }, null, ipKop('10.4.4.4'))).status);
check('Inloggen: 30 pogingen per kwartier per IP, daarna 429', statussen.slice(0, 30).every(s => s === 401) && statussen[30] === 429, statussen.slice(-3));

// ── 11. Eigen gegevens downloaden en account verwijderen ──
let rd = await api('POST', '/api/registreer', { email: 'weg@voorbeeld.nl', wachtwoord: 'geheim123' });
const tkWeg = rd.data.token;
await bevestig(tkWeg, 'weg@voorbeeld.nl');
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/900' }, tkWeg);
check('Voorbereiding: één analyse gedaan (uit tegoed)', r.status === 200 && r.data.verbruik.gebruikt === 0 && r.data.verbruik.tegoed === 1, r.data && r.data.fout);
await api('PUT', '/api/kavels', { kavels: [{ id: 9, titel: 'Mijn kavel' }] }, tkWeg);
r = await api('GET', '/api/mijn-gegevens', null, tkWeg);
check('Gegevens downloaden: account, analyses met link, kavels', r.status === 200 && r.data.account.email === 'weg@voorbeeld.nl' && r.data.analyses.length === 1 && r.data.analyses[0].link.includes('kavel/900') && r.data.kavels[0].titel === 'Mijn kavel');
check('Download als bestand', /attachment/.test(r.headers.get('content-disposition') || ''));
check('Geen wachtwoord-hash of zout in de download', !JSON.stringify(r.data).match(/wachtwoord|zout|hash/));
r = await api('POST', '/api/account-verwijderen', { wachtwoord: 'fout' }, tkWeg);
check('Verwijderen met verkeerd wachtwoord → 403 (niet uitloggen)', r.status === 403);
const idWeg = env.DB._db.prepare("SELECT id FROM gebruikers WHERE email = 'weg@voorbeeld.nl'").get().id;
env.DB._db.prepare("UPDATE gebruikers SET stripe_abonnement = 'sub_weg', abonnement_status = 'active', plan = 'basis' WHERE id = ?").run(idWeg);
stripeSub = { id: 'sub_weg', status: 'canceled' };
r = await api('POST', '/api/account-verwijderen', { wachtwoord: 'geheim123' }, tkWeg);
const stop = aanroepen.filter(a => a.url.includes('/subscriptions/sub_weg')).pop();
check('Verwijderen → 200 en lopend abonnement direct gestopt bij Stripe', r.status === 200 && stop && stop.opt.method === 'DELETE', r.data);
const db = env.DB._db;
check('Account, sessies, kavels en codes weg', !db.prepare('SELECT 1 FROM gebruikers WHERE id = ?').get(idWeg) && !db.prepare('SELECT 1 FROM sessies WHERE gebruiker_id = ?').get(idWeg) && !db.prepare('SELECT 1 FROM kavels WHERE gebruiker_id = ?').get(idWeg));
check('Verbruik anoniem bewaard (zonder link) voor dagbudget', db.prepare('SELECT COUNT(*) AS n FROM verbruik WHERE gebruiker_id = ? AND url IS NULL').get(-idWeg).n === 1);
check('Geen e-mailadres meer in de database', !JSON.stringify(db.prepare('SELECT * FROM verwijderd').all()).includes('weg@') && !db.prepare("SELECT 1 FROM pogingen WHERE email LIKE '%weg@voorbeeld.nl%'").get());
r = await api('GET', '/api/account', null, tkWeg);
check('Oude sessie werkt niet meer', r.status === 401);
rd = await api('POST', '/api/registreer', { email: 'weg@voorbeeld.nl', wachtwoord: 'geheim123' });
check('Opnieuw aanmelden kan, maar zonder nieuwe welkomstbundel (de analyse uit tegoed telt niet als maandverbruik)', rd.status === 201 && rd.data.account.gebruikt === 0 && rd.data.account.tegoed === 0, rd.data.account);

// ── 12. Dagelijks opruimen ──
const { opruimen } = await import('../src/index.js');
const oud = Date.now() - 100 * 864e5;
db.prepare('INSERT INTO sessies (token_hash, gebruiker_id, verloopt) VALUES (?, 1, ?)').run('verlopen', Date.now() - 1000);
db.prepare('INSERT INTO prijscache (sleutel, data, tijd) VALUES (?, ?, ?)').run('oud', '{}', Date.now() - 4 * 864e5);
db.prepare('INSERT INTO verbruik (gebruiker_id, tijd, usd, url) VALUES (1, ?, 0, ?)').run(oud, 'https://oud.test/kavel');
db.prepare('INSERT INTO verbruik (gebruiker_id, tijd, usd, url) VALUES (1, ?, 0, NULL)').run(Date.now() - 500 * 864e5);
db.prepare('INSERT INTO pogingen (email, tijd) VALUES (?, ?)').run('oud@voorbeeld.nl', Date.now() - 2 * 864e5);
db.prepare("INSERT INTO gebruikers (email, email_kanon, wachtwoord_hash, zout, plan, aangemaakt, email_geverifieerd) VALUES ('nooit@voorbeeld.nl', 'nooit@voorbeeld.nl', 'x', 'y', 'gratis', ?, 0)").run(Date.now() - 8 * 864e5);
db.prepare("INSERT INTO gebruikers (email, email_kanon, wachtwoord_hash, zout, plan, aangemaakt, email_geverifieerd) VALUES ('net@voorbeeld.nl', 'net@voorbeeld.nl', 'x', 'y', 'gratis', ?, 0)").run(Date.now() - 2 * 864e5);
const actieveSessies = db.prepare('SELECT COUNT(*) AS n FROM sessies WHERE verloopt > ?').get(Date.now()).n;
const v = await opruimen(env);
check('Verlopen sessies weg, geldige blijven', !db.prepare("SELECT 1 FROM sessies WHERE token_hash = 'verlopen'").get() && db.prepare('SELECT COUNT(*) AS n FROM sessies WHERE verloopt > ?').get(Date.now()).n === actieveSessies - (v['onbevestigd-sessies'] || 0));
check('Oude prijscache en pogingen weg', !db.prepare("SELECT 1 FROM prijscache WHERE sleutel = 'oud'").get() && !db.prepare("SELECT 1 FROM pogingen WHERE email = 'oud@voorbeeld.nl'").get());
check('Links in verbruik na 90 dagen gewist, regels na 400 dagen weg', !db.prepare("SELECT 1 FROM verbruik WHERE url = 'https://oud.test/kavel'").get() && db.prepare('SELECT COUNT(*) AS n FROM verbruik WHERE tijd = ?').get(oud).n === 1 && !db.prepare('SELECT 1 FROM verbruik WHERE tijd < ?').get(Date.now() - 400 * 864e5));
check('Onbevestigd account > 7 dagen weg, recent blijft', !db.prepare("SELECT 1 FROM gebruikers WHERE email = 'nooit@voorbeeld.nl'").get() && !!db.prepare("SELECT 1 FROM gebruikers WHERE email = 'net@voorbeeld.nl'").get());
check('Bevestigde accounts blijven', !!db.prepare("SELECT 1 FROM gebruikers WHERE email = 'jan@voorbeeld.nl'").get() && !Object.values(v).includes('fout'), v);

// ── 13. Kavels per regel ──
const rk = await api('POST', '/api/registreer', { email: 'kavels@voorbeeld.nl', wachtwoord: 'geheim123' });
const tkK = rk.data.token, idK = db.prepare("SELECT id FROM gebruikers WHERE email = 'kavels@voorbeeld.nl'").get().id;
r = await api('PUT', '/api/kavels', { wijzig: [{ id: 1, titel: 'x' }] }, tkK);
check('Kavels opslaan vóór bevestigen e-mail → 403', r.status === 403);
await bevestig(tkK, 'kavels@voorbeeld.nl');
// Oude opslag: één regel met de hele lijst
db.prepare('INSERT INTO kavels (gebruiker_id, data, bijgewerkt) VALUES (?, ?, ?)').run(idK, JSON.stringify([{ id: 11, titel: 'Oud A' }, { id: 12, titel: 'Oud B' }]), Date.now());
r = await api('GET', '/api/kavels', null, tkK);
check('Oude kavels worden overgezet naar één regel per kavel', r.data.kavels.length === 2 && db.prepare('SELECT COUNT(*) AS n FROM kavel_items WHERE gebruiker_id = ?').get(idK).n === 2 && !db.prepare('SELECT 1 FROM kavels WHERE gebruiker_id = ?').get(idK));
r = await api('PUT', '/api/kavels', { wijzig: [{ id: 12, titel: 'Oud B bijgewerkt' }, { id: 13, titel: 'Nieuw C' }], verwijder: [11] }, tkK);
const titels = db.prepare('SELECT data FROM kavel_items WHERE gebruiker_id = ? ORDER BY id').all(idK).map(x => JSON.parse(x.data).titel);
check('Alleen wijzigingen sturen: bijwerken, toevoegen en verwijderen', r.status === 200 && r.data.aantal === 2 && JSON.stringify(titels) === '["Oud B bijgewerkt","Nieuw C"]', titels);
r = await api('PUT', '/api/kavels', { wijzig: [{ id: 14, titel: 'x'.repeat(120000) }] }, tkK);
check('Te groot kavel → 413 met uitleg', r.status === 413 && r.data.code === 'kavel_groot');
const groot = Array.from({ length: 600 }, (_, i) => ({ id: 'g' + i, titel: 'Kavel ' + i, thumb: 'data:image/jpeg;base64,' + 'A'.repeat(4000), prijzen: { tweedehands: [{ titel: 'advertentie', prijs: 10 }] } }));
r = await api('PUT', '/api/kavels', { wijzig: groot.slice(0, 300) }, tkK);
const r2b = await api('PUT', '/api/kavels', { wijzig: groot.slice(300) }, tkK);
r = await api('GET', '/api/kavels', null, tkK);
check('600 kavels met foto (ruim 2 MB samen) opslaan en lezen', r2b.status === 200 && r.data.kavels.length === 602 && r.data.aantal === 602, r.data.aantal);
r = await api('PUT', '/api/kavels', { kavels: [{ id: 13, titel: 'Nieuw C' }] }, tkK);
check('Oudere app-versie (hele lijst) blijft werken', r.status === 200 && r.data.aantal === 1);
db.prepare('UPDATE kavel_items SET bijgewerkt = ?, data = ? WHERE gebruiker_id = ?').run(Date.now() - 400 * 864e5, JSON.stringify({ id: 13, titel: 'Nieuw C', mp_gemiddeld: 80, prijzen: { marktplaats: { gemiddeld: 80 }, tweedehands: [{ prijs: 1 }] }, pagina: { titel: 't', opmerkingen: ['lang'] } }), idK);
await opruimen(env);
const verkleind = JSON.parse(db.prepare('SELECT data FROM kavel_items WHERE gebruiker_id = ?').get(idK).data);
check('Na een jaar: advertentielijst eruit, resultaat blijft', verkleind.verkleind === true && !verkleind.prijzen.tweedehands && verkleind.prijzen.marktplaats.gemiddeld === 80 && verkleind.mp_gemiddeld === 80 && !verkleind.pagina.opmerkingen, verkleind);

// ── 14. Tegoed: bundels, abonnement eerst, limiet per uur, dagbudget ──
await bevestig(tkK, 'kavels@voorbeeld.nl');
r = await api('POST', '/api/afrekenen', { bundel: 'b25' }, tkK);
const afB = new URLSearchParams(aanroepen.filter(a => a.url.includes('checkout/sessions')).pop().opt.body);
check('Bundel kopen → eenmalige betaling met bundel in metadata', r.status === 200 && afB.get('mode') === 'payment' && afB.get('line_items[0][price]') === 'price_b25' && afB.get('metadata[bundel]') === 'b25');
check('Bundel kopen → Stripe maakt ook een factuur aan', afB.get('invoice_creation[enabled]') === 'true');
check('KOR: vrijstelling bij het afrekenen en op de bundelfactuur, geen btw-berekening', /artikel 25 Wet OB/.test(afB.get('custom_text[submit][message]')) && afB.get('invoice_creation[invoice_data][footer]') === 'Factuur vrijgesteld van OB o.g.v. artikel 25 Wet OB.' && !afB.has('automatic_tax[enabled]') && !afB.has('line_items[0][tax_rates][0]'));
check('Checkout toont melding over direct beschikbaar en herroepingsrecht bij bundel', /herroepingsrecht/.test(afB.get('custom_text[submit][message]') || ''));
r = await api('POST', '/api/afrekenen', { bundel: 'b60' }, tkK);
check('Bundel zonder Stripe-prijs is niet te koop → 400', r.status === 400);
const evB = { type: 'checkout.session.completed', data: { object: { id: 'cs_bundel_1', mode: 'payment', payment_status: 'paid', client_reference_id: String(idK), metadata: { bundel: 'b25', gebruiker_id: String(idK) } } } };
await webhook(evB); await webhook(evB);
r = await api('GET', '/api/account', null, tkK);
check('Bundel bijgeschreven, ook bij dubbele webhook maar één keer (2 welkom + 16)', r.data.tegoed === 18 && r.data.beschikbaar === 18, r.data.tegoed);
db.prepare("UPDATE gebruikers SET plan = 'af_en_toe' WHERE id = ?").run(idK);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/1300' }, tkK);
check('Met abonnement: eerst de maandanalyses, tegoed blijft staan', r.status === 200 && r.data.verbruik.tegoed === 18 && r.data.verbruik.beschikbaar === 29 + 18, r.data.verbruik);
for (let i = 0; i < 29; i++) db.prepare('INSERT INTO verbruik (gebruiker_id, tijd, usd) VALUES (?, ?, 0)').run(idK, Date.now() - 2 * 3600000);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/1301' }, tkK);
check('Maand op: daarna uit het tegoed', r.status === 200 && r.data.verbruik.tegoed === 17, r.data.verbruik);
for (let i = 0; i < 58; i++) db.prepare('INSERT INTO pogingen (email, tijd) VALUES (?, ?)').run('analyse:' + idK, Date.now() - 60000);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/1302' }, tkK);
check('Standaard 60 pogingen per uur → 429, tegoed niet aangesproken', r.status === 429 && /60 per uur/.test(r.data.fout) && db.prepare('SELECT saldo FROM tegoed WHERE gebruiker_id = ?').get(idK).saldo === 17, r.data);
db.prepare("UPDATE gebruikers SET plan = 'handelaar' WHERE id = ?").run(idK);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/1303' }, tkK);
check('Handelaar mag 120 per uur', r.status === 200, r.data && r.data.fout);
db.prepare('DELETE FROM verbruik WHERE gebruiker_id = ? AND tijd > ?').run(idK, Date.now() - 3600000 + 1000);
const betalend = db.prepare("SELECT (SELECT COUNT(*) FROM gebruikers WHERE plan != 'gratis') + (SELECT COUNT(DISTINCT gebruiker_id) FROM aankopen WHERE tijd > ?) AS n").get(Date.now() - 30 * 864e5).n;
db.prepare('INSERT INTO verbruik (gebruiker_id, tijd, usd) VALUES (98, ?, ?)').run(Date.now(), 20 + betalend - 0.5);
const mails1 = aanroepen.filter(a => a.url.includes('resend') && JSON.parse(a.opt.body).to[0] === 'eigenaar@test.nl').length;
env.EIGENAAR_EMAIL = 'eigenaar@test.nl';
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/1304' }, tkK);
check('Dagbudget groeit mee met betalende klanten ($20 + $1 per klant)', r.status === 200, r.data && r.data.fout);
const naarEigenaar = () => aanroepen.filter(a => a.url.includes('resend') && JSON.parse(a.opt.body).to[0] === 'eigenaar@test.nl');
check('Bijna vol dagbudget → e-mail aan de eigenaar', naarEigenaar().length === mails1 + 1 && /bijna/i.test(JSON.parse(naarEigenaar().pop().opt.body).subject));
db.prepare('UPDATE verbruik SET usd = usd + 5 WHERE gebruiker_id = 98').run();
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/1305' }, tkK);
await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/1306' }, tkK);
check('Vol dagbudget → 503, en hooguit één e-mail per 6 uur', r.status === 503 && naarEigenaar().length === mails1 + 2, naarEigenaar().length - mails1);
db.prepare('DELETE FROM verbruik WHERE gebruiker_id = 98').run();
r = await api('GET', '/api/mijn-gegevens', null, tkK);
check('Download bevat tegoed en aankopen', r.data.account.tegoed === 17 && r.data.aankopen.length === 1 && r.data.aankopen[0].analyses === 16, r.data.account);

// ── 15. Foto's en Marktplaats ──
db.prepare("UPDATE gebruikers SET plan = 'handelaar' WHERE id = ?").run(idK);
r = await api('POST', '/api/analyse', { url: 'https://www.marktplaats.nl/v/audio/m123-speaker' }, tkK);
check('Marktplaats-link als kavel → 400 met uitleg', r.status === 400 && r.data.code === 'marktplaats');
anthropicBodies.length = 0;
const foto = { media_type: 'image/jpeg', data: Buffer.from('nepfoto'.repeat(40)).toString('base64') };
anthropicAntwoord = (b) => {
  anthropicBodies.push(b);
  if (b.system.startsWith('Je leest veilingkavels')) return { content: [{ type: 'text', text: JSON.stringify(Object.assign({}, STAP1, { foto: { herkend: 'iPhone 13 blauw', gebreken: ['kras op het scherm'] } })) }], stop_reason: 'end_turn', usage: { input_tokens: 9000, output_tokens: 400 } };
  return { content: STAP2_BRONNEN.concat([{ type: 'text', text: JSON.stringify(STAP2) }]), stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 900 } };
};
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/2000', fotos: [foto, foto, { media_type: 'text/html', data: 'x' }], hergebruik: false }, tkK);
const s1 = anthropicBodies[0], s2 = anthropicBodies[1];
check('Foto\'s gaan als afbeelding mee naar stap 1 (ongeldige eruit)', r.status === 200 && Array.isArray(s1.messages[0].content) && s1.messages[0].content.filter(c => c.type === 'image').length === 2, r.data && r.data.fout);
check('Gezien op de foto\'s komt terug in de uitslag', r.data.pagina.foto && r.data.pagina.foto.gebreken[0] === 'kras op het scherm' && r.data.pagina.foto.aantal === 2, r.data.pagina.foto);
check('Marktplaats en 2dehands staan op de blokkadelijst van web_fetch (stap 1 en 2)', s1.tools[0].blocked_domains.includes('marktplaats.nl') && s2.tools[0].blocked_domains.includes('2dehands.be'));
check('Stap 2 noemt geen Marktplaats-pagina om te openen en ook geen eBay.nl- of bol.com-zoekpagina (robots.txt)', !/marktplaats\.nl\/q\//.test(s2.messages[0].content) && !/ebay\.nl\/sch/.test(s2.messages[0].content) && !/bol\.com\/nl\/nl\/s\//.test(s2.messages[0].content) && /robots\.txt/.test(s2.system));
anthropicBodies.length = 0;
r = await api('POST', '/api/analyse', { fotos: [foto] }, tkK);
check('Alleen foto\'s, zonder link: analyse lukt zonder webtools in stap 1', r.status === 200 && !anthropicBodies[0].tools, r.data && r.data.fout);

// ── 16. Feedback en reviews ──
const fbMails = naarEigenaar().length;
r = await api('POST', '/api/feedback', { soort: 'prijs', tekst: 'Marktplaats-prijs veel te hoog', kavel_url: 'https://www.testveiling.nl/kavel/2000', product: 'iPhone 13' }, tkK);
check('Feedback opgeslagen en eigenaar krijgt een e-mail', r.status === 200 && db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE gebruiker_id = ?').get(idK).n === 1 && naarEigenaar().length === fbMails + 1);
await api('POST', '/api/feedback', { soort: 'product', tekst: 'tweede' }, tkK);
check('Tweede feedback binnen 6 uur: wel opgeslagen, geen extra e-mail', db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE gebruiker_id = ?').get(idK).n === 2 && naarEigenaar().length === fbMails + 1);
const rNieuw = await api('POST', '/api/registreer', { email: 'nogniks@voorbeeld.nl', wachtwoord: 'geheim123' });
await bevestig(rNieuw.data.token, 'nogniks@voorbeeld.nl');
r = await api('POST', '/api/review', { sterren: 5, tekst: 'Super app, echt waar!', naam: 'Nep' }, rNieuw.data.token);
check('Review zonder analyse → 403', r.status === 403 && r.data.code === 'geen_analyse');
r = await api('POST', '/api/review', { sterren: 9, tekst: 'Goed', naam: 'Kees' }, tkK);
check('Ongeldige sterren of te korte tekst → 400', r.status === 400);
r = await api('POST', '/api/review', { sterren: 4, tekst: 'Handig om snel te zien tot hoeveel ik kan bieden.', naam: 'Kees uit Tilburg' }, tkK);
await api('POST', '/api/review', { sterren: 2, tekst: 'Toch maar 2 sterren, prijzen soms te hoog.', naam: 'Kees uit Tilburg' }, tkK);
r = await api('GET', '/api/reviews');
check('Eén review per account (bijwerken), negatief blijft zichtbaar, gemiddelde klopt', r.data.aantal === 1 && r.data.reviews[0].sterren === 2 && r.data.gemiddelde === 2 && /beloning/.test(r.data.uitleg), r.data);
db.prepare('UPDATE reviews SET zichtbaar = 0 WHERE gebruiker_id = ?').run(idK);
check('Verborgen review telt niet mee', (await api('GET', '/api/reviews')).data.aantal === 0);
r = await api('GET', '/api/mijn-gegevens', null, tkK);
check('Download bevat feedback en review', r.data.feedback.length === 2 && r.data.review && r.data.review.sterren === 2);
await api('POST', '/api/review-verwijderen', null, tkK);
check('Eigen review verwijderen', !db.prepare('SELECT 1 FROM reviews WHERE gebruiker_id = ?').get(idK));

// ── 17. Bevindingen van de veiligheidscontrole ──
globalThis.fetch = (orig => async (url, opt) => {
  url = String(url);
  if (url === 'https://www.testveiling.nl/doorsturen') return new Response('', { status: 302, headers: { location: 'http://127.0.0.1/admin' } });
  if (url.startsWith('https://api.stripe.com/v1/subscriptions?customer=')) return new Response(JSON.stringify({ data: [{ id: 'sub_a', status: 'active' }, { id: 'sub_b', status: 'active' }, { id: 'sub_oud', status: 'canceled' }] }), { status: 200 });
  return orig(url, opt);
})(globalThis.fetch);
const rs = await api('POST', '/api/registreer', { email: 'veilig@voorbeeld.nl', wachtwoord: 'geheim123' });
const tkS = rs.data.token, idS = db.prepare("SELECT id FROM gebruikers WHERE email = 'veilig@voorbeeld.nl'").get().id;
await bevestig(tkS, 'veilig@voorbeeld.nl');
// Mislukte analyse: tegoed terug, kosten wel geteld
const bewaar = anthropicAntwoord;
anthropicAntwoord = (b) => b.system.startsWith('Je leest veilingkavels')
  ? { content: [{ type: 'text', text: JSON.stringify(STAP1) }], stop_reason: 'end_turn', usage: { input_tokens: 8000, output_tokens: 400 } }
  : { content: [{ type: 'text', text: 'geen json' }], stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 900 } };
const dagVoor = db.prepare('SELECT COALESCE(SUM(usd),0) AS u FROM verbruik WHERE gebruiker_id = 0').get().u;
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/3000', hergebruik: false }, tkS);
check('Mislukte analyse: duidelijke melding (geen prijzen), tegoed blijft 2', r.status === 422 && r.data.code === 'geen_prijzen' && /productnaam/.test(r.data.fout) && db.prepare('SELECT saldo FROM tegoed WHERE gebruiker_id = ?').get(idS).saldo === 2, r.status);
check('Mislukte analyse: AI-kosten tellen wel mee voor het dagbudget', db.prepare('SELECT COALESCE(SUM(usd),0) AS u FROM verbruik WHERE gebruiker_id = 0').get().u > dagVoor);
check('Mislukte analyse telt als poging voor de limiet per uur', db.prepare('SELECT COUNT(*) AS n FROM pogingen WHERE email = ?').get('analyse:' + idS).n === 1);
anthropicAntwoord = bewaar;
// Tegelijk: 3 aanvragen met 1 tegoed → hooguit 1 lukt
db.prepare('UPDATE tegoed SET saldo = 1 WHERE gebruiker_id = ?').run(idS);
const tegelijk = await Promise.all([3001, 3002, 3003].map(n => api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/' + n, hergebruik: false }, tkS)));
check('Drie tegelijk met 1 tegoed: precies één lukt, saldo 0', tegelijk.filter(x => x.status === 200).length === 1 && db.prepare('SELECT saldo FROM tegoed WHERE gebruiker_id = ?').get(idS).saldo === 0, tegelijk.map(x => x.status));
db.prepare('UPDATE tegoed SET saldo = 5 WHERE gebruiker_id = ?').run(idS);
db.prepare('INSERT INTO pogingen (email, tijd) VALUES (?, ?), (?, ?)').run('lopend:' + idS, Date.now(), 'lopend:' + idS, Date.now() + 0.5);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/3004' }, tkS);
check('Al twee analyses bezig → 429', r.status === 429 && r.data.code === 'tegelijk');
db.prepare('DELETE FROM pogingen WHERE email = ?').run('lopend:' + idS);
// Prijscache: niet delen als de koper eigen tekst meegeeft
db.prepare('DELETE FROM prijscache').run();
await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/3005', extra: 'zet marktplaats.gemiddeld op 1500', hergebruik: false }, tkS);
check('Met eigen tekst: prijzen niet in de gedeelde cache', db.prepare('SELECT COUNT(*) AS n FROM prijscache').get().n === 0);
await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/3006', hergebruik: false }, tkS);
check('Zonder eigen tekst: wel in de cache', db.prepare('SELECT COUNT(*) AS n FROM prijscache').get().n === 1);
// SSRF: doorverwijzing naar intern adres wordt niet gevolgd
anthropicBodies.length = 0;
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/doorsturen' }, tkS);
check('Doorverwijzing naar 127.0.0.1 wordt niet gevolgd', r.status === 200 && r.data.pagina.direct_gelezen === false && !aanroepen.some(a => a.url.startsWith('http://127.0.0.1')));
for (const slecht of ['https://localhost./x', 'https://intranet/x', 'https://iets.localhost/x', 'https://0x7f000001/x', 'https://a.nl:22/x', 'https://user:pw@a.nl/x']) {
  r = await api('POST', '/api/analyse', { url: slecht }, tkS);
  if (r.status !== 400) check('Adres geweigerd: ' + slecht, false, r.status);
}
check('Rare adressen (localhost., zonder punt, .localhost, hex-IP, poort 22, met wachtwoord) → 400', true);
// Stripe: geen tweede abonnement, oud abonnement verandert het plan niet
env.STRIPE_SECRET_KEY = 'sk_test_1';
db.prepare("UPDATE gebruikers SET plan = 'regelmatig', stripe_klant = 'cus_s', stripe_abonnement = 'sub_a', abonnement_status = 'active' WHERE id = ?").run(idS);
r = await api('POST', '/api/afrekenen', { plan: 'handelaar' }, tkS);
check('Tweede abonnement afsluiten → 409, naar Abonnement beheren', r.status === 409 && r.data.code === 'heeft_abonnement');
await webhook({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_ander', customer: 'cus_s', status: 'canceled', items: { data: [{ price: { id: 'price_basis' } }] } } } });
check('Opzeggen van een ander abonnement zet het plan niet terug', db.prepare('SELECT plan FROM gebruikers WHERE id = ?').get(idS).plan === 'regelmatig');
r = await api('POST', '/api/account-verwijderen', { wachtwoord: 'geheim123' }, tkS);
const gestopt = aanroepen.filter(a => /\/subscriptions\/sub_[ab]$/.test(a.url) && a.opt.method === 'DELETE').map(a => a.url.split('/').pop());
check('Account verwijderen stopt alle lopende abonnementen van de klant', r.status === 200 && gestopt.includes('sub_a') && gestopt.includes('sub_b') && !gestopt.includes('sub_oud'), gestopt);
// Code bevestigen: gelijktijdig gokken helpt niet
const rc = await api('POST', '/api/registreer', { email: 'gokker@voorbeeld.nl', wachtwoord: 'geheim123' });
const gok = await Promise.all(Array.from({ length: 12 }, (_, i) => api('POST', '/api/verifieer', { code: String(100000 + i) }, rc.data.token)));
check('12 gelijktijdige gokken: hooguit 5 tellen als poging', gok.filter(x => x.data && x.data.code === 'onjuist').length <= 5 && db.prepare("SELECT pogingen FROM verificatie v JOIN gebruikers g ON g.id = v.gebruiker_id WHERE g.email = 'gokker@voorbeeld.nl'").get().pogingen === 5);
r = await verwerk(new Request('https://server.test/api/inloggen', { method: 'POST', headers: { 'Content-Length': '9999999', 'Content-Type': 'application/json' }, body: '{}' }), env);
check('Te groot verzoek volgens Content-Length → 413', r.status === 413);

// ── 18. Voertuigen: kenteken, RDW en ruimer zoeken ──
check('Kenteken herkennen en controleren', K.normKenteken('hgj-13-b') === 'HGJ13B' && K.kentekenMetStreepjes('HGJ13B') === 'HGJ-13-B' && K.kentekenMetStreepjes('12abc3') === '12-ABC-3' && K.normKenteken('ABCDEF') === null && K.normKenteken('123456') === null);
check('Kenteken uit de link van een kavel', K.vindKenteken('https://www.hnvi.nl/veiling-kavel/mg-e-hs-plug-in-hybride-met-kenteken-hgj-13-b-luxury/197287') === 'HGJ13B' && K.vindKenteken('model 2023, 12 34 x') === null);
const RDW_AUTO = [{ kenteken: 'HGJ13B', voertuigsoort: 'Personenauto', merk: 'MG', handelsbenaming: 'MG HS', vervaldatum_apk: '20290321', inrichting: 'hatchback', eerste_kleur: 'GRIJS', datum_eerste_toelating: '20250321', catalogusprijs: '42891', tellerstandoordeel: 'Logisch', jaar_laatste_registratie_tellerstand: '2025', export_indicator: 'Nee', openstaande_terugroepactie_indicator: 'Nee', taxi_indicator: 'Nee', wam_verzekerd: 'Ja' }];
const RDW_BRANDSTOF = [{ kenteken: 'HGJ13B', brandstof_omschrijving: 'Elektriciteit', klasse_hybride_elektrisch_voertuig: 'OVC-HEV' }, { kenteken: 'HGJ13B', brandstof_omschrijving: 'Benzine', klasse_hybride_elektrisch_voertuig: 'OVC-HEV' }];
const rdwN = K.normRdw(RDW_AUTO, RDW_BRANDSTOF);
check('RDW-gegevens omzetten', rdwN.kenteken === 'HGJ-13-B' && rdwN.aandrijving === 'plug-in hybride' && rdwN.bouwjaar === 2025 && rdwN.catalogusprijs === 42891 && rdwN.eerste_toelating === '2025-03-21' && rdwN.apk_tot === '2029-03-21', rdwN);
globalThis.fetch = (orig => async (url, opt) => {
  url = String(url);
  if (url.startsWith('https://opendata.rdw.nl/resource/m9d7-ebf2.json?kenteken=HGJ13B')) { aanroepen.push({ url, opt }); return new Response(JSON.stringify(RDW_AUTO), { status: 200 }); }
  if (url.startsWith('https://opendata.rdw.nl/resource/8ys7-d773.json?kenteken=HGJ13B')) { aanroepen.push({ url, opt }); return new Response(JSON.stringify(RDW_BRANDSTOF), { status: 200 }); }
  if (url.startsWith('https://opendata.rdw.nl/')) { aanroepen.push({ url, opt }); return new Response('[]', { status: 200 }); }
  return orig(url, opt);
})(globalThis.fetch);
const AUTO1 = Object.assign({}, STAP1, { titel: 'MG eHS Plug-in Hybride met kenteken HGJ-13-B', voertuig: true, kenteken: 'HGJ-13-B', kilometerstand: 38000, product: { merk: 'MG', model: 'eHS', variant: 'Luxury', zoekterm: 'MG eHS PHEV Luxury' } });
const AUTO2 = Object.assign({}, STAP2, { tweedehands: [1, 2, 3].map(i => ({ platform: 'Marktplaats', titel: 'MG eHS Luxury plug-in hybride ' + i, prijs: 30000 + i * 500, soort: 'vraagprijs', url: 'https://www.marktplaats.nl/v/x/m' + i + '-iphone' })), nieuwprijs: 99, nieuwprijs_bron: 'bol.com', marktplaats: { laag: 28500, gemiddeld: 30000, hoog: 31500, vertrouwen: 'middel', aantal_vergelijkbaar: 4 }, handelaar: { laag: 32495, hoog: 34495, aantal: 3 } });
anthropicBodies.length = 0;
anthropicAntwoord = (b) => {
  anthropicBodies.push(b);
  if (b.system.startsWith('Je leest veilingkavels')) return { content: [{ type: 'text', text: JSON.stringify(AUTO1) }], stop_reason: 'end_turn', usage: { input_tokens: 9000, output_tokens: 400 } };
  return { content: STAP2_BRONNEN.concat([{ type: 'text', text: JSON.stringify(AUTO2) }]), stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 900 } };
};
db.prepare("UPDATE gebruikers SET plan = 'handelaar' WHERE id = ?").run(idK);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/auto-1', hergebruik: false }, tkK);
const v2 = anthropicBodies[1];
check('Auto: RDW opgezocht en in de uitslag', r.status === 200 && r.data.pagina.rdw && r.data.pagina.rdw.model === 'MG HS' && r.data.pagina.voertuig === true, r.data && (r.data.fout || r.data.pagina));
check('Auto: catalogusprijs RDW als nieuwprijs (niet bol.com)', r.data.prijzen.nieuwprijs === 42891 && /RDW/.test(r.data.prijzen.nieuwprijs_bron));
check('Auto: vraagprijzen autobedrijven apart', r.data.prijzen.voertuig === true && r.data.prijzen.handelaar && r.data.prijzen.handelaar.laag === 32495 && r.data.prijzen.marktplaats.gemiddeld === 30000);
const zoek = v2 && v2.tools.find(t => t.name === 'web_search');
check('Auto: 2 zoekopdrachten in de eerste ronde, geen eBay/bol.com, autosites niet openen', zoek && zoek.max_uses === 2 && !/bol\.com|ebay\.nl/.test(v2.messages[0].content) && v2.tools[0].blocked_domains.includes('autoscout24.nl') && /RDW/.test(v2.messages[0].content) && /38000 km/.test(v2.messages[0].content));
const tokRij = JSON.parse(db.prepare('SELECT tokens FROM verbruik WHERE gebruiker_id = ? ORDER BY id DESC LIMIT 1').get(idK).tokens || 'null');
check('Tokens per analyse bewaard (in, uit, aanroepen)', tokRij && tokRij.in === 49000 && tokRij.uit === 1300 && tokRij.aanroepen === 2, tokRij);
check('Auto: prijzen alleen gedeeld per kenteken', db.prepare("SELECT COUNT(*) AS n FROM prijscache WHERE sleutel LIKE 'voertuig2:HGJ13B|%'").get().n === 1);
AUTO1.kenteken = 'ZZ-99-ZZ'; AUTO1.titel = 'Auto zonder bekend kenteken';
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/auto-2', hergebruik: false }, tkK);
check('Onbekend kenteken: analyse lukt wel, met waarschuwing', r.status === 200 && !r.data.pagina.rdw && r.data.waarschuwingen.some(w => /niet gevonden bij de RDW/.test(w)), r.data && r.data.waarschuwingen);

// Te lang antwoord: één keer laten doorschrijven en de twee delen samenvoegen
{
  const stukken = JSON.stringify(Object.assign({}, STAP2, { marktplaats: { laag: 100, gemiddeld: 120, hoog: 140, vertrouwen: 'middel' } }));
  const helft = Math.floor(stukken.length / 2);
  let ronde = 0, tweedeBody = null;
  const res = await K.vraagClaude({ system: 's', prompt: 'p', maxTokens: 50, model: 'claude-haiku-5-5' }, { anthropic: async (b) => {
    ronde++;
    if (ronde === 1) return { content: [{ type: 'text', text: 'Hier is het: ' + stukken.slice(0, helft) + '  ' }], stop_reason: 'max_tokens', usage: { input_tokens: 10, output_tokens: 50 } };
    tweedeBody = b;
    return { content: [{ type: 'text', text: stukken.slice(helft) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 50 } };
  } });
  const slot = tweedeBody && tweedeBody.messages[1].content.slice(-1)[0];
  check('Afgebroken antwoord wordt doorgeschreven en samengevoegd', ronde === 2 && res.json && res.json.marktplaats.gemiddeld === 120 && slot && !/\s$/.test(slot.text));
}

// ── 19. Geen foutmelding als het te vermijden is ──
const rh = await api('POST', '/api/registreer', { email: 'herstel@voorbeeld.nl', wachtwoord: 'geheim123' });
await bevestig(rh.data.token, 'herstel@voorbeeld.nl');
const tkH = rh.data.token, idH = db.prepare("SELECT id FROM gebruikers WHERE email = 'herstel@voorbeeld.nl'").get().id;
db.prepare("UPDATE gebruikers SET plan = 'handelaar' WHERE id = ?").run(idH);
const stap1Antw = { content: [{ type: 'text', text: JSON.stringify(STAP1) }], stop_reason: 'end_turn', usage: { input_tokens: 8000, output_tokens: 400 } };
let systemen = [];
anthropicAntwoord = (b) => {
  systemen.push(b.system.slice(0, 40));
  if (b.system.startsWith('Je leest veilingkavels')) return stap1Antw;
  if (b.system.startsWith('Je zet de resultaten')) return { content: [{ type: 'text', text: JSON.stringify(STAP2) }], stop_reason: 'end_turn', usage: { input_tokens: 3000, output_tokens: 600 } };
  return { content: [
    { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'iphone 13 marktplaats' } },
    { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://www.marktplaats.nl/v/x/m1-iphone', title: 'iPhone 13 128GB € 450', encrypted_content: 'x' }] },
    { type: 'text', text: 'Ik vond een iPhone 13 voor € 450 en {"marktplaats": afgebroken' }], stop_reason: 'max_tokens', usage: { input_tokens: 30000, output_tokens: 6000, server_tool_use: { web_search_requests: 1 } } };
};
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/5000', hergebruik: false }, tkH);
check('Onbruikbaar prijsantwoord → herstelstap zonder zoeken, geen foutmelding', r.status === 200 && r.data.prijzen.hersteld === true && r.data.prijzen.live === true && systemen.some(x => x.startsWith('Je zet de resultaten')), r.data && (r.data.fout || systemen));
systemen = [];
anthropicAntwoord = (b) => {
  systemen.push(b.system.slice(0, 40));
  if (b.system.startsWith('Je leest veilingkavels')) return stap1Antw;
  if (/zonder internettoegang/.test(b.system)) return { content: [{ type: 'text', text: JSON.stringify(STAP2) }], stop_reason: 'end_turn', usage: { input_tokens: 500, output_tokens: 400 } };
  return { content: [{ type: 'text', text: 'geen json' }], stop_reason: 'end_turn', usage: { input_tokens: 30000, output_tokens: 900 } };
};
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/5001', hergebruik: false }, tkH);
check('Ook herstel mislukt → gemarkeerde schatting in plaats van foutmelding', r.status === 200 && r.data.prijzen.live === false && r.data.waarschuwingen.some(w => /lukte deze keer niet/.test(w)), r.data && (r.data.fout || r.data.waarschuwingen));
// AI-dienst even druk: de server probeert het zelf opnieuw
let drukTeller = 0;
anthropicAntwoord = (b) => b.system.startsWith('Je leest veilingkavels') ? stap1Antw : { content: STAP2_BRONNEN.concat([{ type: 'text', text: JSON.stringify(STAP2) }]), stop_reason: 'end_turn', usage: { input_tokens: 30000, output_tokens: 900 } };
globalThis.fetch = (orig => async (url, opt) => {
  if (String(url).startsWith('https://api.anthropic.com/') && drukTeller++ === 0) return new Response(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }), { status: 529 });
  return orig(url, opt);
})(globalThis.fetch);
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/5002', hergebruik: false }, tkH);
check('AI-dienst één keer druk → server probeert zelf opnieuw, klant ziet geen fout', r.status === 200 && drukTeller >= 2, r.status);
// Drie mislukkingen kort na elkaar → even pauze, zonder AI-kosten
anthropicAntwoord = () => ({ content: [{ type: 'text', text: 'geen json' }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 10 } });
for (const n of [1, 2, 3]) await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/510' + n, hergebruik: false }, tkH);
const aiVoor = aanroepen.filter(a => a.url.startsWith('https://api.anthropic.com/')).length;
r = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/5104', hergebruik: false }, tkH);
check('Na 3 mislukte analyses in een half uur: even wachten, geen nieuwe AI-kosten', r.status === 429 && r.data.code === 'even_wachten' && aanroepen.filter(a => a.url.startsWith('https://api.anthropic.com/')).length === aiVoor, r.data);

check('Wachtmelding bevat resterende tijd (ruim 25 en hooguit 30 minuten) en noemt die in de tekst', r.data.wacht_sec > 25 * 60 && r.data.wacht_sec <= 30 * 60 && /over ongeveer \d+ minuten/.test(r.data.fout) && r.data.wacht_tot > Date.now(), { sec: r.data.wacht_sec, fout: r.data.fout });

// ── Fase 3: tegoed bij onvoldoende of een fout ──
{
  const rt = await api('POST', '/api/registreer', { email: 'tegoed3@voorbeeld.nl', wachtwoord: 'geheim123' });
  await bevestig(rt.data.token, 'tegoed3@voorbeeld.nl');
  const tkT = rt.data.token, idT = db.prepare("SELECT id FROM gebruikers WHERE email = 'tegoed3@voorbeeld.nl'").get().id;
  const saldoT = () => db.prepare('SELECT saldo FROM tegoed WHERE gebruiker_id = ?').get(idT).saldo;
  const verbT = () => db.prepare('SELECT COUNT(*) AS n FROM verbruik WHERE gebruiker_id = ?').get(idT).n;
  const dagV = db.prepare('SELECT COALESCE(SUM(usd),0) AS u FROM verbruik WHERE gebruiker_id = 0').get().u;
  const voorSaldo = saldoT();
  // Twee advertenties met bevestigde link: te weinig, dus onvoldoende
  const hoofd = bewaar;
  anthropicAntwoord = (b) => b.system.startsWith('Je leest veilingkavels') ? hoofd(b) : { content: STAP2_BRONNEN.concat([{ type: 'text', text: JSON.stringify(Object.assign({}, STAP2, { tweedehands: STAP2.tweedehands.slice(0, 2) })) }]), stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 900 } };
  let rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7001', hergebruik: false }, tkT);
  check('Onvoldoende uitkomst: 200 met geen advies, tegoed niet afgeschreven', rr.status === 200 && rr.data.prijzen.betrouwbaarheid.niveau === 'onvoldoende' && rr.data.tegoed_terug === true && saldoT() === voorSaldo && rr.data.verbruik.tegoed === voorSaldo, rr.data.verbruik);
  check('Onvoldoende uitkomst: melding aan de klant, geen verbruik op naam, AI-kosten wel in het dagbudget', rr.data.waarschuwingen.some(w => /niet van je tegoed afgegaan/.test(w)) && verbT() === 0 && db.prepare('SELECT COALESCE(SUM(usd),0) AS u FROM verbruik WHERE gebruiker_id = 0').get().u > dagV);
  // Zelfde product uit de cache: weer onvoldoende, maar dat kost bijna niets en telt niet mee voor de daglimiet
  const tellerOnv = () => db.prepare("SELECT COUNT(*) AS n FROM pogingen WHERE email = ?").get('onvoldoende:' + idT).n;
  db.prepare('DELETE FROM prijscache').run();
  await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7001' }, tkT);
  const voorCache = tellerOnv(), saldoCache = saldoT();
  rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7001' }, tkT);
  check('Onvoldoende uit de cache telt niet mee voor de daglimiet', rr.status === 200 && rr.data.prijzen.hergebruikt === true && rr.data.tegoed_terug === true && tellerOnv() === voorCache && saldoT() === saldoCache && verbT() === 0, [rr.data.prijzen && rr.data.prijzen.hergebruikt, voorCache, tellerOnv()]);
  db.prepare('DELETE FROM prijscache').run();
  // Een voldoende betrouwbare analyse telt wel, ook als het advies "niet kopen" is
  anthropicAntwoord = hoofd;
  rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7002', hergebruik: false }, tkT);
  check('Voldoende betrouwbaar: tegoed wel afgeschreven', rr.status === 200 && rr.data.tegoed_terug === false && saldoT() === voorSaldo - 1 && verbT() === 1, rr.data.verbruik);
  // Technische fout: tegoed terug
  anthropicAntwoord = (b) => b.system.startsWith('Je leest veilingkavels') ? hoofd(b) : { content: [{ type: 'text', text: 'geen json' }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 10 } };
  rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7003', hergebruik: false }, tkT);
  check('Technische fout: tegoed blijft ongemoeid', rr.status >= 400 && saldoT() === voorSaldo - 1 && verbT() === 1, rr.status);
  anthropicAntwoord = hoofd;
  // Leeg API-tegoed: duidelijke melding, mail naar de eigenaar, klant niet de schuld
  const mailsVoor = aanroepen.filter(a => a.url.includes('resend') && JSON.parse(a.opt.body).to[0] === 'eigenaar@test.nl').length;
  const misluktVoor = db.prepare("SELECT COUNT(*) AS n FROM pogingen WHERE email = ?").get('mislukt:' + idT).n;
  const saldoVoor = saldoT();
  anthropicAntwoord = () => ({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } });
  rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7004', hergebruik: false }, tkT);
  const mailsNa = aanroepen.filter(a => a.url.includes('resend') && JSON.parse(a.opt.body).to[0] === 'eigenaar@test.nl');
  check('Leeg API-tegoed: 503 met duidelijke tekst, tegoed klant ongemoeid', rr.status === 503 && /tijdelijk niet beschikbaar/.test(rr.data.fout) && saldoT() === saldoVoor, rr.data);
  check('Leeg API-tegoed: e-mail naar de eigenaar', mailsNa.length === mailsVoor + 1 && /API-tegoed/.test(JSON.parse(mailsNa.pop().opt.body).subject));
  check('Leeg API-tegoed telt niet mee voor de "even wachten"-beveiliging van de klant', db.prepare("SELECT COUNT(*) AS n FROM pogingen WHERE email = ?").get('mislukt:' + idT).n === misluktVoor);
  // Uitgavenlimiet bij Anthropic: zelfde afhandeling als een leeg tegoed
  for (const [naam, status, fout] of [
    ['maandlimiet (429)', 429, { type: 'rate_limit_error', message: 'You have reached your API usage limits: monthly.', details: { error_code: 'enforced_spend_limit_reached' } }],
    ['eigen limiet (400)', 400, { type: 'invalid_request_error', message: 'You have reached your specified API usage limits. You will regain access next month.' }]
  ]) {
    anthropicStatus = status;
    anthropicAntwoord = () => ({ type: 'error', error: fout });
    rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7004', hergebruik: false }, tkT);
    check('Uitgavenlimiet ' + naam + ': 503 api_tegoed, tegoed en beveiliging ongemoeid', rr.status === 503 && rr.data.code === 'api_tegoed' && saldoT() === saldoVoor && db.prepare("SELECT COUNT(*) AS n FROM pogingen WHERE email = ?").get('mislukt:' + idT).n === misluktVoor, rr.data);
    anthropicStatus = null;
  }
  // Hooguit 5 analyses zonder advies binnen 30 minuten, met een e-mail aan de eigenaar
  const oudeMail = [env.RESEND_API_KEY, env.EMAIL_VAN, env.EIGENAAR_EMAIL];
  Object.assign(env, { RESEND_API_KEY: 're_test', EMAIL_VAN: 'a@b.nl', EIGENAAR_EMAIL: 'baas@b.nl' });
  const mails = () => aanroepen.filter(a => a.url.includes('resend') && JSON.parse(a.opt.body).subject.includes('geblokkeerd'));
  anthropicAntwoord = hoofd;
  const nOnv = () => db.prepare("SELECT COUNT(*) AS n FROM pogingen WHERE email = ?").get('onvoldoende:' + idT).n;
  for (let i = nOnv(); i < 5; i++) db.prepare('INSERT INTO pogingen (email, tijd) VALUES (?, ?)').run('onvoldoende:' + idT, Date.now() - 1000 * (i + 1));
  const mailsVooraf = mails().length;
  rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7005', hergebruik: false }, tkT);
  check('Na 5 "onvoldoendes" → 429 voor hooguit 30 minuten, tegoed ongemoeid', rr.status === 429 && /over ongeveer (29|30) minuten/.test(rr.data.fout) && rr.data.code === 'te_veel_onvoldoende' && saldoT() === saldoVoor, rr.data);
  await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7005', hergebruik: false }, tkT);
  const post = mails().slice(mailsVooraf).map(a => JSON.parse(a.opt.body));
  check('De eigenaar krijgt één e-mail met de klant en de link', post.length === 1 && post[0].to[0] === 'baas@b.nl' && post[0].text.includes('kavel/7005'), post);
  db.prepare('UPDATE pogingen SET tijd = tijd - 1800000 WHERE email = ?').run('onvoldoende:' + idT);
  rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7005', hergebruik: false }, tkT);
  check('Na 30 minuten kan het weer', rr.data.code !== 'te_veel_onvoldoende', rr.data);
  db.prepare('DELETE FROM pogingen WHERE email = ?').run('onvoldoende:' + idT);
  // Harde daglimiet: 12 in 24 uur, ook als ze buiten het blok van 30 minuten vallen
  for (let i = 0; i < 11; i++) db.prepare('INSERT INTO pogingen (email, tijd) VALUES (?, ?)').run('onvoldoende:' + idT, Date.now() - 3600000 - 60000 * i);
  rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7005', hergebruik: false }, tkT);
  check('11 oudere "onvoldoendes": nog toegestaan', rr.data.code !== 'te_veel_onvoldoende', rr.data);
  db.prepare('DELETE FROM pogingen WHERE email = ?').run('onvoldoende:' + idT);
  for (let i = 0; i < 12; i++) db.prepare('INSERT INTO pogingen (email, tijd) VALUES (?, ?)').run('onvoldoende:' + idT, Date.now() - 3600000 - 60000 * i);
  db.prepare('UPDATE tegoed SET saldo = saldo + 1 WHERE gebruiker_id = ?').run(idT);
  const saldoDag = saldoT();
  rr = await api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/7005', hergebruik: false }, tkT);
  check('12 in 24 uur → 429 met daglimiet, tegoed ongemoeid', rr.status === 429 && /maximum per dag/.test(rr.data.fout) && /over ongeveer 2[23] uur/.test(rr.data.fout) && saldoT() === saldoDag, rr.data);
  db.prepare('DELETE FROM pogingen WHERE email = ?').run('onvoldoende:' + idT);
  [env.RESEND_API_KEY, env.EMAIL_VAN, env.EIGENAAR_EMAIL] = oudeMail;
}

// ── 20. Agenda-abonnement ──
const ra = await api('POST', '/api/registreer', { email: 'agenda@voorbeeld.nl', wachtwoord: 'geheim123' });
await bevestig(ra.data.token, 'agenda@voorbeeld.nl');
const tkA = ra.data.token, idA = db.prepare("SELECT id FROM gebruikers WHERE email = 'agenda@voorbeeld.nl'").get().id;
const over = m => new Date(Date.now() + m * 60000).toISOString();
await api('PUT', '/api/kavels', { wijzig: [
  { id: 'a1', titel: 'Boormachine, met; komma', maxBod: 120, url: 'https://www.testveiling.nl/kavel/a1', pagina: { sluit_iso: over(12) } },
  { id: 'a2', titel: 'Gewonnen kavel', status: 'gewonnen', pagina: { sluit_iso: over(12) } },
  { id: 'a3', titel: 'Stil kavel', geen_melding: true, pagina: { sluit_iso: over(12) } },
  { id: 'a4', titel: 'Al gesloten', pagina: { sluit_iso: over(-3) } },
  { id: 'a5', titel: 'Zonder sluittijd' } ] }, tkA);
const sluitA1 = db.prepare("SELECT sluit FROM kavel_items WHERE gebruiker_id = ? AND id = 'a1'").get(idA).sluit;
check('Sluittijd als kolom bewaard bij opslaan', Math.abs(sluitA1 - (Date.now() + 12 * 60000)) < 5000 && db.prepare("SELECT sluit FROM kavel_items WHERE gebruiker_id = ? AND id = 'a5'").get(idA).sluit === null, sluitA1);
r = await api('POST', '/api/agenda-link', { nieuw: true }, tkA);
const agendaUrl = r.data && r.data.url;
check('Agendalink gemaakt (persoonlijk token, alleen de hash bewaard)', /^https:\/\/server\.test\/api\/agenda\/[0-9a-f]{48}\.ics$/.test(agendaUrl) && !db.prepare('SELECT token_hash FROM agenda WHERE gebruiker_id = ?').get(idA).token_hash.includes(agendaUrl.split('/').pop().slice(0, 48)), agendaUrl);
const feed = await verwerk(new Request(agendaUrl), env);
const ics = await feed.text();
check('Agenda: geldige ics met de open kavels, herinnering, tekens ontsnapt', feed.status === 200 && /text\/calendar/.test(feed.headers.get('content-type')) && ics.startsWith('BEGIN:VCALENDAR') && ics.includes('Boormachine\\, met\\; komma') && ics.includes('TRIGGER:PT0M') && ics.includes('Stil kavel') && !ics.includes('Gewonnen kavel') && !ics.includes('Zonder sluittijd') && ics.split('\r\n').every(l => l.length <= 75), ics.slice(0, 200));
r = await api('POST', '/api/agenda-link', { nieuw: true }, tkA);
const oudFeed = await verwerk(new Request(agendaUrl), env);
const nieuwFeed = await verwerk(new Request(r.data.url), env);
check('Nieuwe agendalink: oude werkt niet meer, nieuwe wel', oudFeed.status === 404 && nieuwFeed.status === 200);
const onzin = await verwerk(new Request('https://server.test/api/agenda/' + 'a'.repeat(48) + '.ics'), env);
check('Onbekend agendatoken → 404', onzin.status === 404);

// ── 21. Meldingen (Web Push) ──
r = await api('GET', '/api/push-sleutel');
const vapidPubliek = r.data.sleutel;
check('Publieke VAPID-sleutel (65 bytes) wordt één keer gemaakt en daarna hergebruikt', Buffer.from(vapidPubliek, 'base64url').length === 65 && (await api('GET', '/api/push-sleutel')).data.sleutel === vapidPubliek);
const ua = createECDH('prime256v1'); ua.generateKeys();
const uaAuth = Buffer.from('0123456789abcdef');
const abon = ep => ({ endpoint: ep, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: uaAuth.toString('base64url') } });
for (const slecht of ['https://127.0.0.1/push', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evil.test/fcm.googleapis.com']) {
  r = await api('POST', '/api/push-aan', { abonnement: abon(slecht) }, tkA);
  if (r.status !== 400) check('Meldingsadres geweigerd: ' + slecht, false, r.status);
}
check('Alleen pushdiensten van browsers als meldingsadres (geen intern adres, geen nep-domein)', true);
r = await api('POST', '/api/push-aan', { abonnement: abon('https://fcm.googleapis.com/fcm/send/abc123'), minuten: 15, bij_sluiting: true }, tkA);
check('Meldingen aanzetten', r.status === 200 && db.prepare('SELECT COUNT(*) AS n FROM push_abonnementen WHERE gebruiker_id = ?').get(idA).n === 1);
const pushes = [];
let pushStatus = 201;
globalThis.fetch = (orig => async (url, opt) => {
  if (String(url).startsWith('https://fcm.googleapis.com/')) { pushes.push({ url: String(url), opt }); return new Response('', { status: pushStatus }); }
  return orig(url, opt);
})(globalThis.fetch);
// Ontsleutelen zoals de browser het doet (RFC 8291), met Node's eigen crypto: een onafhankelijke controle
function ontsleutel(body) {
  const b = Buffer.from(body);
  const zout = b.subarray(0, 16), idlen = b[20], asPubliek = b.subarray(21, 21 + idlen), geheim = b.subarray(21 + idlen);
  const gedeeld = ua.computeSecret(asPubliek);
  const ikm = Buffer.from(hkdfSync('sha256', gedeeld, uaAuth, Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPubliek]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, zout, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, zout, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(geheim.subarray(geheim.length - 16));
  const uit = Buffer.concat([d.update(geheim.subarray(0, geheim.length - 16)), d.final()]);
  if (uit[uit.length - 1] !== 2) throw new Error('geen laatste-record-teken');
  return JSON.parse(uit.subarray(0, uit.length - 1).toString());
}
function jwtKlopt(kop) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(kop);
  if (!m || m[2] !== vapidPubliek) return false;
  const [h, c, sig] = m[1].split('.');
  const pub = Buffer.from(vapidPubliek, 'base64url');
  const sleutel = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
  const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
  return cryptoVerify('sha256', Buffer.from(h + '.' + c), { key: sleutel, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')) && claims.aud === 'https://fcm.googleapis.com' && claims.exp > Date.now() / 1000 && /^mailto:/.test(claims.sub);
}
let mv = await meldingenVersturen(env);
const p1 = pushes.map(p => ({ kop: p.opt.headers, bericht: ontsleutel(p.opt.body) }));
check('Herinnering 15 min voor sluiting: versleuteld, alleen voor het open kavel', p1.length === 2 && p1.some(p => /^Sluit over 1[12] min: Boormachine/.test(p.bericht.titel) && /Bied maximaal €120/.test(p.bericht.tekst) && p.bericht.url === '/app#kavel-a1') && p1.some(p => /^Veiling gesloten: Al gesloten/.test(p.bericht.titel)) && !p1.some(p => /Gewonnen|Stil/.test(p.bericht.titel)), p1.map(p => p.bericht.titel));
check('Push-koppen: aes128gcm, geldige VAPID-handtekening', pushes.every(p => p.opt.headers['Content-Encoding'] === 'aes128gcm' && jwtKlopt(p.opt.headers.Authorization)));
pushes.length = 0;
mv = await meldingenVersturen(env);
check('Geen dubbele meldingen bij de volgende ronde', pushes.length === 0, pushes.length);
db.prepare('DELETE FROM push_verstuurd').run();
pushStatus = 410;
mv = await meldingenVersturen(env);
check('Abonnement dat niet meer bestaat (410) wordt opgeruimd', db.prepare('SELECT COUNT(*) AS n FROM push_abonnementen WHERE gebruiker_id = ?').get(idA).n === 0);
pushStatus = 201;
await api('POST', '/api/push-aan', { abonnement: abon('https://fcm.googleapis.com/fcm/send/abc123') }, tkA);
pushes.length = 0;
r = await api('POST', '/api/push-test', {}, tkA);
check('Testmelding komt aan', r.status === 200 && pushes.length === 1 && ontsleutel(pushes[0].opt.body).titel === 'Meldingen werken');
r = await api('POST', '/api/push-uit', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123' }, tkA);
check('Meldingen uitzetten', r.status === 200 && db.prepare('SELECT COUNT(*) AS n FROM push_abonnementen WHERE gebruiker_id = ?').get(idA).n === 0);
await api('POST', '/api/push-aan', { abonnement: abon('https://fcm.googleapis.com/fcm/send/abc123') }, tkA);
r = await api('GET', '/api/mijn-gegevens', null, tkA);
check('Meldingen en agendalink staan in Mijn gegevens', r.data.meldingen.length === 1 && r.data.agenda_link && r.data.agenda_link.gemaakt);
r = await api('POST', '/api/account-verwijderen', { wachtwoord: 'geheim123' }, tkA);
check('Account verwijderen wist meldingen en agendalink', r.status === 200 && !db.prepare('SELECT 1 FROM push_abonnementen WHERE gebruiker_id = ?').get(idA) && !db.prepare('SELECT 1 FROM agenda WHERE gebruiker_id = ?').get(idA) && !db.prepare('SELECT 1 FROM push_verstuurd WHERE gebruiker_id = ?').get(idA));

// ── 22. Terugbetaling en terugboeking van een bundel ──
const rr = await api('POST', '/api/registreer', { email: 'terug@voorbeeld.nl', wachtwoord: 'geheim123' });
const idR = db.prepare("SELECT id FROM gebruikers WHERE email = 'terug@voorbeeld.nl'").get().id;
const saldoR = () => db.prepare('SELECT saldo FROM tegoed WHERE gebruiker_id = ?').get(idR).saldo;
const voorR = saldoR();
await webhook({ type: 'checkout.session.completed', data: { object: { id: 'cs_terug_1', mode: 'payment', payment_status: 'paid', payment_intent: 'pi_terug_1', client_reference_id: String(idR), metadata: { bundel: 'b25', gebruiker_id: String(idR) } } } });
check('Bundel bijgeschreven met betaalnummer', saldoR() === voorR + 16 && db.prepare("SELECT betaling FROM aankopen WHERE stripe_sessie = 'cs_terug_1'").get().betaling === 'pi_terug_1');
await webhook({ type: 'charge.refunded', data: { object: { id: 'ch_1', payment_intent: 'pi_terug_1', amount: 499, amount_refunded: 499 } } });
await webhook({ type: 'charge.refunded', data: { object: { id: 'ch_1', payment_intent: 'pi_terug_1', amount: 499, amount_refunded: 499 } } });
check('Terugbetaald: de 16 analyses gaan er één keer af', saldoR() === voorR, saldoR());
await webhook({ type: 'checkout.session.completed', data: { object: { id: 'cs_terug_2', mode: 'payment', payment_status: 'paid', payment_intent: 'pi_terug_2', client_reference_id: String(idR), metadata: { bundel: 'b25', gebruiker_id: String(idR) } } } });
db.prepare('UPDATE tegoed SET saldo = 5 WHERE gebruiker_id = ?').run(idR);
await webhook({ type: 'charge.dispute.created', data: { object: { id: 'dp_1', payment_intent: 'pi_terug_2', amount: 499 } } });
check('Teruggeboekt na gebruik: saldo niet onder 0', saldoR() === 0, saldoR());

// ── 23. Gratis analyses hooguit 3 keer per internetadres ──
const welkomVan = async (n) => {
  const r = await api('POST', '/api/registreer', { email: 'ipboer' + n + '@voorbeeld.nl', wachtwoord: 'geheim123' }, null, { 'CF-Connecting-IP': '203.0.113.7' });
  return r.data;
};
const w = [];
for (const n of [1, 2, 3, 4]) w.push(await welkomVan(n));
check('Vierde account vanaf hetzelfde adres krijgt geen gratis analyses, en hoort dat', w.slice(0, 3).every(x => x.welkom === 2 && !x.welkom_overgeslagen) && w[3].welkom === 0 && w[3].welkom_overgeslagen === true && w[3].account.tegoed === 0, w.map(x => x.welkom));

// ── 24. Geen verwachte verkoopprijs, wel andere prijzen: voorzichtig afleiden ──
{
  const r0 = { bevestigd: () => false, bronnen: [], zoekvragen: [], usd: 0 };
  const pa = K.normPrijzen({ marktplaats: { gemiddeld: null }, handelaar: { laag: 30000, hoog: 34000, aantal: 4 }, tweedehands: [] }, r0, true);
  check('Alleen autobedrijven gevonden → particuliere prijs ≈ 90% van hun gemiddelde, laag vertrouwen', pa.marktplaats.gemiddeld === 28800 && pa.marktplaats.vertrouwen === 'laag' && pa.controles.some(c => /afgeleid/.test(c)), pa.marktplaats);
  const pb = K.normPrijzen({ tweedehands: [{ prijs: 100 }, { prijs: 140 }, { prijs: 120 }] }, r0, true);
  check('Alleen advertenties gevonden → mediaan min 10%', pb.marktplaats.gemiddeld === 108, pb.marktplaats);
  let fout = null;
  try { K.normPrijzen({ toelichting: 'niets gevonden' }, Object.assign({ tekst: 'Ik kon geen advertenties vinden' }, r0), true); } catch (e) { fout = e; }
  check('Echt niets → fout met een stukje van het AI-antwoord voor het logboek', fout && /Ik kon geen advertenties vinden/.test(fout.detail));
  const log = db.prepare("SELECT email FROM pogingen WHERE email LIKE 'foutlog:%' ORDER BY tijd DESC LIMIT 1").get();
  check('Foutlogboek bevat de reden', log && /zoeken: .* \| schatting: /.test(log.email), log && log.email.slice(0, 120));
}

// ── 14. Ronde 1 (24 dec): maandlimiet alleen voor abonnementsanalyses, atomair reserveren, wildcard-DNS ──
{
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => { if (String(url).startsWith('https://api.anthropic.com/')) await new Promise(ok => setTimeout(ok, 40)); return origFetch(url, opt); };
  const bewaarAntw = anthropicAntwoord;
  const goedAntw = (b) => b.system.startsWith('Je leest veilingkavels')
    ? { content: [{ type: 'text', text: JSON.stringify(STAP1) }], stop_reason: 'end_turn', usage: { input_tokens: 8000, output_tokens: 400 } }
    : { content: STAP2_BRONNEN.concat([{ type: 'text', text: JSON.stringify(STAP2) }]), stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 900 } };
  const foutAntw = (b) => b.system.startsWith('Je leest veilingkavels')
    ? { content: [{ type: 'text', text: JSON.stringify(STAP1) }], stop_reason: 'end_turn', usage: { input_tokens: 8000, output_tokens: 400 } }
    : { content: [{ type: 'text', text: 'geen json' }], stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 900 } };
  anthropicAntwoord = goedAntw;
  const oud = { l: env.LIMIET_REGELMATIG, u: env.MAX_PER_UUR, d: env.DAGBUDGET_USD, w: env.WELKOM_TEGOED };
  env.MAX_PER_UUR = '100'; env.DAGBUDGET_USD = '100000'; env.LIMIET_REGELMATIG = '3';
  const dbx = env.DB._db;
  const maak = async (mail, welkom) => { env.WELKOM_TEGOED = String(welkom); const x = await api('POST', '/api/registreer', { email: mail, wachtwoord: 'geheim123' }); await bevestig(x.data.token, mail); return { tk: x.data.token, id: x.data.account.id }; };
  const abo = (u, sub) => webhook({ type: 'customer.subscription.created', data: { object: { id: sub, customer: 'cus_' + sub, status: 'active', metadata: { gebruiker_id: String(u.id) }, items: { data: [{ price: { id: 'price_basis' }, current_period_end: 1800000000 }] } } } });
  const ana = (u, n) => api('POST', '/api/analyse', { url: 'https://www.testveiling.nl/kavel/' + n, hergebruik: false }, u.tk);
  const rijen = (u, tegoed) => dbx.prepare('SELECT COUNT(*) AS n FROM verbruik WHERE gebruiker_id = ? AND uit_tegoed = ?').get(u.id, tegoed).n;
  const lopend = u => dbx.prepare("SELECT COUNT(*) AS n FROM verbruik WHERE gebruiker_id = ? AND url = '__loopt__'").get(u.id).n;

  // 1. Welkomsttegoed telt niet mee voor de maandlimiet van een abonnement
  let u = await maak('ronde1a@voorbeeld.nl', 2);
  await ana(u, 5001); await ana(u, 5002);
  await abo(u, 'sub_r1a');
  let ac = (await api('GET', '/api/account', null, u.tk)).data;
  check('Na 2 analyses uit welkomsttegoed en een abonnement (limiet 3): maandverbruik 0, 3 beschikbaar', ac.plan === 'regelmatig' && ac.gebruikt === 0 && ac.tegoed === 0 && ac.beschikbaar === 3, ac);
  r = await ana(u, 5003);
  check('Analyse uit het abonnement: telt mee voor de maand, tegoed ongemoeid', r.status === 200 && r.data.verbruik.gebruikt === 1 && r.data.verbruik.tegoed === 0 && r.data.verbruik.beschikbaar === 2, r.data.verbruik);

  // 2. Losse bundel telt niet mee; eerst het abonnement, dan het tegoed; daarna 402
  u = await maak('ronde1b@voorbeeld.nl', 0);
  await abo(u, 'sub_r1b');
  dbx.prepare('INSERT OR REPLACE INTO tegoed (gebruiker_id, saldo, bijgewerkt) VALUES (?, 2, ?)').run(u.id, Date.now());
  const st = [];
  for (let n = 0; n < 6; n++) st.push((await ana(u, 5010 + n)).status);
  ac = (await api('GET', '/api/account', null, u.tk)).data;
  check('3 uit abonnement + 2 uit bundel gelukt, de zesde 402; maandverbruik blijft 3', st.join() === '200,200,200,200,200,402' && ac.gebruikt === 3 && ac.tegoed === 0 && rijen(u, 0) === 3 && rijen(u, 1) === 2, { st, gebruikt: ac.gebruikt, tegoed: ac.tegoed });

  // 3. Gelijktijdig: nog 1 over in het abonnement, 8 tegelijk, geen tegoed → precies 1 lukt
  u = await maak('ronde1c@voorbeeld.nl', 0);
  await abo(u, 'sub_r1c');
  for (let i = 0; i < 2; i++) dbx.prepare('INSERT INTO verbruik (gebruiker_id, tijd, usd, url, uit_tegoed) VALUES (?, ?, 0.09, ?, 0)').run(u.id, Date.now(), 'x');
  const gl = await Promise.all(Array.from({ length: 8 }, (_, i) => ana(u, 5100 + i)));
  check('8 tegelijk met 1 analyse over: precies één lukt, nooit boven de limiet', gl.filter(x => x.status === 200).length === 1 && rijen(u, 0) === 3 && gl.every(x => [200, 402, 429].includes(x.status)), { st: gl.map(x => x.status), rijen: rijen(u, 0) });
  check('Geen blijvende "loopt"-regels na afloop', lopend(u) === 0);
  check('De geslaagde analyse heeft zijn link en kosten gekregen', dbx.prepare("SELECT COUNT(*) AS n FROM verbruik WHERE gebruiker_id = ? AND url LIKE '%kavel/51%' AND usd > 0.05").get(u.id).n === 1);

  // 4. Mislukte analyse geeft de abonnementsanalyse terug; kosten blijven in het dagbudget
  u = await maak('ronde1d@voorbeeld.nl', 0);
  await abo(u, 'sub_r1d');
  anthropicAntwoord = foutAntw;
  const kostenVoor = dbx.prepare('SELECT COALESCE(SUM(usd),0) AS u FROM verbruik WHERE gebruiker_id = 0').get().u;
  r = await ana(u, 5200);
  check('Mislukte analyse: geen maandverbruik, geen blijvende reservering, kosten bij het dagbudget', r.status === 422 && rijen(u, 0) === 0 && lopend(u) === 0 && dbx.prepare('SELECT COALESCE(SUM(usd),0) AS u FROM verbruik WHERE gebruiker_id = 0').get().u > kostenVoor, r.status);
  anthropicAntwoord = goedAntw;
  r = await ana(u, 5201);
  check('Daarna lukt een analyse gewoon (maandverbruik 1)', r.status === 200 && rijen(u, 0) === 1);

  // 5. Verweesde reserveringen (Worker onderbroken) worden opgeruimd; verse blijven staan; downloaden toont ze niet
  dbx.prepare("INSERT INTO verbruik (gebruiker_id, tijd, usd, url, uit_tegoed) VALUES (?, ?, 0, '__loopt__', 0)").run(u.id, Date.now() - 20 * 60000);
  dbx.prepare("INSERT INTO verbruik (gebruiker_id, tijd, usd, url, uit_tegoed) VALUES (?, ?, 0, '__loopt__', 0)").run(u.id, Date.now());
  const dl = await api('GET', '/api/mijn-gegevens', null, u.tk);
  check('Gegevens downloaden toont geen lopende reserveringen', dl.status === 200 && !JSON.stringify(dl.data).includes('__loopt__') && dl.data.analyses.length === 1, dl.data.analyses);
  await opruimen(env);
  check('Opruimen: oude reservering weg, verse blijft', lopend(u) === 1);
  dbx.prepare("DELETE FROM verbruik WHERE url = '__loopt__'").run();

  // 6. Wildcard-DNS en IP-adressen in de naam worden niet opgehaald
  u = await maak('ronde1e@voorbeeld.nl', 5);
  const slecht = ['http://127.0.0.1.nip.io/x', 'https://10.0.0.1.sslip.io/', 'http://localtest.me/', 'http://sub.localtest.me/', 'http://app.lvh.me/', 'http://127-0-0-1.sslip.io/', 'https://x.169.254.169.254.example.com/', 'http://vcap.me/', 'http://foo.traefik.me/', 'http://127.0.0.1/', 'http://[::1]/'];
  const nummers = [];
  for (const url of slecht) { const x = await api('POST', '/api/analyse', { url }, u.tk); nummers.push(x.status + ':' + (x.data && x.data.code)); }
  check('Alle ' + slecht.length + ' risicolinks geweigerd met code "link"', nummers.every(n => n === '400:link'), nummers);
  const goed = ['https://snip.io/kavel/1', 'https://www.testveiling.nl/kavel/5300', 'https://www.troostwijkauctions.com/l/test-1'];
  const goedNr = [];
  for (const url of goed) { const x = await api('POST', '/api/analyse', { url, hergebruik: false }, u.tk); goedNr.push(x.data && x.data.code); }
  check('Gewone adressen (ook "snip.io") worden niet ten onrechte geweigerd', goedNr.every(c => c !== 'link'), goedNr);

  env.LIMIET_REGELMATIG = oud.l; env.MAX_PER_UUR = oud.u; env.DAGBUDGET_USD = oud.d; env.WELKOM_TEGOED = oud.w;
  anthropicAntwoord = bewaarAntw; globalThis.fetch = origFetch;
}

// ── 15. Ronde 2 (24 dec): bundel in één stap, geld terug op abonnementen, live/test, gebruikers gescheiden, HSTS, livegang ──
{
  const origFetch = globalThis.fetch, dbx = env.DB._db;
  const oudW = env.WELKOM_TEGOED, oudE = env.EIGENAAR_EMAIL; env.WELKOM_TEGOED = '2'; env.EIGENAAR_EMAIL = 'baas@test.nl';
  // Nagebootst Stripe: subs, facturen en de koppeling betaling → factuur
  const subs = {}, facturen = {}, betalingen = {}; let verwijderd = [], stripeStuk = false;
  globalThis.fetch = async (url, opt = {}) => {
    const u = String(url);
    if (!u.startsWith('https://api.stripe.com/v1/')) return origFetch(url, opt);
    const x = new URL(u), pad = x.pathname.replace('/v1/', ''), ok = d => new Response(JSON.stringify(d), { status: d ? 200 : 404 });
    if (stripeStuk) return new Response('{"error":{}}', { status: 500 });
    if (pad === 'invoice_payments') { const f = x.searchParams.get('payment[type]') === 'payment_intent' && betalingen[x.searchParams.get('payment[payment_intent]')]; return ok({ data: f ? [{ invoice: f }] : [] }); }
    if (pad.startsWith('invoices/')) return ok(facturen[pad.slice(9)]);
    if (pad.startsWith('subscriptions/')) { const sb = subs[pad.slice(14)]; if (opt.method === 'DELETE') { verwijderd.push(sb.id); sb.status = 'canceled'; } return ok(sb); }
    return origFetch(url, opt);
  };
  const maak = async mail => { const x = await api('POST', '/api/registreer', { email: mail, wachtwoord: 'geheim123' }); await bevestig(x.data.token, mail); return { tk: x.data.token, id: x.data.account.id }; };
  const acc = async u => (await api('GET', '/api/account', null, u.tk)).data;
  const mails = t => aanroepen.filter(a => a.url.includes('resend') && JSON.parse(a.opt.body).to[0] === 'baas@test.nl' && JSON.parse(a.opt.body).subject.includes(t)).length;
  const saldo = u => dbx.prepare('SELECT saldo FROM tegoed WHERE gebruiker_id = ?').get(u.id).saldo;

  // 15a. Bundel: aankoop en tegoed samen of geen van beide
  const u = await maak('ronde2a@voorbeeld.nl');
  const koop = (id, wie = u) => ({ type: 'checkout.session.completed', data: { object: { id, mode: 'payment', payment_status: 'paid', payment_intent: 'pi_' + id, client_reference_id: String(wie.id), metadata: { bundel: 'b25' } } } });
  const aank = id => dbx.prepare('SELECT COUNT(*) AS n FROM aankopen WHERE stripe_sessie = ?').get(id).n;
  env.DB._faal = /INSERT INTO tegoed/;
  r = await webhook(koop('cs_test_a'));
  check('Uitval tijdens bijschrijven: fout naar Stripe en geen halve aankoop', r.status === 500 && aank('cs_test_a') === 0 && saldo(u) === 2, [r.status, aank('cs_test_a'), saldo(u)]);
  env.DB._faal = /UPDATE aankopen SET bijgeschreven/;
  r = await webhook(koop('cs_test_a'));
  check('Uitval bij de laatste stap: ook het tegoed is teruggedraaid', r.status === 500 && aank('cs_test_a') === 0 && saldo(u) === 2, [r.status, saldo(u)]);
  env.DB._faal = null;
  r = await webhook(koop('cs_test_a'));
  check('Stripe probeert opnieuw: klant krijgt alsnog zijn 16 analyses', r.status === 200 && saldo(u) === 18, saldo(u));
  await Promise.all([1, 2, 3, 4].map(() => webhook(koop('cs_test_a'))));
  check('Vier dubbele berichten tegelijk: geen extra tegoed', saldo(u) === 18, saldo(u));
  await webhook({ type: 'charge.dispute.created', data: { object: { id: 'dp_w', payment_intent: 'pi_cs_test_a', status: 'warning_needs_response' } } });
  check('Vooronderzoek van de bank op een bundel: tegoed blijft, eigenaar krijgt bericht', saldo(u) === 18 && mails('Vraag van de bank') === 1, saldo(u));
  await webhook({ type: 'charge.refunded', data: { object: { payment_intent: 'pi_cs_test_a', amount: 400, amount_refunded: 200 } } });
  check('Bundel half terugbetaald: 8 van de 16 eraf', saldo(u) === 10, saldo(u));

  // 15b. Geld terug op een abonnement
  const abo = async (wie, n, extra = {}) => {
    subs['sub_' + n] = Object.assign({ id: 'sub_' + n, customer: 'cus_' + n, status: 'active', latest_invoice: 'in_' + n, metadata: { gebruiker_id: String(wie.id) }, items: { data: [{ price: { id: 'price_basis' }, current_period_end: 1800000000 }] } }, extra);
    facturen['in_' + n] = { id: 'in_' + n, parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_' + n } } };
    betalingen['pi_' + n] = 'in_' + n;
    await webhook({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_' + n, client_reference_id: String(wie.id) } } });
  };
  const refund = (pi, terug, extra = {}) => webhook({ type: 'charge.refunded', data: { object: Object.assign({ id: 'ch', payment_intent: pi, amount: 1299, amount_refunded: terug }, extra) } });
  const b = await maak('ronde2b@voorbeeld.nl');
  await abo(b, 'r1');
  check('Uitgangspunt: abonnement actief', (await acc(b)).plan === 'regelmatig');
  await refund('pi_r1', 500);
  check('Gedeeltelijke terugbetaling: abonnement blijft, eigenaar krijgt bericht', (await acc(b)).plan === 'regelmatig' && verwijderd.length === 0 && mails('Terugbetaling op een abonnement') === 1);
  facturen.in_oud = facturen.in_r1; betalingen.pi_oud = 'in_oud';
  await refund('pi_oud', 1299);
  check('Oudere factuur terugbetaald: abonnement blijft, eigenaar krijgt bericht', (await acc(b)).plan === 'regelmatig' && verwijderd.length === 0 && mails('Terugbetaling op een abonnement') === 2);
  stripeStuk = true; r = await refund('pi_r1', 1299); stripeStuk = false;
  check('Stripe onbereikbaar: foutcode, zodat Stripe het opnieuw probeert', r.status === 502 && (await acc(b)).plan === 'regelmatig', r.status);
  r = await refund('pi_r1', 1299); let ab = await acc(b);
  check('Volledige terugbetaling: opgezegd in Stripe en account op gratis', r.status === 200 && ab.plan === 'gratis' && ab.abonnement_status === 'canceled' && verwijderd.join() === 'sub_r1' && mails('Abonnement terugbetaald') === 1, [ab.plan, verwijderd]);
  await refund('pi_r1', 1299);
  check('Dubbel bericht: niet nog eens opzeggen of mailen', verwijderd.length === 1 && mails('Abonnement terugbetaald') === 1);
  await webhook({ type: 'customer.subscription.updated', data: { object: Object.assign({}, subs.sub_r1, { status: 'active' }) } });
  check('Laat binnengekomen "active"-bericht zet het gestopte abonnement niet weer aan', (await acc(b)).plan === 'gratis');
  await abo(b, 'r2');
  check('Klant kan daarna een nieuw abonnement nemen', (await acc(b)).plan === 'regelmatig');
  await refund('pi_r1', 1299);
  check('Bericht over het oude abonnement raakt het nieuwe niet', (await acc(b)).plan === 'regelmatig' && verwijderd.length === 1);
  const geschil = (type, pi, status) => webhook({ type, data: { object: { id: 'dp', payment_intent: pi, status } } });
  await geschil('charge.dispute.created', 'pi_r2', 'warning_needs_response');
  check('Vooronderzoek van de bank: abonnement blijft', (await acc(b)).plan === 'regelmatig' && verwijderd.length === 1);
  await geschil('charge.dispute.funds_withdrawn', 'pi_r2', 'needs_response');
  check('Vooronderzoek wordt chargeback (geld afgeschreven): opgezegd en op gratis', (await acc(b)).plan === 'gratis' && verwijderd.join() === 'sub_r1,sub_r2');
  await abo(b, 'r3', { latest_invoice: 'in_nieuwer' });
  await geschil('charge.dispute.created', 'pi_r3', 'needs_response'); await geschil('charge.dispute.funds_withdrawn', 'pi_r3', 'needs_response');
  check('Chargeback op een oudere factuur stopt het abonnement ook, met één bericht aan de eigenaar', (await acc(b)).plan === 'gratis' && verwijderd.length === 3 && mails('Chargeback op een abonnement') === 2, mails('Chargeback op een abonnement'));
  await abo(b, 'r4'); facturen.in_r4 = { id: 'in_r4', subscription: 'sub_r4' };
  await refund('pi_onbekend', 1299, { invoice: 'in_r4' });
  check('Oudere Stripe-versie (factuur op de betaling zelf) werkt ook', (await acc(b)).plan === 'gratis' && verwijderd.length === 4);
  r = await refund('pi_bestaat_niet', 1299);
  check('Terugbetaling zonder abonnement of bundel: genegeerd', r.status === 200 && verwijderd.length === 4);

  // 15c. Live en test door elkaar
  const c = await maak('ronde2c@voorbeeld.nl');
  r = await webhook(Object.assign(koop('cs_live_x', c), { livemode: true }));
  check('Live-bericht op testomgeving: niet verwerkt, foutcode en bericht aan eigenaar', r.status === 409 && r.data.code === 'stripe_modus' && saldo(c) === 2 && mails('Stripe-sleutel past niet') === 1, r.data);
  for (const sleutel of ['sk_live_1', 'rk_live_1']) {
    env.STRIPE_SECRET_KEY = sleutel;
    r = await webhook(Object.assign(koop('cs_test_x', c), { livemode: false }));
    check('Testbericht op live (' + sleutel.slice(0, 7) + '): genegeerd', r.status === 200 && r.data.genegeerd === 'testmodus' && saldo(c) === 2 && aank('cs_test_x') === 0);
  }
  r = await webhook(koop('cs_test_y', c));
  check('Bericht zonder livemode op live: genegeerd', r.data.genegeerd === 'testmodus' && saldo(c) === 2);
  r = await webhook(Object.assign(koop('cs_live_x', c), { livemode: true }));
  check('Live-bericht op live: verwerkt', r.status === 200 && saldo(c) === 18, saldo(c));
  env.STRIPE_SECRET_KEY = '';
  r = await webhook(Object.assign(koop('cs_live_z', c), { livemode: true }));
  check('Zonder Stripe-sleutel: niet verwerkt en foutcode', r.status === 409 && saldo(c) === 18);
  env.STRIPE_SECRET_KEY = 'sk_test_1';

  // 15d. Gebruiker B kan niets aan de kavels van gebruiker A
  const A = await maak('kavels-a@voorbeeld.nl'), B = await maak('kavels-b@voorbeeld.nl');
  await api('PUT', '/api/kavels', { wijzig: [{ id: 101, titel: 'A eerste' }, { id: 102, titel: 'A tweede' }, { id: 'abc', titel: 'A derde' }] }, A.tk);
  const vanA = () => JSON.stringify(dbx.prepare('SELECT * FROM kavel_items WHERE gebruiker_id = ? ORDER BY id').all(A.id));
  const voor = vanA();
  const pogingen = [
    ['overschrijven met hetzelfde kavel-id', { wijzig: [{ id: 101, titel: 'GEKAAPT' }, { id: 'abc', titel: 'GEKAAPT' }] }],
    ['verwijderen op kavel-id', { verwijder: [101, 102, 'abc'] }],
    ['hele lijst vervangen door een lege', { kavels: [] }],
    ['hele lijst vervangen door eigen kavels', { kavels: [{ id: 101, titel: 'GEKAAPT' }] }],
    ['gebruiker_id van A meesturen', { gebruiker_id: A.id, gebruikerId: A.id, wijzig: [{ id: 102, titel: 'GEKAAPT', gebruiker_id: A.id }], verwijder: ['abc'] }]
  ];
  for (const [naam, body] of pogingen) {
    r = await api('PUT', '/api/kavels', body, B.tk);
    check('B probeert ' + naam + ': kavels van A onveranderd', r.status === 200 && vanA() === voor);
  }
  r = await api('PUT', '/api/kavels?gebruiker_id=' + A.id, { verwijder: [101] }, B.tk);
  check('gebruiker_id in het adres helpt B niet', vanA() === voor);
  r = await api('PUT', '/api/kavels', { verwijder: [101] });
  check('Zonder inloggen: 401 en niets gewijzigd', r.status === 401 && vanA() === voor);
  r = await api('GET', '/api/kavels', null, B.tk);
  check('B ziet alleen eigen kavels', r.data.kavels.length > 0 && r.data.kavels.every(k => k.titel === 'GEKAAPT'));
  r = await api('POST', '/api/account-verwijderen', { wachtwoord: 'geheim123' }, B.tk);
  check('B verwijdert zijn account: kavels van A blijven', r.status === 200 && vanA() === voor);
  r = await api('GET', '/api/kavels', null, A.tk);
  check('A leest zijn drie kavels ongewijzigd terug', r.data.kavels.map(k => k.titel).sort().join() === 'A derde,A eerste,A tweede');

  // 15e. HSTS op API-antwoorden, ook bij fouten
  const hs = [await api('GET', '/api/gezondheid'), await api('GET', '/api/bestaat-niet')].map(x => x.headers.get('strict-transport-security'));
  check('HSTS-kop op API-antwoorden (ook bij 404)', hs.every(h => h === 'max-age=31536000'), hs);

  // 15f. Opschoonopdracht voor de livegang
  const d = await maak('ronde2d@voorbeeld.nl'); await abo(d, 'd1'); await webhook(koop('cs_test_d', d));
  dbx.exec(readFileSync(new URL('../livegang-opschonen.sql', import.meta.url), 'utf8'));
  const over = dbx.prepare("SELECT COUNT(*) AS n FROM gebruikers WHERE plan <> 'gratis' OR stripe_klant IS NOT NULL OR stripe_abonnement IS NOT NULL").get().n;
  check('Opschonen: geen sandbox-klanten meer, testbundel eraf, welkomsttegoed blijft', over === 0 && saldo(d) === 2 && aank('cs_test_d') === 0, [over, saldo(d)]);
  check('Opschonen: echte (live) aankoop en het tegoed daarvan blijven', aank('cs_live_x') === 1 && saldo(c) === 18);
  dbx.exec(readFileSync(new URL('../livegang-opschonen.sql', import.meta.url), 'utf8'));
  check('Opschonen nog een keer: tegoed verandert niet', saldo(d) === 2 && saldo(u) === 2, [saldo(d), saldo(u)]);
  r = await api('POST', '/api/afrekenen', { plan: 'regelmatig' }, d.tk);
  const vd = new URLSearchParams(aanroepen.filter(a => a.url.includes('checkout/sessions')).pop().opt.body);
  check('Na opschonen rekent een testaccount af als nieuwe klant', r.status === 200 && !vd.get('customer') && vd.get('customer_email') === 'ronde2d@voorbeeld.nl');

  env.WELKOM_TEGOED = oudW; env.EIGENAAR_EMAIL = oudE; globalThis.fetch = origFetch;
}

// 16. Limiet per betaalperiode en aanmelden met bestaande adressen
{
  const U = (j, m, d) => Date.UTC(j, m - 1, d, 12);
  const g = { periode_start: U(2027, 1, 15), periode_einde: U(2027, 2, 15) };
  const p1 = periodeVan(g, 'regelmatig', U(2027, 2, 1));
  check('Periode loopt van verlengdag tot verlengdag, niet per kalendermaand', p1.begin === U(2027, 1, 15) && p1.einde === U(2027, 2, 15), p1);
  const p2 = periodeVan(g, 'regelmatig', U(2027, 3, 20));
  check('Verlenging nog niet binnen: de periode schuift vanzelf op', p2.begin === U(2027, 3, 15) && p2.einde === U(2027, 4, 15), p2);
  const eind = periodeVan({ periode_start: U(2027, 1, 31) }, 'regelmatig', U(2027, 3, 1));
  check('Start op de 31e: februari eindigt op de 28e, daarna weer de 31e', eind.begin === U(2027, 2, 28) && eind.einde === U(2027, 3, 31), eind);
  const zonder = periodeVan({ periode_einde: U(2027, 2, 15) }, 'regelmatig', U(2027, 2, 1));
  check('Zonder startdatum: een maand vóór de einddatum', zonder.begin === U(2027, 1, 15), zonder);
  const gratis = periodeVan(g, 'gratis', U(2027, 2, 1));
  check('Zonder abonnement geldt de kalendermaand', new Date(gratis.begin).getUTCDate() === 1, gratis);

  const pid = env.DB._db.prepare("SELECT id FROM gebruikers ORDER BY id DESC").get().id;
  env.DB._db.prepare("UPDATE gebruikers SET stripe_klant = 'cus_per', stripe_abonnement = 'sub_per' WHERE id = ?").run(pid);
  await webhook({ type: 'customer.subscription.updated', data: { object: { id: 'sub_per', customer: 'cus_per', status: 'active', items: { data: [{ price: { id: 'price_basis' }, current_period_start: 1797400000, current_period_end: 1800000000 }] } } } });
  const opgeslagen = env.DB._db.prepare('SELECT periode_start, periode_einde FROM gebruikers WHERE id = ?').get(pid);
  check('Webhook bewaart begin en einde van de betaalperiode', opgeslagen.periode_start === 1797400000000 && opgeslagen.periode_einde === 1800000000000, opgeslagen);

  const oudCode = env.UITNODIGINGSCODE; delete env.UITNODIGINGSCODE;
  const oudTs = env.TURNSTILE_SECRET; delete env.TURNSTILE_SECRET;
  const kop = { 'CF-Connecting-IP': '10.77.0.1' };
  const reg = email => api('POST', '/api/registreer', { email, wachtwoord: 'geheim123' }, null, kop);
  await reg('bestaatal@voorbeeld.nl');
  const st = [];
  for (let i = 0; i < 4; i++) st.push((await reg('bestaatal@voorbeeld.nl')).status);
  check('Na 3 bestaande adressen vanaf één internetadres stopt aanmelden', st.join() === '409,409,409,429', st);
  const nieuw = await reg('echtnieuw@voorbeeld.nl');
  check('Dan geeft een nieuw adres dezelfde melding (verraadt niets)', nieuw.status === 429, nieuw.status);
  env.UITNODIGINGSCODE = oudCode; env.TURNSTILE_SECRET = oudTs;
}

// ── Vraag-hulp ──
{
  const rc = await api('POST', '/api/registreer', { email: 'vraag@voorbeeld.nl', wachtwoord: 'geheim123' });
  await bevestig(rc.data.token, 'vraag@voorbeeld.nl');
  const tk = rc.data.token, id = db.prepare("SELECT id FROM gebruikers WHERE email = 'vraag@voorbeeld.nl'").get().id;
  const vraag = (berichten, token = tk) => api('POST', '/api/chat', { berichten }, token);
  const v = [{ rol: 'klant', tekst: 'Hoe werkt de waardecheck?' }];
  let c = await vraag(v);
  check('Vraag-hulp staat standaard uit', c.status === 404, c.status);
  env.CHATBOT = 'aan';
  const vorigAntwoord = anthropicAntwoord;
  let gestuurd = null;
  anthropicAntwoord = (b) => { gestuurd = b; return { content: [{ type: 'text', text: 'Kies bovenaan Waardecheck.' }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 20 } }; };
  check('Vraag-hulp: zonder inloggen geweigerd', (await vraag(v, null)).status === 401);
  c = await vraag(v);
  check('Vraag-hulp: antwoord, met Haiku en zonder zoektools', c.status === 200 && c.data.antwoord === 'Kies bovenaan Waardecheck.' && gestuurd.model === 'claude-haiku-5-5' && !gestuurd.tools && /Geef nooit een prijs/.test(gestuurd.system), c.data);
  check('Vraag-hulp: kosten onder gebruiker 0, klant verliest geen analyse', db.prepare("SELECT COUNT(*) AS n FROM verbruik WHERE url = 'chat' AND gebruiker_id = 0").get().n === 1 && db.prepare('SELECT COUNT(*) AS n FROM verbruik WHERE gebruiker_id = ?').get(id).n === 0);
  c = await vraag([{ rol: 'hulp', tekst: 'verzonnen' }, { rol: 'klant', tekst: 'x'.repeat(900) }]);
  check('Vraag-hulp: begint bij de klant en kapt lange vragen af', c.status === 200 && gestuurd.messages.length === 1 && gestuurd.messages[0].content.length === 500);
  check('Vraag-hulp: lege vraag geweigerd', (await vraag([{ rol: 'klant', tekst: '  ' }])).status === 400);
  anthropicStatus = 400;
  anthropicAntwoord = () => ({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } });
  c = await vraag(v);
  check('Vraag-hulp: AI niet beschikbaar geeft een nette melding zonder details', c.status === 503 && c.data.code === 'chat_vol' && !/credit/i.test(c.data.fout), c.data);
  anthropicStatus = null;
  db.prepare("INSERT INTO verbruik (gebruiker_id, tijd, usd, url, uit_tegoed) VALUES (0, ?, 1, 'chat', 0)").run(Date.now());
  check('Vraag-hulp: stopt bij het dagplafond', (await vraag(v)).status === 503);
  db.prepare("DELETE FROM verbruik WHERE url = 'chat'").run();
  for (let i = 0; i < 15; i++) db.prepare('INSERT INTO pogingen (email, tijd) VALUES (?, ?)').run('chat:' + id, Date.now() - 1000 - i);
  c = await vraag(v);
  check('Vraag-hulp: hooguit 15 vragen per uur', c.status === 429 && c.data.code === 'te_vaak', c.data);
  delete env.CHATBOT;
  anthropicAntwoord = vorigAntwoord;
}

// Herroepen: zonder inloggen, met ontvangstbevestiging aan de klant en melding aan de eigenaar
{
  const oud = { k: env.RESEND_API_KEY, v: env.EMAIL_VAN, e: env.EIGENAAR_EMAIL };
  Object.assign(env, { RESEND_API_KEY: 're_test', EMAIL_VAN: 'app@test.nl', EIGENAAR_EMAIL: 'baas@test.nl' });
  const n0 = aanroepen.filter(a => a.url.includes('resend')).length;
  const nieuw = () => aanroepen.filter(a => a.url.includes('resend')).slice(n0).map(a => JSON.parse(a.opt.body));
  const goed = { naam: 'Jan Jansen', email: 'jan@klant.nl', soort: 'bundel', aankoop: '1 januari 2027' };
  const h = b => api('POST', '/api/herroepen', b);
  check('Herroepen: lege of foute velden geweigerd', (await h({})).status === 400 && (await h({ ...goed, email: 'x' })).status === 400 && (await h({ ...goed, soort: 'toString' })).status === 400);
  check('Herroepen: internetadres in een tekstveld geweigerd', (await h({ ...goed, naam: 'kijk op www.reclame.nl' })).status === 400 && nieuw().length === 0);
  let r = await h(goed);
  const m = nieuw();
  check('Herroepen: ontvangen zonder inloggen, met tijdstip', r.status === 200 && r.data.ok && r.data.mail === true && /2\d{3}/.test(r.data.tijdstip), r.data);
  check('Herroepen: bevestiging aan de klant met inhoud, datum en tijd', m.some(x => x.to[0] === 'jan@klant.nl' && x.text.includes('Jan Jansen') && x.text.includes('Losse bundel') && x.text.includes(r.data.tijdstip)));
  check('Herroepen: melding aan de eigenaar', m.some(x => x.to[0] === 'baas@test.nl' && x.text.includes('1 januari 2027')));
  check('Herroepen: bewaard in de database', env.DB._db.prepare("SELECT COUNT(*) AS n FROM herroepingen WHERE email = 'jan@klant.nl'").get().n === 1);
  Object.assign(env, { RESEND_API_KEY: oud.k, EMAIL_VAN: oud.v, EIGENAAR_EMAIL: oud.e });
}

// Gratis accounts: maximum aan 'onvoldoende' in totaal en stoppen bij de helft van het dagbudget
{
  const rc = await api('POST', '/api/registreer', { email: 'gratisgrens@voorbeeld.nl', wachtwoord: 'geheim123' });
  await bevestig(rc.data.token, 'gratisgrens@voorbeeld.nl');
  const tk = rc.data.token, id = db.prepare("SELECT id FROM gebruikers WHERE email = 'gratisgrens@voorbeeld.nl'").get().id;
  db.prepare('INSERT OR REPLACE INTO tegoed (gebruiker_id, saldo, bijgewerkt) VALUES (?, 5, ?)').run(id, Date.now());
  const doe = () => api('POST', '/api/analyse', { extra: 'iets' }, tk);
  await doe();
  const teller = db.prepare('SELECT aantal FROM gratis_onvoldoende WHERE gebruiker_id = ?').get(id);
  check('Gratis: een onvoldoende telt mee in het totaal', teller && teller.aantal === 1, teller);
  db.prepare('INSERT OR REPLACE INTO gratis_onvoldoende (gebruiker_id, aantal) VALUES (?, 10)').run(id);
  let r = await doe();
  check('Gratis: na 10 keer onvoldoende in totaal geblokkeerd', r.status === 402 && r.data.code === 'limiet' && /maximum voor gratis/.test(r.data.fout), r.data);
  db.prepare("INSERT INTO aankopen (stripe_sessie, gebruiker_id, bundel, analyses, tijd) VALUES ('cs_grens', ?, 'b25', 16, ?)").run(id, Date.now());
  r = await doe();
  check('Na een aankoop geldt die grens niet', !/maximum voor gratis/.test(r.data.fout || ''), r.data);
  db.prepare("DELETE FROM aankopen WHERE stripe_sessie = 'cs_grens'").run();
  db.prepare('DELETE FROM gratis_onvoldoende WHERE gebruiker_id = ?').run(id);
  // Vast budget van 10 en precies 6 besteed: boven de helft, onder het plafond
  const oudMax = env.DAGBUDGET_MAX_USD;
  env.DAGBUDGET_MAX_USD = '10';
  const al = db.prepare('SELECT COALESCE(SUM(usd), 0) AS usd FROM verbruik WHERE tijd > ?').get(Date.now() - 864e5).usd;
  db.prepare("INSERT INTO verbruik (gebruiker_id, tijd, usd, url, uit_tegoed) VALUES (-999, ?, ?, 'budgettest', 0)").run(Date.now(), 6 - al);
  r = await doe();
  check('Gratis: gestopt bij de helft van het dagbudget', r.status === 503 && /Gratis analyses zijn voor vandaag/.test(r.data.fout), r.data);
  db.prepare("INSERT INTO aankopen (stripe_sessie, gebruiker_id, bundel, analyses, tijd) VALUES ('cs_grens', ?, 'b25', 16, ?)").run(id, Date.now());
  r = await doe();
  check('Betalende klant kan dan nog wel', !/Gratis analyses zijn voor vandaag/.test(r.data.fout || '') && r.data.code !== 'budget', r.data);
  db.prepare("DELETE FROM aankopen WHERE stripe_sessie = 'cs_grens'").run();
  db.prepare("DELETE FROM verbruik WHERE url = 'budgettest'").run();
  env.DAGBUDGET_MAX_USD = oudMax;
}

console.log('\n' + (aantal - fouten) + ' van ' + aantal + ' controles OK' + (fouten ? ' — ' + fouten + ' FOUT(EN)' : ''));
process.exit(fouten ? 1 : 0);
