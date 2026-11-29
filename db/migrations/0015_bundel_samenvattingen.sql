-- Samenvatting van een onderwerp uit meerdere artikelen (hetzelfde nieuws bij verschillende bronnen).
-- Sleutel = de gesorteerde artikel-id's: komt er een bron bij, dan volgt een nieuwe samenvatting.
CREATE TABLE nz_bundel_samenvattingen (
  sleutel text PRIMARY KEY,
  artikelen bigint[] NOT NULL,
  samenvatting text NOT NULL,
  basis text NOT NULL DEFAULT 'feed' CHECK (basis IN ('artikel', 'feed', 'gemengd')),
  model text,
  aangemaakt_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE nz_bundel_samenvattingen ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_app ON nz_bundel_samenvattingen USING (true) WITH CHECK (true);
