-- Voorgestelde bronnen die nog niet gekoppeld zijn: uit het register of gevonden door AI (op verzoek), per
-- onderdeel (nieuws, evenementen, films, verkeer). Elk voorstel is getest; toevoegen gaat via de ontdekking.
CREATE TABLE nz_bronsuggesties (
  id bigserial PRIMARY KEY,
  inhoudtype text NOT NULL CHECK (inhoudtype IN ('nieuws', 'evenementen', 'films', 'verkeer')),
  naam text NOT NULL,
  url text NOT NULL,
  waarom text NOT NULL DEFAULT '',
  herkomst text NOT NULL CHECK (herkomst IN ('register', 'ai')),
  test jsonb NOT NULL DEFAULT '{}',          -- { status, aantal, voorbeelden[], oordeel, connector }
  status text NOT NULL DEFAULT 'nieuw' CHECK (status IN ('nieuw', 'toegevoegd', 'afgewezen')),
  ontdekking_id bigint,
  gevonden_at timestamptz NOT NULL DEFAULT now(),
  besluit_at timestamptz,
  UNIQUE (inhoudtype, url)
);
CREATE INDEX nz_bronsuggesties_status ON nz_bronsuggesties (inhoudtype, status);
ALTER TABLE nz_bronsuggesties ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_app ON nz_bronsuggesties USING (true) WITH CHECK (true);
