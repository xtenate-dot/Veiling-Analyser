// Snelle waardecheck: foto van een artikel, direct de tweedehands waarde. Geen link, bod of opgeld.
// Zelfde analyse en server als bij een kavel; het resultaat komt pas in Mijn kavels als je een veilingbod laat berekenen.
var wFotos = [], wRij = Promise.resolve(), wInLaden = 0, wBezig = false, wStaat = 'werkt';
var wCheck = null; // { wie, k, res, kavelId }
var W_SLEUTEL = 'va_waarde';
var W_STAAT_TXT = { werkt: 'werkt', defect: 'defect of beschadigd', onbekend: 'werking onbekend' };

function wEl(id) { return document.getElementById(id); }
function kiesModus(m) {
  wEl('kavel-deel').style.display = m === 'kavel' ? '' : 'none';
  wEl('waarde-deel').style.display = m === 'waarde' ? '' : 'none';
  ['kavel', 'waarde'].forEach(function(x) {
    var b = wEl('modus-' + x); b.classList.toggle('active', x === m); b.setAttribute('aria-pressed', x === m ? 'true' : 'false');
  });
  markeerModus();
  if (m === 'waarde') wHerstel();
}
// Kavel analyseren en Waardecheck delen één scherm: licht in het menu op wat er echt openstaat
function markeerModus() {
  var waarde = wEl('waarde-deel').style.display !== 'none', hier = huidigeTab === 'analyse';
  var a = document.querySelector('.nav-item[data-tab="analyse"]'), b = wEl('nav-waarde');
  if (a) a.classList.toggle('active', hier && !waarde);
  if (b) b.classList.toggle('active', hier && waarde);
}
function openWaardecheck() { switchTab('analyse'); kiesModus('waarde'); }
function wKiesStaat(s) {
  wStaat = W_STAAT_TXT[s] ? s : 'werkt';
  Object.keys(W_STAAT_TXT).forEach(function(x) { var b = wEl('w-staat-' + x); b.classList.toggle('active', x === wStaat); b.setAttribute('aria-pressed', x === wStaat ? 'true' : 'false'); });
}
function wLeesFotos(files) {
  var alle = Array.from(files).filter(function(f) { return f.type.startsWith('image/'); });
  if (files.length && !alle.length) { toast('Dit is geen foto. Kies een afbeelding (JPEG of PNG).', null, true); return; }
  var ruimte = Math.max(0, K.MAX_FOTOS - wFotos.length - wInLaden);
  if (alle.length > ruimte) toast('Je kunt hooguit ' + K.MAX_FOTOS + ' foto\'s gebruiken.' + (ruimte ? ' De eerste ' + ruimte + ' zijn toegevoegd.' : ''), null, true);
  alle.slice(0, ruimte).forEach(function(f) {
    wInLaden++;
    wRij = wRij.then(function() {
      return new Promise(function(klaar) {
        var mislukt = function() { wInLaden--; toast('Een foto kon niet worden gelezen. Gebruik JPEG of PNG.', null, true); klaar(); };
        var r = new FileReader();
        r.onerror = mislukt;
        r.onload = function(e) {
          verkleinFoto({ base64: e.target.result.split(',')[1], mediaType: f.type }).then(function(klein) {
            if (!klein) { mislukt(); return; }
            wInLaden--;
            wFotos.push({ id: Date.now() + Math.random(), media_type: klein.media_type, data: klein.data });
            wToonFotos(); klaar();
          }, mislukt);
        };
        try { r.readAsDataURL(f); } catch (e) { mislukt(); }
      });
    });
  });
}
function wToonFotos() {
  var box = wEl('w-previews'); box.innerHTML = '';
  wFotos.forEach(function(f) {
    var d = document.createElement('div'); d.className = 'prev';
    var img = document.createElement('img'); img.src = 'data:' + f.media_type + ';base64,' + f.data; img.alt = '';
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'prev-del'; btn.textContent = '×';
    btn.setAttribute('aria-label', 'Foto verwijderen');
    btn.onclick = function() { wFotos = wFotos.filter(function(x) { return x.id !== f.id; }); wToonFotos(); };
    d.appendChild(img); d.appendChild(btn); box.appendChild(d);
  });
}
function wFase(f) {
  wEl('w-form').style.display = f === 'invoer' ? 'block' : 'none';
  wEl('w-bezig').style.display = f === 'bezig' ? 'block' : 'none';
  wEl('w-resultaat').style.display = f === 'resultaat' ? 'block' : 'none';
}

