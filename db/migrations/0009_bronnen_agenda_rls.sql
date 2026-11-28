-- Bronbeheer met connectoren en bestemmingen, agenda (evenementen, films, verkeer), gevolgde wegen,
-- AI-instructies per sectie/onderwerp/verhaal, modelregister, en row-level security. Bestaande data blijft staan.

-- ---------- Bronnen: één tabel voor alle technische feeds (RSS, JSON, XML, iCal, JSON-LD, DATEX II, API's) ----------
ALTER TABLE nz_feedbronnen DROP CONSTRAINT nz_feedbronnen_reikwijdte_check;
ALTER TABLE nz_feedbronnen
  ALTER COLUMN reikwijdte DROP NOT NULL,
  ADD CONSTRAINT nz_feedbronnen_reikwijdte_check CHECK (reikwijdte IS NULL OR reikwijdte IN ('nederland', 'wereld', 'lokaal')),
  ADD COLUMN connector text NOT NULL DEFAULT 'rss',
  ADD COLUMN config jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN inhoudtype text NOT NULL DEFAULT 'nieuws' CHECK (inhoudtype IN ('nieuws', 'evenementen', 'films', 'verkeer')),
  ADD COLUMN interval_minuten integer CHECK (interval_minuten IS NULL OR interval_minuten BETWEEN 1 AND 10080),
  ADD COLUMN volgende_sync_at timestamptz,
  ADD COLUMN fouten_op_rij integer NOT NULL DEFAULT 0,
  ADD COLUMN laatste_poging timestamptz,
  ADD COLUMN ontdekking_id bigint;
CREATE INDEX nz_feedbronnen_planning ON nz_feedbronnen (volgende_sync_at) WHERE actief AND NOT gepauzeerd;

-- Bestemmingen per bron: waar mag inhoud van deze bron verschijnen. De routering per item is inhoudsgevoelig
-- (scripts/bronnen/routering.mjs): aan zetten betekent "mag", niet "elk item verschijnt overal".
CREATE TABLE nz_bron_bestemmingen (
  bron text NOT NULL REFERENCES nz_feedbronnen ON DELETE CASCADE,
  bestemming text NOT NULL CHECK (bestemming ~ '^(vandaag-(nederland|wereld|lokaal|eigen)|agenda-(evenementen|verkeer|films)|volgen)$'),
  aan boolean NOT NULL DEFAULT true,
  aanbevolen boolean NOT NULL DEFAULT false,
  reden text NOT NULL DEFAULT '',
  categorie text,                                 -- handmatige categorie-override (bijvoorbeeld 'livemuziek')
  gewijzigd_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bron, bestemming)
);
-- Bestaande nieuwsfeeds: bestemming uit de oude reikwijdte, zodat niets verandert.
INSERT INTO nz_bron_bestemmingen (bron, bestemming, aan, aanbevolen, reden)
SELECT id, 'vandaag-' || reikwijdte, true, true, 'overgenomen uit de bestaande configuratie' FROM nz_feedbronnen WHERE reikwijdte IS NOT NULL
ON CONFLICT DO NOTHING;
INSERT INTO nz_bron_bestemmingen (bron, bestemming, aan, aanbevolen, reden)
SELECT id, 'volgen', true, true, 'nieuws kan bij gevolgde verhalen horen' FROM nz_feedbronnen WHERE reikwijdte IS NOT NULL
ON CONFLICT DO NOTHING;

-- Synchronisatiegeschiedenis per bron (bronstatus).
CREATE TABLE nz_bron_syncs (
  id bigserial PRIMARY KEY,
  bron text NOT NULL REFERENCES nz_feedbronnen ON DELETE CASCADE,
  gestart_at timestamptz NOT NULL DEFAULT now(),
  klaar_at timestamptz,
  status text NOT NULL DEFAULT 'bezig' CHECK (status IN ('bezig', 'gelukt', 'ongewijzigd', 'mislukt')),
  opgehaald integer NOT NULL DEFAULT 0,
  nieuw integer NOT NULL DEFAULT 0,
  bijgewerkt integer NOT NULL DEFAULT 0,
  fout text,
  duur_ms integer
);
CREATE INDEX nz_bron_syncs_bron ON nz_bron_syncs (bron, gestart_at DESC);

