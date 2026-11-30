CREATE TABLE nz_gebeurtenissen (
 id bigserial PRIMARY KEY, titel text NOT NULL, eerste_at timestamptz NOT NULL,
 laatste_at timestamptz NOT NULL, inhoud_hash text, versie integer NOT NULL DEFAULT 0,
 gecontroleerd_at timestamptz
);
CREATE INDEX nz_gebeurtenissen_recent ON nz_gebeurtenissen(laatste_at DESC);
CREATE TABLE nz_gebeurtenis_artikelen (
 artikel bigint PRIMARY KEY REFERENCES nz_feeditems(id) ON DELETE CASCADE,
 gebeurtenis bigint NOT NULL REFERENCES nz_gebeurtenissen(id) ON DELETE CASCADE,
 gekoppeld_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX nz_gebeurtenis_artikelen_groep ON nz_gebeurtenis_artikelen(gebeurtenis);
CREATE TABLE nz_gebeurtenis_versies (
 gebeurtenis bigint REFERENCES nz_gebeurtenissen(id) ON DELETE CASCADE,
 versie integer NOT NULL, inhoud_hash text NOT NULL, bronnen jsonb NOT NULL,
 nieuw jsonb NOT NULL, aangemaakt_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(gebeurtenis,versie)
);
ALTER TABLE nz_gebeurtenissen ENABLE ROW LEVEL SECURITY;
ALTER TABLE nz_gebeurtenis_artikelen ENABLE ROW LEVEL SECURITY;
ALTER TABLE nz_gebeurtenis_versies ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_app ON nz_gebeurtenissen USING (true) WITH CHECK (true);
CREATE POLICY nz_app ON nz_gebeurtenis_artikelen USING (true) WITH CHECK (true);
CREATE POLICY nz_app ON nz_gebeurtenis_versies USING (true) WITH CHECK (true);
CREATE INDEX nz_feeditems_zoek_idx ON nz_feeditems USING GIN (to_tsvector('simple'::regconfig,titel || ' ' || coalesce(samenvatting,'')));
ALTER TABLE nz_feedbronnen ADD COLUMN rss_fouten integer NOT NULL DEFAULT 0;
