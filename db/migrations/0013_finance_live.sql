-- Finance live: zelf toegevoegde instrumenten (aandelen, ETF's, indices, crypto) en het wekelijkse marktbeeld
-- (cijfers uit slotkoersen, toelichting door AI uit opgeslagen nieuws, met bewijs).
CREATE TABLE nz_instrumenten (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,50}$'),
  naam text NOT NULL CHECK (length(naam) BETWEEN 1 AND 200),
  kortenaam text NOT NULL CHECK (length(kortenaam) BETWEEN 1 AND 80),
  ticker text,
  soort text NOT NULL CHECK (soort IN ('aandeel', 'etf', 'index', 'crypto')),
  bron text NOT NULL CHECK (bron IN ('nasdaq', 'coingecko')),
  bron_id text NOT NULL,
  valuta text NOT NULL DEFAULT 'USD',
  beurs text,
  toegevoegd_door uuid REFERENCES nz_gebruikers ON DELETE SET NULL,
  aangemaakt_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE nz_instrumenten ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_app ON nz_instrumenten USING (true) WITH CHECK (true);

CREATE TABLE nz_marktbeelden (
  sleutel text PRIMARY KEY,                 -- 'YYYY-MM-DD:YYYY-MM-DD' (week) plus laatste handelsdag
  week_van date NOT NULL,
  week_tot date NOT NULL,
  cijfers jsonb NOT NULL DEFAULT '[]',
  tekst text NOT NULL DEFAULT '',
  bijdragers jsonb NOT NULL DEFAULT '[]',   -- [{ naam, toelichting, bewijs: [{ artikel, titel, uitgever }] }]
  model text,
  bijgewerkt_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX nz_marktbeelden_week ON nz_marktbeelden (week_van DESC, bijgewerkt_at DESC);
ALTER TABLE nz_marktbeelden ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_app ON nz_marktbeelden USING (true) WITH CHECK (true);
