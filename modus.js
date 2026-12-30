// Met een eigen server verbergt de app de onderdelen die alleen bij een eigen API-sleutel horen
try { if (window.VA_CONFIG && window.VA_CONFIG.api) document.body.classList.add('modus-server'); } catch (e) {}
