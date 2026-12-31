// ═══ Veiling Analyser – vraag-hulp ═══════════════════════════════════════════
// Korte vragen over het gebruik van de app. Gesprekken worden nergens bewaard:
// ze staan alleen in het geheugen zolang de app open is.

var chatBerichten = [], chatBezig = false;

function openChat() {
  openModal('Stel een vraag over de app',
    '<p class="help">Je praat met een computerprogramma (AI). Het kan zich vergissen en geeft geen prijs- of biedadvies. Zet hier geen persoonlijke gegevens in.</p>' +
    '<div id="chat-lijst" class="chat-lijst" aria-live="polite"></div>' +
    '<div class="chat-invoer"><input id="chat-vraag" type="text" maxlength="500" autocomplete="off" placeholder="Typ je vraag" data-enter="chatStuur">' +
    '<button type="button" class="btn btn-primary" id="chat-knop" data-klik="chatStuur">Stuur</button></div>' +
    '<div id="chat-fout" class="msg err" role="alert"></div>',
    [{ label: 'Sluiten' }]);
  toonChat();
}

function toonChat() {
  var lijst = document.getElementById('chat-lijst');
  if (!lijst) return;
  lijst.textContent = '';
  chatBerichten.forEach(function(b) {
    var d = document.createElement('div');
    d.className = 'chat-bericht chat-' + b.rol;
    d.textContent = b.tekst; // nooit als HTML: het antwoord komt van de AI
    lijst.appendChild(d);
  });
  if (chatBezig) {
    var w = document.createElement('div');
    w.className = 'chat-bericht chat-hulp';
    w.textContent = 'Even nadenken…';
    lijst.appendChild(w);
  }
  lijst.scrollTop = lijst.scrollHeight;
}

async function chatStuur() {
  var veld = document.getElementById('chat-vraag');
  var vraag = veld ? veld.value.trim() : '';
  if (!vraag || chatBezig) return;
  var fout = document.getElementById('chat-fout');
  if (fout) { fout.textContent = ''; fout.style.display = 'none'; }
  chatBerichten.push({ rol: 'klant', tekst: vraag });
  veld.value = '';
  chatBezig = true;
  toonChat();
  try {
    var r = await apiCall('/api/chat', { method: 'POST', body: { berichten: chatBerichten.slice(-7) }, maxWachtMs: 40000 });
    chatBerichten.push({ rol: 'hulp', tekst: r.antwoord });
  } catch (e) {
    // De vraag terugzetten, zodat hij niet opnieuw getypt hoeft te worden
    chatBerichten.pop();
    var nu = document.getElementById('chat-vraag');
    if (nu && !nu.value) nu.value = vraag;
    toonFout('chat-fout', e);
  }
  chatBezig = false;
  toonChat();
}