async function waardecheck() {
  if (wBezig) return; // niet twee keer versturen: elke check kost tegoed
  wBezig = true;
  try {
    if (wInLaden > 0) { toast('Even wachten, de foto\'s worden nog klaargezet…'); await wRij; }
    wEl('w-err').style.display = 'none';
    if (!wFotos.length) { toonMsg('w-err', 'Maak eerst minstens één foto van het artikel.'); return; }
    if (serverModus() && !account) { vraagInloggen(); return; }
    if (!serverModus() && !getApiKey()) { toonMsg('w-err', 'Voer eerst je API-sleutel in (bovenaan de pagina).'); return; }
    var naam = wEl('w-naam').value.trim();
    wFase('bezig');
    var res = await voerAnalyseUit({ url: '', extra: naam, staat: wStaat, fotos: wFotos.map(function(f) { return { media_type: f.media_type, data: f.data }; }), hergebruik: true });
    if (res.verbruik) toonVerbruik(res.verbruik);
    if (!serverModus() && typeof res.usd === 'number') { telApiKosten(res.usd); delete res.usd; }
    var prijzen = res.prijzen || {}, pagina = res.pagina || null;
    var k = {
      id: 'w' + Date.now(), titel: prijzen.productnaam || res.product || naam || 'Onbekend artikel', staat: wStaat,
      prijzen: prijzen, pagina: pagina, herkenning: res.herkenning || null, waarschuwingen: res.waarschuwingen || [],
      zoekterm: (pagina && pagina.zoekterm) || null, tegoed_terug: !!res.tegoed_terug
    };
    wCheck = { wie: wWie(), k: k, res: res, kavelId: null };
    maakThumb('data:' + wFotos[0].media_type + ';base64,' + wFotos[0].data, function(t) { if (wCheck && wCheck.k === k) { k.thumb = t; wBewaar(); } });
    wBewaar();
    wToonResultaat();
    if (huidigeTab !== 'analyse') toast('Waardecheck klaar', { label: 'Bekijk', fn: function() { switchTab('analyse'); kiesModus('waarde'); } });
  } catch (e) {
    console.error('Waardecheck fout:', e);
    wFase('invoer');
    toonFout('w-err', e);
    if (e.status === 402) setTimeout(toonAccount, 400);
    if (e.code === 'niet_geverifieerd') setTimeout(function() { vraagCode(); }, 300);
  } finally { wBezig = false; }
}

// Het laatste resultaat blijft bij herladen staan (alleen in dit tabblad van de browser, en alleen voor hetzelfde account)
function wWie() { return (typeof account !== 'undefined' && account && account.email) || ''; }
function wBewaar() { try { sessionStorage.setItem(W_SLEUTEL, JSON.stringify(wCheck)); } catch (e) {} }
function wHerstel() {
  if (wBezig) return;
  if (!wCheck) { try { wCheck = JSON.parse(sessionStorage.getItem(W_SLEUTEL) || 'null'); } catch (e) { wCheck = null; } }
  if (wCheck && wCheck.wie !== wWie()) wWis();
  if (wCheck) wToonResultaat(); else wFase('invoer');
}
function wWis() {
  wCheck = null; wFotos = []; wKiesStaat('werkt');
  try { sessionStorage.removeItem(W_SLEUTEL); } catch (e) {}
  wEl('w-naam').value = ''; wEl('w-previews').innerHTML = ''; wEl('w-resultaat').innerHTML = ''; wEl('w-err').style.display = 'none';
  wFase('invoer');
}
// Zelfde foto's houden, alleen de naam verbeteren
function wAanpassen() {
  if (!wCheck) return;
  wEl('w-naam').value = (wCheck.k.herkenning && wCheck.k.herkenning.naam) || wCheck.k.titel;
  wKiesStaat(wCheck.k.staat);
  wFase('invoer');
  if (!wFotos.length) toast('Maak opnieuw een foto en check daarna nog een keer.');
  wEl('w-naam').focus();
}
function wBevestig() {
  if (!wCheck || !wCheck.k.herkenning) return;
  wCheck.k.herkenning.zekerheid = 'bevestigd';
  wCheck.res.herkenning = wCheck.k.herkenning;
  wBewaar(); wToonResultaat(); toast('Herkenning bevestigd');
}

// Teksten uit de analyse spreken over een kavel; hier gaat het om jouw artikel
function wTekst(t) { return String(t || '').replace(/\bDit kavel\b/g, 'Dit artikel').replace(/\bhet kavel\b/g, 'het artikel').replace(/\bkavel is\b/g, 'artikel is'); }

// De waarde die we durven tonen: niet bij onvoldoende bewijs of een partij
function wWaarde(k) { return partijOnbetrouwbaar(k) ? null : verkoopprijsVan(k); }

