-- Drie vaste nieuws-samenvattingsrondes per dag en handmatig vernieuwen.
-- Een geplande ronde is per Nederlandse datum en tijdvak uniek; herstarten maakt geen dubbele ronde.
CREATE TABLE nz_samenvatting_rondes (
  id bigserial PRIMARY KEY,
  soort text NOT NULL CHECK (soort IN ('gepland', 'handmatig')),
  slot text UNIQUE,
  gebruiker uuid REFERENCES nz_gebruikers(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'wachtend' CHECK (status IN ('wachtend', 'bezig', 'klaar', 'mislukt')),
  aangevraagd_at timestamptz NOT NULL DEFAULT now(),
  gestart_at timestamptz,
  klaar_at timestamptz,
  groepen integer NOT NULL DEFAULT 0,
  nieuw integer NOT NULL DEFAULT 0,
  fout text
);
CREATE INDEX nz_samenvatting_rondes_wacht ON nz_samenvatting_rondes (aangevraagd_at) WHERE status = 'wachtend';
ALTER TABLE nz_samenvatting_rondes ENABLE ROW LEVEL SECURITY;
-- Alleen de ingelogde gebruiker mag eigen handmatige rondes lezen; schrijft via serveractie.
CREATE POLICY nz_samenvatting_rondes_lezen ON nz_samenvatting_rondes FOR SELECT USING (gebruiker = (SELECT id FROM nz_gebruikers WHERE supabase_id = auth.uid()) OR soort = 'gepland');

-- Voor directe cacheopzoeking vanuit een artikel op de detailpagina.
CREATE INDEX IF NOT EXISTS nz_bundel_samenvattingen_artikelen_idx ON nz_bundel_samenvattingen USING GIN (artikelen);
