-- Financieel nieuwsoverzicht: gedeelde cache per scope, en per gebruiker expliciet gevolgde scopes.
CREATE TABLE nz_finance_nieuws (
  sleutel text PRIMARY KEY,
  soort text NOT NULL CHECK (soort IN ('algemeen', 'index', 'instrument', 'fonds')),
  naam text NOT NULL,
  artikelen bigint[] NOT NULL DEFAULT '{}',
  samenvatting text,
  model text,
  bijgewerkt_at timestamptz NOT NULL DEFAULT now(),
  samengevat_at timestamptz
);
CREATE INDEX nz_finance_nieuws_artikelen_idx ON nz_finance_nieuws USING GIN (artikelen);
CREATE TABLE nz_finance_interesses (
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers(id) ON DELETE CASCADE,
  sleutel text NOT NULL,
  naam text NOT NULL,
  soort text NOT NULL CHECK (soort IN ('index', 'instrument', 'fonds')),
  ticker text,
  synoniemen text[] NOT NULL DEFAULT '{}',
  aangemaakt_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gebruiker, sleutel)
);
CREATE INDEX nz_finance_interesses_sleutel_idx ON nz_finance_interesses (sleutel);
ALTER TABLE nz_finance_nieuws ENABLE ROW LEVEL SECURITY;
ALTER TABLE nz_finance_interesses ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_finance_nieuws_lezen ON nz_finance_nieuws FOR SELECT USING (true);
CREATE POLICY nz_finance_interesses_eigen ON nz_finance_interesses FOR ALL
  USING ((coalesce(current_setting('nz.gebruiker', true), '') = '' OR gebruiker::text = current_setting('nz.gebruiker', true)))
  WITH CHECK ((coalesce(current_setting('nz.gebruiker', true), '') = '' OR gebruiker::text = current_setting('nz.gebruiker', true)));
