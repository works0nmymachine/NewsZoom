-- Rijrichting van een verkeersmelding: windrichting (koers in graden) afgeleid uit de ligging in de NDW-gegevens,
-- of 'beide' als beide rijrichtingen getroffen zijn. Leeg als de gegevens het niet vertellen (zoals bij straten).
ALTER TABLE nz_verkeer ADD COLUMN IF NOT EXISTS richting text, ADD COLUMN IF NOT EXISTS koers real;

-- Wegnummer volgens OpenStreetMap bij de coördinaten (A27, N200): Rijkswaterstaat-meldingen noemen het vaak niet.
-- Lopende meldingen opnieuw laten opzoeken, nu met wegnummer (de worker doet dat rustig, twintig per ronde).
ALTER TABLE nz_verkeer ADD COLUMN IF NOT EXISTS osm_wegen text[];
UPDATE nz_verkeer SET adres_at = NULL WHERE osm_wegen IS NULL AND opgeheven_at IS NULL;
