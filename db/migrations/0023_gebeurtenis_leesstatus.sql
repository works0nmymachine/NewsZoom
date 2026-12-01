CREATE TABLE nz_gebeurtenis_leesstatus (
 gebruiker uuid NOT NULL REFERENCES nz_gebruikers(id) ON DELETE CASCADE,
 gebeurtenis bigint NOT NULL REFERENCES nz_gebeurtenissen(id) ON DELETE CASCADE,
 versie integer NOT NULL CHECK(versie>=0),
 gelezen_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(gebruiker,gebeurtenis)
);
ALTER TABLE nz_gebeurtenis_leesstatus ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_gebeurtenis_eigen ON nz_gebeurtenis_leesstatus FOR ALL
 USING ((coalesce(current_setting('nz.gebruiker', true), '') = '' OR gebruiker::text = current_setting('nz.gebruiker', true)))
 WITH CHECK ((coalesce(current_setting('nz.gebruiker', true), '') = '' OR gebruiker::text = current_setting('nz.gebruiker', true)));
