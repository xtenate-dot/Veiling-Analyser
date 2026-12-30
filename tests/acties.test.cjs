// Vaste controle: geen code in de HTML, en elke genoemde actie bestaat en roept een bestaande functie aan.
const fs = require('fs'), path = require('path'), assert = require('assert');
const basis = path.join(__dirname, '..');
const lees = n => fs.readFileSync(path.join(basis, n), 'utf8');
const bronnen = fs.readdirSync(basis).filter(n => /\.(js|html)$/.test(n) && n !== 'acties.js');
const acties = lees('acties.js');
const lijst = [...acties.matchAll(/^    (\w+): function/gm)].map(m => m[1]);
let n = 0; const t = (naam, fn) => { fn(); n++; };

t('geen inline handlers of scripts in app en juridische pagina\'s', () => {
  for (const b of bronnen) {
    const s = lees(b);
    assert.ok(!/[\s"'<]on[a-z]{4,}=\\?["']/.test(s), b + ' bevat een inline handler');
    if (b.endsWith('.html')) assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(s), b + ' bevat een inline script');
  }
});
t('elke actie in de HTML staat in de lijst', () => {
  const gebruikt = new Set();
  for (const b of bronnen) for (const m of lees(b).matchAll(/data-(?:klik|wijzig|invoer|enter|verstuur)=\\?"([^"\\]*)/g)) {
    if (/^\w+$/.test(m[1])) gebruikt.add(m[1]);
    else for (const x of m[1].matchAll(/[?:] *\\'(\w+)\\'/g)) gebruikt.add(x[1]);
  }
  gebruikt.add('wisselKavelMelding'); gebruikt.add('meldingenScherm');
  assert.ok(gebruikt.size > 60, 'te weinig acties gevonden: ' + gebruikt.size);
  assert.deepStrictEqual([...gebruikt].filter(x => !lijst.includes(x)), []);
  assert.deepStrictEqual(lijst.filter(x => !gebruikt.has(x)), [], 'ongebruikte acties');
});
t('elke functie die een actie aanroept bestaat', () => {
  const alles = bronnen.map(lees).join('\n');
  const eigen = ['function', 'if', 'kavel', 'A', 'voerUit', 'kIdx', 'Number', 'naarOverzicht', 'preventDefault', 'getAttribute', 'replace'];
  const aanroepen = [...acties.split('var ACTIES = {')[1].split('\n  };')[0].matchAll(/(?<![.\w])(\w+)\(/g)].map(m => m[1]).filter(x => !eigen.includes(x));
  assert.deepStrictEqual([...new Set(aanroepen)].filter(f => !new RegExp('function ' + f + '\\b|\\b' + f + ' *= *function').test(alles)), []);
});
console.log(n + ' tests ok');
