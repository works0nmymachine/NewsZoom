-- Bestaande meldingen aanvullen met wegnummer uit bekende tekst/straat. Geen geocoding in migratie.
UPDATE nz_verkeer v SET wegen=ARRAY(SELECT DISTINCT w FROM unnest(v.wegen || ARRAY(
 SELECT upper(x[1]) || (x[2]::int)::text FROM regexp_matches(concat_ws(' ',v.titel,v.beschrijving,v.adres),'\m([ANS])\s*-?\s*([0-9]{1,3})\M','g') AS x
 WHERE x[2]::int>0 AND NOT(x[1]='A' AND x[2]::int>79) AND NOT(x[1]='S' AND x[2]::int>200)
 )) AS w ORDER BY w) WHERE cardinality(v.wegen)=0 AND concat_ws(' ',v.titel,v.beschrijving,v.adres) ~ '\m[ANS]\s*-?\s*[0-9]{1,3}\M';
CREATE INDEX IF NOT EXISTS nz_verkeer_dubbel_van_idx ON nz_verkeer(dubbel_van);
CREATE INDEX IF NOT EXISTS nz_verkeer_bron_actueel_idx ON nz_verkeer(bron,eind_at,start_at) WHERE opgeheven_at IS NULL;
CREATE INDEX IF NOT EXISTS nz_verkeer_locatie_idx ON nz_verkeer(lat,lon) WHERE opgeheven_at IS NULL;
CREATE INDEX IF NOT EXISTS nz_feeditems_opgehaald_idx ON nz_feeditems(opgehaald_at DESC);