function wToonResultaat() {
  var k = wCheck.k, pr = k.prijzen || {}, mp = pr.marktplaats || null, pg = k.pagina || {}, hk = k.herkenning;
  var waarde = wWaarde(k), bet = pr.betrouwbaarheid || null;
  var onv = waarderingOnvoldoende(k);
  var conf = onv ? { cls: 'neg', label: 'Onvoldoende' } : vertrouwenInfo(bet ? bet.niveau : mp && mp.vertrouwen);
  var h = '<div class="res-bar"><span></span><div class="grp"><button class="btn btn-primary btn-sm" data-klik="wNieuw">' + ic('plus') + 'Nieuwe waardecheck</button></div></div>';

  h += '<div class="card w-hero"><div class="kpi-l">Verwachte tweedehands waarde' + (partijOnbetrouwbaar(k) ? '' : ' (particuliere verkoop)') + '</div>';
  h += '<div class="w-waarde">' + (waarde ? fmt(waarde) : 'Onvoldoende') + '</div>';
  if (waarde && mp && mp.laag && mp.hoog > mp.laag) h += '<div class="w-bereik">meestal ' + fmt(mp.laag) + ' tot ' + fmt(mp.hoog) + '</div>';
  h += '<h2>' + esc(k.titel) + '</h2>';
  h += '<p class="hero-meta">Staat volgens jou: ' + W_STAAT_TXT[k.staat] + '</p>';
  if (!waarde) h += '<p class="uitleg">' + (partijOnbetrouwbaar(k) ? 'Dit lijken meerdere stuks. Fotografeer één artikel en check opnieuw.' : esc(wTekst((bet && bet.reden) || 'Er is te weinig vergelijkbaar materiaal gevonden.')) + ' We noemen liever geen bedrag dan een verkeerd bedrag.') + '</p>';
  else {
    h += '<p><span class="conf ' + conf.cls + '"><i></i>Betrouwbaarheid ' + conf.label.toLowerCase() + '</span></p>';
    h += '<p class="help">' + (pr.live ? 'Gebaseerd op advertenties ' + prijsDatumTxt(pr) + '. Dat zijn vooral vraagprijzen; wat er echt betaald wordt ligt vaak lager.' : 'Schatting zonder live advertenties. Controleer de prijs zelf.') + '</p>';
    h += '<button class="btn btn-primary btn-lg btn-block" data-klik="wNaarBod">' + ic('tag') + 'Bereken maximaal veilingbod</button>';
  }
  if (k.tegoed_terug) h += '<p class="help">Deze check is niet van je tegoed afgegaan.</p>';
  h += '</div>';

  var letop = [];
  if (k.staat === 'onbekend') letop.push('Je weet niet of het werkt. De waarde gaat daar niet vanzelf van omlaag: een defect exemplaar brengt minder op.');
  (k.waarschuwingen || []).forEach(function(w) { if (w.indexOf('van je tegoed') === -1) letop.push(wTekst(w)); });
  if (letop.length) h += '<div class="card"><div class="card-h"><h2>Let op</h2></div><ul class="attn">' + letop.map(function(w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>';

  if (hk) {
    var zeker = hk.zekerheid === 'zeker' || hk.zekerheid === 'bevestigd';
    var lbl = { zeker: 'Zeker herkend', bevestigd: 'Door jou bevestigd', onzeker: 'Controleer dit product', onvoldoende: 'Niet herkend' }[hk.zekerheid] || 'Controleer dit product';
    h += '<div class="card"><div class="card-h"><h2>Herkend artikel</h2><span class="conf ' + (zeker ? 'pos' : hk.zekerheid === 'onzeker' ? 'warn' : 'neg') + '"><i></i>' + lbl + '</span></div>';
    h += '<p style="margin:0 0 8px"><b>' + esc(hk.naam || k.titel) + '</b></p>';
    if (pg.foto && pg.foto.gebreken && pg.foto.gebreken.length) h += '<p class="help" style="margin:0 0 6px">Gezien op je foto\'s:</p><ul class="attn">' + pg.foto.gebreken.map(function(g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul>';
    h += '<div class="kc-actions">' + (zeker ? '' : '<button class="btn btn-secondary btn-sm" data-klik="wBevestig">Dit klopt</button>') + '<button class="btn btn-secondary btn-sm" data-klik="wAanpassen">Naam aanpassen en opnieuw checken</button></div>';
    h += '<p class="help" style="margin-top:8px">' + FOTO_GRENS + '</p></div>';
  }

  var ads = pr.tweedehands || [];
  if (pr.nieuwprijs || ads.length) {
    h += '<div class="card"><div class="card-h"><h2>Vergelijkingsmateriaal</h2></div>';
    if (pr.nieuwprijs) h += '<p style="margin:0 0 10px">Nieuwprijs: <b>' + fmt(pr.nieuwprijs) + '</b>' + (pr.nieuwprijs_url ? ' &middot; ' + bronLink(pr.nieuwprijs_url, pr.nieuwprijs_bron || domeinVan(pr.nieuwprijs_url), pr.live ? pr.nieuwprijs_bevestigd : undefined) : '') + '</p>';
    if (ads.length) {
      h += '<table class="ctable adv"><tbody>';
      ads.forEach(function(x) {
        var zoekp = x.link_soort === 'zoekpagina';
        h += '<tr><td>' + bronLink(x.url, zoekp ? 'Bekijk resultaten op ' + (x.platform || 'de site') : (x.titel || x.platform || 'Advertentie'), pr.live ? x.bevestigd : undefined) +
          '<small>' + esc([x.platform, x.soort === 'verkocht' ? (x.verkocht_onbevestigd ? 'verkocht (niet bevestigd)' : 'verkocht') : 'vraagprijs', x.staat].filter(Boolean).join(' · ')) +
          (x.past === false ? '<br><span class="neg-tekst">Telt niet mee: ' + esc(wTekst(x.afkeur_detail || x.afkeur)) + '</span>' : '') + '</small></td><td>' + advPrijs(x) + '</td></tr>';
      });
      h += '</tbody></table>';
    }
    var zl = K.marktplaatsLinks(k.zoekterm || pr.productnaam || k.titel);
    if (zl) h += '<div class="zelf-kijken"><span>Zelf kijken:</span><a class="btn btn-secondary btn-sm" href="' + esc(zl.marktplaats) + '" target="_blank" rel="noopener">' + ic('external') + 'Marktplaats</a><a class="btn btn-secondary btn-sm" href="' + esc(zl.tweedehands) + '" target="_blank" rel="noopener">' + ic('external') + '2dehands</a></div>';
    h += '</div>';
  }
  if (serverModus() && account) h += '<div class="feedback-rij"><button type="button" class="linkje" data-klik="wFeedback">' + ic('flag') + 'Klopt de prijs of herkenning niet?</button></div>';
  wEl('w-resultaat').innerHTML = h;
  wFase('resultaat');
}

// Zet de gevonden waarde in een kavel en opent de kosten: alleen veilinghuis, opgeld en btw kiezen. Kost geen tegoed.
function wNaarBod() {
  if (!wCheck || !wWaarde(wCheck.k)) return;
  if (faseNu === 'bezig') { toast('Er loopt nog een kavelanalyse. Probeer het daarna opnieuw.'); return; }
  var i = wCheck.kavelId != null ? kIdx(wCheck.kavelId) : -1;
  if (i < 0) {
    var tarief = tariefKopie(getVeilingCfg().standaard, 'Onbekend', 'standaard');
    // Bij een foto bestaan er geen bod, biedingen, sluiting of veilinghuis: wat de AI daar eventueel invulde gaat niet mee
    var pg = wCheck.res.pagina ? Object.assign({}, wCheck.res.pagina, { huidig_bod: null, openingsbod: null, aantal_biedingen: null, sluit: null, sluit_iso: null, veilinghuis: '', veiling_naam: '', kavelnummer: '', locatie: '', kosten: null }) : null;
    var k = bouwKavel(Object.assign({}, wCheck.res, { pagina: pg }), { url: '', bod: null, bodType: 'ander', aantal: null, verkoopkosten: null, tarief: tarief, leesKosten: false });
    if (wCheck.k.thumb) k.thumb = wCheck.k.thumb;
    wCheck.kavelId = k.id; wBewaar();
    slaKavelsOp(); updateBadge();
    i = kavels.indexOf(k);
  }
  kiesModus('kavel');
  toonAnalyseResultaat(kavels[i]);
  pasTariefAan(i);
}

document.getElementById('w-foto-input').addEventListener('change', function(e) { wLeesFotos(e.target.files); e.target.value = ''; });
(function() {
  var z = document.getElementById('w-zone');
  z.addEventListener('dragover', function(e) { e.preventDefault(); z.classList.add('drag'); });
  z.addEventListener('dragleave', function() { z.classList.remove('drag'); });
  z.addEventListener('drop', function(e) { e.preventDefault(); z.classList.remove('drag'); wLeesFotos(e.dataTransfer.files); });
})();
