DROP POLICY IF EXISTS nz_samenvatting_rondes_lezen ON nz_samenvatting_rondes;
DROP POLICY IF EXISTS nz_samenvatting_rondes_schrijven ON nz_samenvatting_rondes;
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
