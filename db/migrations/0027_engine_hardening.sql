ALTER TABLE nz_finance_nieuws ADD COLUMN inhoud_hash text;
CREATE INDEX nz_feeditems_titel_datum ON nz_feeditems(titel_sleutel,gepubliceerd DESC);
CREATE INDEX nz_gebeurtenis_versies_datum ON nz_gebeurtenis_versies(aangemaakt_at);
CREATE INDEX nz_gebeurtenis_bewaard_event ON nz_gebeurtenis_bewaard(gebeurtenis);
