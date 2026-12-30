// Kopieert de app (HTML, CSS, JS, iconen) naar server/public, zodat de Worker hem zelf serveert.
// Draait automatisch bij elke `wrangler deploy` (zie [build] in wrangler.toml).
import { cpSync, mkdirSync, rmSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const server = dirname(fileURLToPath(import.meta.url));
const bron = join(server, '..');
const doel = join(server, 'public');
// Alleen deze bestanden horen bij de app; README, SETUP, tests en de servercode gaan niet online
const TOEGESTAAN = /\.(html|css|js|json|png|svg|ico|webp|txt)$/i;
const NIET = new Set(['package.json', 'package-lock.json']);

rmSync(doel, { recursive: true, force: true });
mkdirSync(doel, { recursive: true });
let n = 0;
for (const naam of readdirSync(bron)) {
  const pad = join(bron, naam);
  if (statSync(pad).isFile() && TOEGESTAAN.test(naam) && !NIET.has(naam) && !naam.startsWith('.')) { cpSync(pad, join(doel, naam)); n++; }
}
cpSync(join(bron, 'icons'), join(doel, 'icons'), { recursive: true });
cpSync(join(bron, 'fonts'), join(doel, 'fonts'), { recursive: true });
// De website (homepagina, prijzen, veilinggids, verhalen, Engels) komt in de hoofdmap; de app blijft op /app
await import(new URL('../site/maak.mjs', import.meta.url));
cpSync(join(bron, 'site', 'www'), doel, { recursive: true });
mkdirSync(join(doel, 'site'), { recursive: true });
cpSync(join(bron, 'site', 'site.css'), join(doel, 'site', 'site.css'));
// Cloudflare Web Analytics (zonder cookies) op elke pagina; de token is openbaar
const BEACON = '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token": "a3f95845f27b4fa1ad6517cf1f687185"}\'></script>';
const htmlBestanden = dir => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? htmlBestanden(p) : /\.html$/.test(n) ? [p] : []; });
for (const f of htmlBestanden(doel)) {
  const t = readFileSync(f, 'utf8');
  if (!t.includes('cloudflareinsights') && t.includes('</body>')) writeFileSync(f, t.replace('</body>', BEACON + '\n</body>'));
}
// Beveiligingskoppen voor alle pagina's
writeFileSync(join(doel, '_headers'), [
  '/*',
  // Browser gebruikt een jaar lang alleen https. Bewust zonder includeSubDomains en preload: die zijn lastig terug te draaien.
  '  Strict-Transport-Security: max-age=31536000',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: no-referrer',
  '  X-Frame-Options: DENY',
  '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
  // Alleen code en verbindingen van bekende plekken: de eigen site, Turnstile (botcontrole) en Web Analytics.
  // Op dit adres draait de app altijd met server: Anthropic en de RDW worden door de server aangeroepen en
  // Google Sheets staat uit, dus de browser hoeft daar niet heen. Code in de HTML zelf wordt geweigerd;
  // knoppen werken via acties.js. Alleen inline opmaak (style) is nog toegestaan.
  "  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; frame-src https://challenges.cloudflare.com; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  '/sw.js',
  '  Cache-Control: no-cache',
  ''
].join('\n'));
console.log('App gekopieerd naar server/public: ' + n + ' bestanden + iconen');
