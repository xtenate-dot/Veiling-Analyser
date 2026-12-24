-- EENMALIG bij de overstap van Stripe-sandbox naar live: haalt sandbox-klantnummers, -abonnementen en -aankopen weg.
-- Draai dit direct NADAT de live-sleutels in Cloudflare staan en VÓÓR de eerste echte betaling.
-- Daarna nooit meer: de laatste opdracht zou ook echte abonnementen loskoppelen.
UPDATE tegoed SET saldo = MAX(0, saldo - (SELECT COALESCE(SUM(a.analyses - a.teruggeboekt), 0) FROM aankopen a WHERE a.gebruiker_id = tegoed.gebruiker_id AND substr(a.stripe_sessie, 1, 8) = 'cs_test_')) WHERE gebruiker_id IN (SELECT gebruiker_id FROM aankopen WHERE substr(stripe_sessie, 1, 8) = 'cs_test_');
DELETE FROM aankopen WHERE substr(stripe_sessie, 1, 8) = 'cs_test_';
UPDATE gebruikers SET plan = 'gratis', stripe_klant = NULL, stripe_abonnement = NULL, abonnement_status = NULL, periode_einde = NULL, abonnement_stopt = 0 WHERE plan <> 'gratis' OR stripe_klant IS NOT NULL OR stripe_abonnement IS NOT NULL;
