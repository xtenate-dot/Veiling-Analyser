# Tests van de app

Deze tests openen de app in een browser (Playwright) met nagebootste AI-antwoorden.

```bash
npm install playwright && npx playwright install chromium
node tests/app-zonder-server.test.js app.html uitvoer      # eigen API-sleutel, 50+ controles
# Met server: start eerst de app en de lokale server
python3 -m http.server 8080 &
node server/test/lokaal.mjs 8787 http://localhost:8080 &
node tests/app-met-server.test.js uitvoer                   # klantreis met betalen: account, analyse, sync, limiet, winst, export
# Gratis opzet met e-mailcode: start de server met ZONDER_BETALEN=1 MET_EMAIL=1 UITNODIGINGSCODE=test123
node tests/app-gratis.test.js uitvoer
# Privacy: gegevens downloaden, account verwijderen, juridische pagina's, eigen lettertypes (server zonder extra opties)
node tests/app-privacy.test.js uitvoer
# Foto's en verkoopkosten (elke run met een verse lokale server, zonder extra opties)
node tests/app-fotos.test.js
node tests/app-verkoopkosten.test.js
node tests/app-catawiki.test.js            # Catawiki 9% + € 3 zonder btw, bewaarde lijsten, afronding bod
node tests/oude-pages.test.js              # oude GitHub Pages-adres stuurt door naar veilinganalyser.nl/app
# Toegang aanvragen: server met ZONDER_BETALEN=1 MET_EMAIL=1 UITNODIGINGSCODE=test123 EIGENAAR_EMAIL=baas@test.nl
node tests/app-toegang.test.js
```

`uitvoer` is een map voor schermafbeeldingen.
