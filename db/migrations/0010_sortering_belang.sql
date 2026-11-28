-- Sorteren op belang (algemene nieuwswaarde) naast nieuwste en relevant.
ALTER TABLE nz_instellingen DROP CONSTRAINT nz_instellingen_sortering_check;
ALTER TABLE nz_instellingen ADD CONSTRAINT nz_instellingen_sortering_check CHECK (sortering IN ('nieuwste', 'relevant', 'belang'));
