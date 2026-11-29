-- Een eigen interesse groeit als een gevolgd verhaal: een verhaallijn verzamelt blijvend de artikelen die passen
-- (ook ouder dan een week) en het levende dossier wordt automatisch bijgewerkt.
ALTER TABLE nz_interesses ADD COLUMN IF NOT EXISTS verhaallijn bigint REFERENCES nz_verhaallijnen ON DELETE SET NULL;
