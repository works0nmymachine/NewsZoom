ALTER TABLE nz_gebeurtenissen ADD COLUMN samengevoegd_naar bigint REFERENCES nz_gebeurtenissen(id) ON DELETE SET NULL;
ALTER TABLE nz_gebeurtenissen ADD CHECK(samengevoegd_naar IS NULL OR samengevoegd_naar<>id);
ALTER TABLE nz_feeditems ADD COLUMN embedding real[], ADD COLUMN embedding_model text, ADD COLUMN embedding_hash text;
