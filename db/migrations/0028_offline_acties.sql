CREATE TABLE nz_offline_acties (
 gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
 id uuid NOT NULL,
 ontvangen_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(gebruiker,id)
);
CREATE INDEX nz_offline_acties_datum ON nz_offline_acties(ontvangen_at);
ALTER TABLE nz_offline_acties ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_offline_eigen ON nz_offline_acties USING (coalesce(current_setting('nz.gebruiker',true),'')='' OR gebruiker::text=current_setting('nz.gebruiker',true)) WITH CHECK (coalesce(current_setting('nz.gebruiker',true),'')='' OR gebruiker::text=current_setting('nz.gebruiker',true));
