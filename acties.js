// Koppelt knoppen en velden aan functies. Er staat geen code in de HTML: een element noemt alleen
// een actie uit onderstaande lijst (data-klik, data-wijzig, data-invoer, data-enter, data-verstuur),
// met zo nodig waarden in data-a en data-b. Daardoor kan het beveiligingsbeleid (CSP) alle
// inline code weigeren. Een naam die niet in de lijst staat doet niets.
(function() {
  var kavel = function(el) { return kIdx(el.getAttribute('data-a')); };
  var A = function(el) { return el.getAttribute('data-a'); };
  var naarOverzicht = function() { switchTab('overzicht'); };

  var ACTIES = {
    // Navigatie en algemeen
    tab: function(el) { switchTab(A(el)); },
    filterTab: function(el) { actieveFilter = A(el); naarOverzicht(); },
    nieuwKavel: function() { nieuwKavel(); },
    openWaardecheck: function() { openWaardecheck(); },
    openChat: function() { openChat(); },
    chatStuur: function() { chatStuur(); },
    openDetail: function(el) { openDetail(Number(A(el))); },
    beheerVeilingen: function() { beheerVeilingen(); },
    toonAccount: function() { toonAccount(); },
    synchronisatie: function() { setSheetsUrl(); },
    apiSleutelWissen: function() { resetApiKey(); },
    apiSleutelOpslaan: function() { slaApiKeyOp(); },
    thema: function() { toggleTheme(); },
    installeer: function() { installeer(); },
    installWeg: function() { installWeg(); },
    bladwijzerUitleg: function(el, e) { e.preventDefault(); toast('Sleep de knop naar je bladwijzerbalk.'); },

    // Account
    inloggen: function(el) { vraagInloggen(A(el)); },
    inlogVerstuur: function(el) { inlogVerstuur(A(el)); },
    vraagToegang: function() { vraagToegang(); },
    toegangVerstuur: function() { toegangVerstuur(); },
    vraagCode: function() { vraagCode(); },
    codeInvoer: function(el) { el.value = el.value.replace(/\D/g, ''); if (el.value.length === 6) codeVerstuur(); },
    koopBundel: function(el) { koopBundel(A(el)); },
    afrekenen: function(el) { afrekenen(A(el)); },
    meldingenScherm: function() { meldingenScherm(); },
    agendaKoppelen: function() { agendaKoppelen(); },
    kopieerAgendaLink: function() { kopieerAgendaLink(); },
    vraagReview: function() { vraagReview(); },
    kiesSterren: function(el) { kiesSterren(Number(el.getAttribute('data-n'))); },
    downloadGegevens: function() { downloadGegevens(); },
    vraagVerwijderen: function() { vraagVerwijderen(); },
    verwijderAccount: function() { verwijderAccount(); },

    // Analyseren en overzicht
    analyseer: function() { analyseer(); },
    modus: function(el) { kiesModus(A(el)); },
    waardecheck: function() { waardecheck(); },
    wStaat: function(el) { wKiesStaat(A(el)); },
    wNieuw: function() { wWis(); },
    wAanpassen: function() { wAanpassen(); },
    wBevestig: function() { wBevestig(); },
    wNaarBod: function() { wNaarBod(); },
    wFeedback: function() { if (wCheck) vraagFeedbackOver(wCheck.k, true); },
    openBatch: function() { openBatch(); },
    plakLink: function() { plakLink(); },
    snelAnalyse: function(el, e) { snelAnalyse(e); },
    toggleSelectie: function() { toggleSelectie(); },
    allesAanvinken: function() { allesAanvinken(); },
    allesUitvinken: function() { allesUitvinken(); },
    verwijderSelectie: function() { verwijderSelectie(); },
    exporteerCsv: function(el) { exporteerCsv(A(el) === 'gewonnen'); },
    setZoek: function(el) { setZoek(el.value); },
    setSorteer: function(el) { setSorteer(el.value); },
    syncVeilingVelden: function() { syncVeilingVelden(); },
    kiesVeiling: function() { kiesVeiling(); },
    vkHandmatig: function() { vkHandmatig(); },
    bodType: function(el) { setBodType(A(el), el); },
    wbType: function(el) { wbType(A(el) === 'eigen'); },

    // Veilinghuizen
    ptNeemOver: function() { ptNeemOver(); },
    bhVerwijder: function(el) { bhVerwijder(Number(A(el))); },
    bhVoegToe: function() { bhVoegToe(); },
    bhHerstel: function() { bhHerstel(); },

    // Resultaat van een analyse (data-a = het kavel)
    herwaardeerMetProduct: function(el) { herwaardeerMetProduct(A(el)); },
    bevestigHerkenning: function(el) { bevestigHerkenning(A(el)); },
    openZoek: function(el) { openZoek(A(el)); },
    togglePartij: function() { togglePartij(); },
    updatePartijTotaal: function() { updatePartijTotaal(); },
    bewaarControle: function(el) { bewaarControle(kavel(el)); },
    herstelAiSchatting: function(el) { herstelAiSchatting(kavel(el)); },
    wijzigBod: function(el) { wijzigBod(kavel(el)); },
    heranalyseer: function(el) { heranalyseer(kavel(el)); },
    markeerGewonnen: function(el) { markeerGewonnen(kavel(el), naarOverzicht); },
    agendaKeuze: function(el) { agendaKeuze(kavel(el)); },
    wisselKavelMelding: function(el) { wisselKavelMelding(kavel(el)); },
    kiesGroep: function(el) { kiesGroep(kavel(el)); },
    deelKavel: function(el) { deelKavel(kavel(el)); },
    pasTariefAan: function(el) { pasTariefAan(kavel(el)); },
    wisselAdvertentie: function(el) { wisselAdvertentie(kavel(el), Number(el.getAttribute('data-b'))); },
    vraagFeedback: function(el) { vraagFeedback(kavel(el)); },
    exporteerBiedingen: function(el) { exporteerBiedingen(Number(A(el))); },
    zetInAgenda: function(el) { zetInAgenda(Number(A(el))); }
  };

  function voerUit(soort, e) {
    var el = e.target && e.target.closest ? e.target.closest('[' + soort + ']') : null;
    if (!el) return;
    var naam = el.getAttribute(soort);
    if (Object.prototype.hasOwnProperty.call(ACTIES, naam)) ACTIES[naam](el, e);
  }
  document.addEventListener('click', function(e) { voerUit('data-klik', e); });
  document.addEventListener('change', function(e) { voerUit('data-wijzig', e); });
  document.addEventListener('input', function(e) { voerUit('data-invoer', e); });
  document.addEventListener('keydown', function(e) { if (e.key === 'Enter') voerUit('data-enter', e); });
  document.addEventListener('submit', function(e) { voerUit('data-verstuur', e); });
  // Een link binnen een aanklikbare kaart mag de kaart zelf niet aanklikken
  document.addEventListener('click', function(e) { if (e.target.closest && e.target.closest('[data-stop]')) e.stopPropagation(); }, true);

  window.VA_ACTIES = Object.keys(ACTIES);
})();
