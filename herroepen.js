// Herroepen in twee stappen: invullen, daarna uitdrukkelijk bevestigen
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var velden = ['naam', 'email', 'soort', 'aankoop'];
  var gegevens = function () {
    var g = {};
    velden.forEach(function (v) { g[v] = $('h-' + v).value.trim(); });
    return g;
  };
  var fout = function (t) { $('h-fout').textContent = t || ''; $('h-fout').style.display = t ? 'block' : 'none'; };
  var stap = function (id) { ['h-form', 'h-controle', 'h-klaar'].forEach(function (x) { $(x).hidden = x !== id; }); };

  $('h-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var g = gegevens();
    if (!g.naam || !g.soort || !g.aankoop || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g.email)) return fout('Vul alle velden in, met een geldig e-mailadres.');
    fout('');
    $('h-samenvatting').textContent = 'Naam: ' + g.naam + '\nE-mailadres: ' + g.email + '\nWat: ' + $('h-soort').selectedOptions[0].text + '\nAankoop: ' + g.aankoop;
    stap('h-controle');
  });
  $('h-terug').addEventListener('click', function () { fout(''); stap('h-form'); });
  $('h-bevestig').addEventListener('click', async function () {
    var knop = $('h-bevestig'), g = gegevens();
    knop.disabled = true;
    fout('');
    try {
      var basis = (window.VA_CONFIG && window.VA_CONFIG.api) || '';
      var r = await fetch(basis + '/api/herroepen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(g) });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(j.fout || 'Versturen is niet gelukt. Mail je herroeping naar info@veilinganalyser.nl.');
      $('h-klaar').textContent = 'Je herroeping is ontvangen op ' + j.tijdstip + '.\n' +
        (j.mail ? 'De bevestiging is naar ' + g.email + ' gestuurd.' : 'De bevestigingsmail kon niet worden verstuurd. Bewaar deze pagina (schermafdruk); we sturen de bevestiging na.') +
        '\n\n' + $('h-samenvatting').textContent;
      stap('h-klaar');
    } catch (e) {
      fout(e.message === 'Failed to fetch' ? 'Geen verbinding. Probeer het opnieuw of mail info@veilinganalyser.nl.' : e.message);
    }
    knop.disabled = false;
  });
})();
