ALTER TABLE nz_bronsuggesties DROP CONSTRAINT nz_bronsuggesties_herkomst_check;
ALTER TABLE nz_bronsuggesties ADD CONSTRAINT nz_bronsuggesties_herkomst_check CHECK (herkomst IN ('register','ai','opml','bridge'));
