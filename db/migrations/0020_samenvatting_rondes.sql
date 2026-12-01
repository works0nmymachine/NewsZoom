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
-- De eigen serverrol verwerkt geplande rondes en handmatige acties; RLS beperkt een ingestelde lezerscontext.
CREATE POLICY nz_samenvatting_rondes_lezen ON nz_samenvatting_rondes FOR SELECT
 USING (coalesce(current_setting('nz.gebruiker',true),'')='' OR soort='gepland' OR gebruiker::text=current_setting('nz.gebruiker',true));
CREATE POLICY nz_samenvatting_rondes_schrijven ON nz_samenvatting_rondes FOR ALL
 USING (coalesce(current_setting('nz.gebruiker',true),'')='' OR gebruiker::text=current_setting('nz.gebruiker',true))
 WITH CHECK (coalesce(current_setting('nz.gebruiker',true),'')='' OR gebruiker::text=current_setting('nz.gebruiker',true));
ALTER TABLE nz_samenvatting_rondes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nz_samenvatting_rondes FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON nz_samenvatting_rondes FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON nz_samenvatting_rondes FROM authenticated; END IF;
END $$;

-- Voor directe cacheopzoeking vanuit een artikel op de detailpagina.
CREATE INDEX IF NOT EXISTS nz_bundel_samenvattingen_artikelen_idx ON nz_bundel_samenvattingen USING GIN (artikelen);
