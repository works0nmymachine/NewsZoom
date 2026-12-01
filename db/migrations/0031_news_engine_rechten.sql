-- Nieuwe News Engine-tabellen blijven uitsluitend toegankelijk voor de eigen app-rol.
-- Volg het patroon van 0009; de beperkte eigenaar mag als worker zonder lezerscontext werken.
DO $nz$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['nz_gebeurtenissen','nz_gebeurtenis_artikelen','nz_gebeurtenis_versies','nz_gebeurtenis_leesstatus','nz_gebeurtenis_bewaard','nz_offline_acties'] LOOP
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['nz_gebeurtenis_leesstatus','nz_gebeurtenis_bewaard','nz_offline_acties'] LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  END LOOP;
END $nz$;
CREATE INDEX IF NOT EXISTS nz_feeditems_gewijzigd_idx ON nz_feeditems(gewijzigd_at DESC) WHERE gewijzigd_at IS NOT NULL;
