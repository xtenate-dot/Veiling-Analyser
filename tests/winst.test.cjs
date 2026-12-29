// Tests voor de uitgebreide winstberekening (verzending, reparatie, platformkosten) zonder netwerk
const assert = require('assert');
globalThis.global = globalThis;
require('../kern.js');
const K = globalThis.VAKern;
let n = 0; const t = (naam, f) => { f(); n++; console.log('ok -', naam); };
const T = { opgeld: 0.18, btw: 0.21, vast: 2.5, regeling: 'volledig' };

t('verkoopkosten: overig + verzending + reparatie + percentage van de verkoopprijs', () => {
  assert.strictEqual(K.verkoopKostenTotaal(600, { vast: 5, verzend: 15, reparatie: 20, platform: 0.1 }), 5 + 15 + 20 + 60);
});
t('verkoopkosten: ongeldige, negatieve of ontbrekende waarden tellen als 0', () => {
  assert.strictEqual(K.verkoopKostenTotaal(600, null), 0);
  assert.strictEqual(K.verkoopKostenTotaal(600, { vast: -5, verzend: NaN, reparatie: 'x', platform: -1 }), 0);
  assert.strictEqual(K.verkoopKostenTotaal(null, { platform: 0.1, verzend: 10 }), 10);
});
t('platformkosten worden begrensd op 50%', () => {
  assert.strictEqual(K.verkoopKostenTotaal(100, { platform: 0.9 }), 50);
});
t('maximaal bod houdt na ALLE kosten precies de gewenste nettowinst over, en €1 meer niet meer', () => {
  const gem = 600, doel = 0.2, v = { vast: 5, verzend: 15, reparatie: 20, platform: 0.1 };
  const vk = K.verkoopKostenTotaal(gem, v);
  const max = Math.floor(K.bodVoorTotaal(gem * (1 - doel) - vk, T));
  const winst = (bod) => gem - K.berekenKosten(bod, T).totaal - vk;
  assert.ok(winst(max) >= gem * doel - 1e-9, 'winst bij max ' + winst(max));
  assert.ok(winst(max + 1) < gem * doel, 'winst bij max+1 ' + winst(max + 1));
});
t('meer kosten geven nooit een hoger maximaal bod', () => {
  let vorig = Infinity;
  [0, 10, 30, 80, 200].forEach((verzend) => {
    const max = K.bodVoorTotaal(600 * 0.8 - K.verkoopKostenTotaal(600, { verzend }), T);
    assert.ok(max <= vorig); vorig = max;
  });
});
t('als de kosten de opbrengst overtreffen is het maximale bod 0, nooit negatief', () => {
  assert.strictEqual(K.bodVoorTotaal(100 * 0.8 - K.verkoopKostenTotaal(100, { reparatie: 500 }), T), 0);
});
t('niet getest of werking onbekend geeft een waarschuwing, maar telt niet als defect', () => {
  for (const x of ['Ongetest', 'ongeteste boormachine', 'Niet getest', 'niet op werking getest', 'Werking onbekend', 'niet kunnen testen']) {
    assert.ok(K.ongetestWaarschuwing({ titel: x }, ''), x);
    assert.strictEqual(K.defectWoord(x), null, x);
  }
  for (const x of ['Getest en werkend', 'volledig getest', 'niet gebruikt']) assert.strictEqual(K.ongetestWaarschuwing({ titel: x }, ''), null, x);
  assert.ok(K.ongetestWaarschuwing(null, 'ongetest'));
  assert.ok(K.ongetestWaarschuwing({ staat_toelichting: 'niet getest' }, ''));
});
console.log(n + ' tests ok');
