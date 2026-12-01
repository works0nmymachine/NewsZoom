ALTER TABLE nz_finance_nieuws ADD COLUMN inhoud_hash text;
CREATE INDEX nz_feeditems_titel_datum ON nz_feeditems(titel_sleutel,gepubliceerd DESC);
CREATE INDEX nz_gebeurtenis_versies_datum ON nz_gebeurtenis_versies(aangemaakt_at);
CREATE INDEX nz_gebeurtenis_bewaard_event ON nz_gebeurtenis_bewaard(gebeurtenis);
-- Ook voor installaties waar 0021 al was uitgevoerd.
DROP POLICY IF EXISTS nz_finance_interesses_eigen ON nz_finance_interesses;
CREATE POLICY nz_finance_interesses_eigen ON nz_finance_interesses FOR ALL
 USING (coalesce(current_setting('nz.gebruiker',true),'')='' OR gebruiker::text=current_setting('nz.gebruiker',true))
 WITH CHECK (coalesce(current_setting('nz.gebruiker',true),'')='' OR gebruiker::text=current_setting('nz.gebruiker',true));
