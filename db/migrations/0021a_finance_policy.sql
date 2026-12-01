-- Herstel ook installaties waar 0021 al was uitgevoerd. NewsZoom gebruikt een eigen serverrol.
DROP POLICY IF EXISTS nz_finance_interesses_eigen ON nz_finance_interesses;
CREATE POLICY nz_finance_interesses_eigen ON nz_finance_interesses FOR ALL
 USING (coalesce(current_setting('nz.gebruiker', true), '') = '' OR gebruiker::text = current_setting('nz.gebruiker', true))
 WITH CHECK (coalesce(current_setting('nz.gebruiker', true), '') = '' OR gebruiker::text = current_setting('nz.gebruiker', true));
ALTER TABLE nz_finance_interesses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nz_finance_interesses,nz_finance_nieuws FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON nz_finance_interesses,nz_finance_nieuws FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON nz_finance_interesses,nz_finance_nieuws FROM authenticated; END IF;
END $$;