-- Bronontdekking: wat een lezer invoerde, gevonden en geteste koppelingen, aanbevelingen.
CREATE TABLE nz_bronontdekkingen (
  id bigserial PRIMARY KEY,
  gebruiker uuid REFERENCES nz_gebruikers ON DELETE SET NULL,
  invoer jsonb NOT NULL,                          -- {naam, url, soort}
  status text NOT NULL DEFAULT 'bezig' CHECK (status IN ('bezig', 'klaar', 'mislukt', 'opgeslagen')),
  organisatie jsonb NOT NULL DEFAULT '{}',        -- {naam, domein, land, taal, aanbieders: [...]}
  kandidaten jsonb NOT NULL DEFAULT '[]',         -- geteste koppelingen met voorbeelden, kwaliteit en aanbevolen bestemmingen
  meldingen jsonb NOT NULL DEFAULT '[]',          -- bv. "vraagt een API-key", "geen publieke API"
  ai_taak bigint REFERENCES nz_ai_taken ON DELETE SET NULL,
  fout text,
  aangemaakt_at timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE nz_feedbronnen ADD CONSTRAINT nz_feedbronnen_ontdekking_fk FOREIGN KEY (ontdekking_id) REFERENCES nz_bronontdekkingen ON DELETE SET NULL;

-- Routering per artikel (bij de ingest berekend; NULL = oude artikelen, dan geldt de reikwijdte van de feed).
ALTER TABLE nz_feeditems ADD COLUMN bestemmingen text[];

-- ---------- Agenda: evenementen en films ----------
CREATE TABLE nz_evenementen (
  id bigserial PRIMARY KEY,
  bron text NOT NULL REFERENCES nz_feedbronnen ON DELETE CASCADE,
  extern_id text NOT NULL,
  hoofdcategorie text NOT NULL CHECK (hoofdcategorie IN ('evenement', 'film')),
  categorie text NOT NULL,                        -- evenement: festival, markt, …; film: release, filmfestival, speciale-vertoning
  titel text NOT NULL CHECK (length(titel) BETWEEN 1 AND 500),
  beschrijving text NOT NULL DEFAULT '',
  start_at timestamptz,
  eind_at timestamptz,
  hele_dag boolean NOT NULL DEFAULT false,
  locatie text,
  plaats text,
  lat double precision,
  lon double precision,
  url text,
  prijs text,
  gratis boolean,
  binnen boolean,
  familie boolean,
  status text NOT NULL DEFAULT 'gepland' CHECK (status IN ('gepland', 'geannuleerd', 'verplaatst', 'uitverkocht')),
  extra jsonb NOT NULL DEFAULT '{}',              -- film: genre, regie; evenement: genres, tags
  bestemmingen text[] NOT NULL DEFAULT '{}',
  ontdubbel_sleutel text,
  dubbel_van bigint REFERENCES nz_evenementen ON DELETE SET NULL,
  bron_bijgewerkt_at timestamptz,
  opgehaald_at timestamptz NOT NULL DEFAULT now(),
  laatst_gezien_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bron, extern_id)
);
CREATE INDEX nz_evenementen_start ON nz_evenementen (hoofdcategorie, start_at);
CREATE INDEX nz_evenementen_dubbel ON nz_evenementen (ontdubbel_sleutel);

-- ---------- Agenda: verkeer en bereikbaarheid ----------
CREATE TABLE nz_verkeer (
  id bigserial PRIMARY KEY,
  bron text NOT NULL REFERENCES nz_feedbronnen ON DELETE CASCADE,
  extern_id text NOT NULL,
  soort text NOT NULL CHECK (soort IN ('afsluiting', 'wegwerkzaamheden', 'ongeval', 'file', 'omleiding', 'brug', 'tunnel', 'trein', 'tram', 'metro', 'bus', 'obstakel', 'evenement', 'overig')),
  titel text NOT NULL,
  beschrijving text NOT NULL DEFAULT '',
  wegen text[] NOT NULL DEFAULT '{}',             -- 'A10', 'N200', …
  start_at timestamptz,
  eind_at timestamptz,
  bron_status text,                                -- operatorActionStatus of vergelijkbaar
  geannuleerd boolean NOT NULL DEFAULT false,
  opgeheven_at timestamptz,                        -- niet meer in de actuele feed of beëindigd
  ernst text NOT NULL DEFAULT 'laag' CHECK (ernst IN ('laag', 'middel', 'hoog')),
  lat double precision,
  lon double precision,
  plaats text,
  beheerder text,                                  -- wegbeheerder volgens de bron (gemeente, RWS-district)
  url text,
  ontdubbel_sleutel text,
  dubbel_van bigint REFERENCES nz_verkeer ON DELETE SET NULL,
  bron_versie_at timestamptz,
  opgehaald_at timestamptz NOT NULL DEFAULT now(),
  laatst_gezien_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bron, extern_id)
);
CREATE INDEX nz_verkeer_tijd ON nz_verkeer (start_at, eind_at);
CREATE INDEX nz_verkeer_wegen ON nz_verkeer USING gin (wegen);
CREATE INDEX nz_verkeer_dubbel ON nz_verkeer (ontdubbel_sleutel);

CREATE TABLE nz_gevolgde_wegen (
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  weg text NOT NULL CHECK (weg ~ '^[ANSE][0-9]{1,3}$'),
  aangemaakt_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gebruiker, weg)
);

