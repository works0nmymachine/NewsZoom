-- Aanpassingen op de verhalen uit de voorbeeldset (data/mvp): naam, omschrijving, onderwerpen, reikwijdte en
-- trefwoorden bewerken, of het verhaal verwijderen (herstelbaar). De JSON in de repo blijft het origineel.
CREATE TABLE nz_verhaal_aanpassingen (
  verhaal text PRIMARY KEY,
  verwijderd boolean NOT NULL DEFAULT false,
  titel text CHECK (length(titel) BETWEEN 1 AND 200),
  laatste_ontwikkeling text CHECK (length(laatste_ontwikkeling) <= 1000),
  onderwerpen text[],
  reikwijdte text CHECK (reikwijdte IN ('nederland', 'wereld', 'lokaal')),
  koppel jsonb,
  gewijzigd_door uuid REFERENCES nz_gebruikers ON DELETE SET NULL,
  gewijzigd_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE nz_verhaal_aanpassingen ENABLE ROW LEVEL SECURITY;
CREATE POLICY nz_app ON nz_verhaal_aanpassingen USING (true) WITH CHECK (true);
