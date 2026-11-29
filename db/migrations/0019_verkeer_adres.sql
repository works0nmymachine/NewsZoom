-- Straat en plaats bij een verkeersmelding, opgezocht bij de coördinaten (OpenStreetMap Nominatim). NDW geeft bij
-- veel meldingen alleen coördinaten; zo is te zien om welke weg het gaat. Leeg = opgezocht, niets gevonden.
ALTER TABLE nz_verkeer ADD COLUMN IF NOT EXISTS adres text, ADD COLUMN IF NOT EXISTS adres_at timestamptz;