ALTER TABLE nz_instellingen
  ADD COLUMN straal_km integer NOT NULL DEFAULT 25 CHECK (straal_km BETWEEN 1 AND 300),
  ADD COLUMN meldingen_breaking boolean NOT NULL DEFAULT false;

-- ---------- AI ----------
ALTER TABLE nz_ai_taakconfig DROP CONSTRAINT nz_ai_taakconfig_modus_check;
ALTER TABLE nz_ai_taakconfig
  ADD CONSTRAINT nz_ai_taakconfig_modus_check CHECK (modus IN ('automatisch', 'periodiek', 'op-verzoek', 'uit')),
  ADD COLUMN systeem_instructies text NOT NULL DEFAULT '',   -- vervangt de standaard taakinstructie (de vaste regels blijven)
  ADD COLUMN taak_sjabloon text NOT NULL DEFAULT '',         -- extra opdracht bij elke aanroep (gebruikersinstructie)
  ADD COLUMN max_invoer integer NOT NULL DEFAULT 20000 CHECK (max_invoer BETWEEN 500 AND 400000);

-- Modelregister: beschikbaarheid (uit de provider-API) en prijzen met bron. Zonder betrouwbare prijs geen schatting.
CREATE TABLE nz_ai_modellen (
  provider text NOT NULL,
  model text NOT NULL,
  beschikbaar boolean,                             -- NULL = niet gecontroleerd
  gecontroleerd_at timestamptz,
  handmatig boolean NOT NULL DEFAULT false,
  prijs_invoer numeric, prijs_uitvoer numeric, prijs_cache numeric, zoeken_per_1000 numeric,
  prijs_bron text,
  prijs_at timestamptz,
  webzoeken boolean,
  PRIMARY KEY (provider, model)
);

-- Eigen instructies per sectie, onderwerp of gevolgd verhaal (aanvullend op de globale), met versies.
CREATE TABLE nz_ai_instructies (
  id bigserial PRIMARY KEY,
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('sectie', 'onderwerp', 'verhaallijn')),
  doel text NOT NULL,
  tekst text NOT NULL CHECK (length(tekst) <= 2000),
  versie integer NOT NULL,
  aangemaakt_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gebruiker, scope, doel, versie)
);

-- Dossiers: personen/organisaties, locaties en achtergrond. Impact: wat nieuw, wat gelijk, waarom het ertoe doet.
ALTER TABLE nz_dossiers
  ADD COLUMN achtergrond text NOT NULL DEFAULT '',
  ADD COLUMN betrokkenen jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN locaties jsonb NOT NULL DEFAULT '[]';
ALTER TABLE nz_artikel_impact
  ADD COLUMN wat_nieuw text NOT NULL DEFAULT '',
  ADD COLUMN wat_gelijk text NOT NULL DEFAULT '',
  ADD COLUMN waarom text NOT NULL DEFAULT '',
  ADD COLUMN verandert_beeld boolean;
-- Feedback per verhaal: relevanter / minder relevant (lokaal voor dat verhaal).
ALTER TABLE nz_artikel_koppelingen ADD COLUMN gewicht smallint NOT NULL DEFAULT 0 CHECK (gewicht BETWEEN -3 AND 3);

ALTER TABLE nz_signalen DROP CONSTRAINT nz_signalen_scope_check;
ALTER TABLE nz_signalen ADD CONSTRAINT nz_signalen_scope_check CHECK (scope IN ('artikel', 'verhaal', 'onderwerp', 'uitgever', 'term', 'categorie', 'gebied'));

-- ---------- Row-level security ----------
-- Alle NewsZoom-tabellen: RLS aan, geen rechten voor andere rollen (Supabase anon/authenticated via PostgREST).
-- Tabellen met een gebruiker: FORCE RLS met een beleid op de sessie-instelling nz.gebruiker. De app zet die
-- instelling voor persoonlijke gegevens (src/lib/db.ts, alsGebruiker); zonder instelling (worker, beheer) is
-- alles toegankelijk voor de eigen rol.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename LIKE 'nz\_%' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = t AND column_name = 'gebruiker') THEN
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
      EXECUTE format($p$CREATE POLICY nz_eigen ON %I USING (coalesce(current_setting('nz.gebruiker', true), '') = '' OR gebruiker IS NULL OR gebruiker::text = current_setting('nz.gebruiker', true))
                     WITH CHECK (coalesce(current_setting('nz.gebruiker', true), '') = '' OR gebruiker::text = current_setting('nz.gebruiker', true))$p$, t);
    ELSE
      EXECUTE format('CREATE POLICY nz_app ON %I USING (true) WITH CHECK (true)', t);
    END IF;
  END LOOP;
END $$;
