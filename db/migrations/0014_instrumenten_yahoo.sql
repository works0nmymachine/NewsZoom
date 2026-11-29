-- Instrumenten ook via Yahoo Finance (Europese indices en noteringen in eigen valuta).
ALTER TABLE nz_instrumenten DROP CONSTRAINT IF EXISTS nz_instrumenten_bron_check;
ALTER TABLE nz_instrumenten ADD CONSTRAINT nz_instrumenten_bron_check CHECK (bron IN ('nasdaq', 'coingecko', 'yahoo'));
ALTER TABLE nz_instrumenten ADD COLUMN tijdzone text;
