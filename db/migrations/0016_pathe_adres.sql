-- Pathé verhuisde de pagina van Tuschinski; het oude adres wordt door hun CDN geweigerd (403).
UPDATE nz_feedbronnen
SET config = jsonb_set(config, '{url}', '"https://www.pathe.nl/nl/bioscopen/koninklijk-theater-tuschinski"'),
    feed_url = 'https://www.pathe.nl/nl/bioscopen/koninklijk-theater-tuschinski',
    fouten_op_rij = 0, volgende_sync_at = now()
WHERE config->>'url' = 'https://www.pathe.nl/bioscoop/tuschinski' OR feed_url = 'https://www.pathe.nl/bioscoop/tuschinski';
