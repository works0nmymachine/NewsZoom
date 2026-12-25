-- Een interesse kan een markt zijn: met deelmarkten en spelers, en een eigen plek in Finance.
ALTER TABLE nz_interesses ADD COLUMN IF NOT EXISTS delen jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE nz_interesses ADD COLUMN IF NOT EXISTS in_finance boolean NOT NULL DEFAULT false;
-- Agendakeuze voor alle edities van een evenement (op titel, zonder jaartal of editienummer).
ALTER TABLE nz_agendakeuzes DROP CONSTRAINT IF EXISTS nz_agendakeuzes_doel_soort_check;
ALTER TABLE nz_agendakeuzes ADD CONSTRAINT nz_agendakeuzes_doel_soort_check CHECK (doel_soort IN ('evenement', 'categorie', 'locatie', 'reeks'));
