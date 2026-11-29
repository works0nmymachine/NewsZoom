-- Bron handmatig aangepast (adres of verbinding) in de app: de worker overschrijft adres, verbinding en
-- configuratie dan niet meer met wat in data/feeds.json of het bronnenregister staat.
ALTER TABLE nz_feedbronnen ADD COLUMN IF NOT EXISTS handmatig boolean NOT NULL DEFAULT false;
