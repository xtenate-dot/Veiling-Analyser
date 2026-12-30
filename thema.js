// Zet het gekozen thema vóór de pagina wordt getekend
try { var t = localStorage.getItem('va_theme'); if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t); } catch (e) {}
