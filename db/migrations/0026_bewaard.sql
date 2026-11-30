CREATE TABLE nz_gebeurtenis_bewaard (
 gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
 gebeurtenis bigint NOT NULL REFERENCES nz_gebeurtenissen ON DELETE CASCADE,
 bewaard_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(gebruiker,gebeurtenis)
);
ALTER TABLE nz_gebeurtenis_bewaard ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_bewaard_eigen ON nz_gebeurtenis_bewaard USING (gebruiker IN (SELECT id FROM nz_gebruikers WHERE supabase_id=auth.uid())) WITH CHECK (gebruiker IN (SELECT id FROM nz_gebruikers WHERE supabase_id=auth.uid()));
