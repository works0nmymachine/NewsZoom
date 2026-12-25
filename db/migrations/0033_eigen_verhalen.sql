-- Een beheerder kan zelf een verhaal maken (label plus trefwoorden), naast de verhalen uit de voorbeeldset.
ALTER TABLE nz_verhaal_aanpassingen ADD COLUMN IF NOT EXISTS eigen boolean NOT NULL DEFAULT false;
