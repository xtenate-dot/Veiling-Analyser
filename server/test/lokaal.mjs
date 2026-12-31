// Draait de server lokaal (Node + SQLite) met nagebootste AI-antwoorden, voor tests van de app in servermodus.
// Gebruik: node server/test/lokaal.mjs [poort] [app-herkomst]
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { verwerk } from '../src/index.js';

const poort = Number(process.argv[2] || 8787);
const herkomst = process.argv[3] || 'http://localhost:8080';
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
function stmt(sql, args = []) {
  return {
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; }
  };
}
const env = { DB: { prepare: s => stmt(s), batch: async l => { for (const s of l) await s.run(); } },
  ANTHROPIC_API_KEY: 'sk-ant-lokaal', STRIPE_SECRET_KEY: 'sk_test_lokaal', STRIPE_PRICE_REGELMATIG: 'price_b', STRIPE_PRICE_HANDELAAR: 'price_p', STRIPE_PRICE_BUNDEL_25: 'price_b25', APP_URL: herkomst + '/app.html', APP_ORIGIN: herkomst, WELKOM_TEGOED: '3' };

// Gratis opzet testen: ZONDER_BETALEN=1 en/of UITNODIGINGSCODE=... meegeven
if (process.env.ZONDER_BETALEN) { delete env.STRIPE_SECRET_KEY; delete env.STRIPE_PRICE_REGELMATIG; delete env.STRIPE_PRICE_HANDELAAR; delete env.STRIPE_PRICE_BUNDEL_25; }
if (process.env.UITNODIGINGSCODE) env.UITNODIGINGSCODE = process.env.UITNODIGINGSCODE;
if (process.env.CHATBOT) env.CHATBOT = process.env.CHATBOT;
// MET_EMAIL=1: e-mailcontrole aan; de laatst verstuurde code is op te vragen via /__test/laatste-code
let laatsteCode = null;
if (process.env.MET_EMAIL) { env.RESEND_API_KEY = 're_test'; env.EMAIL_VAN = 'Test <noreply@test.nl>'; }
// EIGENAAR_EMAIL=...: toegang aanvragen aan; de laatste en eerdere mails zijn op te vragen via /__test/mails
if (process.env.EIGENAAR_EMAIL) env.EIGENAAR_EMAIL = process.env.EIGENAAR_EMAIL;
const mails = [];
let fotoInfo = {};
const echteFetch = globalThis.fetch;
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.startsWith('https://api.anthropic.com/')) {
    const b = JSON.parse(opt.body);
    if (b.system.startsWith('Je bent de vraag-hulp')) return new Response(JSON.stringify({ content: [{ type: 'text', text: 'Kies bovenaan <b>Waardecheck</b>.' }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 20 } }), { status: 200 });
    // Foto's: hoeveel afbeeldingen zijn er echt aan de AI doorgegeven? (op te vragen via /__test/foto-info)
    const beelden = JSON.stringify(b.messages || []).match(/"type":"image"/g);
    if (!b.system.startsWith('Je leest veilingkavels')) fotoInfo.staat = (JSON.stringify(b.messages || []).match(/Staat volgens [a-z ]+: [a-z]+/) || [null])[0];
    if (b.system.startsWith('Je leest veilingkavels')) fotoInfo = { beelden: beelden ? beelden.length : 0, aanvragen: (fotoInfo.aanvragen || 0) + 1, staat: null };
    const tekst = b.system.startsWith('Je leest veilingkavels')
      ? { gevonden: true, titel: 'Bosch boormachine GSB 18V', veilinghuis: 'Testveiling', kavelnummer: '88', product: { merk: 'Bosch', model: 'GSB 18V-21', zoekterm: 'Bosch GSB 18V' }, staat: 'gebruikt', huidig_bod: 40, aantal_biedingen: 3, sluit: 'vr 31 okt 19:00', sluit_iso: '2099-10-31T19:00:00+01:00', kosten: { opgeld_pct: 17, vaste_kosten: null, btw_pct: 21, btw_regeling: 'volledig', bron: '17% opgeld' }, foto: fotoInfo.beelden ? { herkend: 'Bosch boormachine op de foto', gebreken: ['kras op de behuizing'] } : undefined }
      : { productnaam: 'Bosch GSB 18V-21', nieuwprijs: 129, tweedehands: [{ platform: 'Marktplaats', titel: 'Bosch GSB 18V-21 accuboor', prijs: 85, soort: 'vraagprijs', url: 'https://www.marktplaats.nl/v/x/m1-bosch' }, { platform: 'Marktplaats', titel: 'Bosch GSB 18V-21 klopboor', prijs: 80, soort: 'vraagprijs', url: 'https://www.marktplaats.nl/v/x/m2-bosch' }, { platform: 'Marktplaats', titel: 'Bosch GSB 18V-21 los', prijs: 75, soort: 'vraagprijs', url: 'https://www.marktplaats.nl/v/x/m3-bosch' }], marktplaats: { laag: 65, gemiddeld: 80, hoog: 95, vertrouwen: 'middel' }, toelichting: 'test' };
    const bronnen = b.system.startsWith('Je leest veilingkavels') ? [] : [1, 2, 3].map(i => ({ type: 'web_search_result', url: 'https://www.marktplaats.nl/v/x/m' + i + '-bosch', title: 'Bosch ' + i, encrypted_content: 'x' }));
    return new Response(JSON.stringify({ content: (bronnen.length ? [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'bosch' } }, { type: 'web_search_tool_result', tool_use_id: 's1', content: bronnen }] : []).concat([{ type: 'text', text: JSON.stringify(tekst) }]), stop_reason: 'end_turn', usage: { input_tokens: 9000, output_tokens: 500 } }), { status: 200 });
  }
  if (url.startsWith('https://api.resend.com/')) { mails.push(JSON.parse(opt.body)); laatsteCode = (JSON.parse(opt.body).subject.match(/^(\d{6})/) || [])[1] || null; return new Response('{"id":"e"}', { status: 200 }); }
  if (url.startsWith('https://www.testveiling.nl/')) return new Response('<html><title>Kavel 88</title><body>' + '<p>Bosch boormachine GSB 18V, gebruikt, met accu. </p>'.repeat(20) + '</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
  return echteFetch(url, opt);
};

http.createServer(async (req, res) => {
  const delen = [];
  for await (const d of req) delen.push(d);
  const body = Buffer.concat(delen);
  if (req.url === '/__test/foto-info') { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(fotoInfo)); return; }
  if (req.url === '/__test/mails') { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(mails)); return; }
  if (req.url === '/__test/laatste-code') { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify({ code: laatsteCode })); return; }
  const r = await verwerk(new Request('http://localhost:' + poort + req.url, { method: req.method, headers: req.headers, body: body.length ? body : undefined }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(poort, () => console.log('Server lokaal op http://localhost:' + poort));
