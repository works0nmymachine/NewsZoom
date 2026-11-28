-- Intelligent nieuws (docs/IMPLEMENTATION_PLAN.md). Breidt bestaande tabellen uit; bestaande gegevens blijven staan.

-- Fase 1: rollen. Beheerders wijzigen gedeelde instellingen (AI, budget, bronbeleid). Wie beheerder is,
-- bepaalt NZ_BEHEERDERS (e-mailadressen) bij het inloggen; de kolom legt het vast voor controles in SQL.
ALTER TABLE nz_gebruikers ADD COLUMN rol text NOT NULL DEFAULT 'lid' CHECK (rol IN ('lid', 'beheerder'));

-- Fase 1: generieke, idempotente AI-taken. Eén rij per (taak, sleutel); opnieuw aanvragen hergebruikt de rij.
CREATE TABLE nz_ai_taken (
  id bigserial PRIMARY KEY,
  taak text NOT NULL,                          -- functie uit het takenregister (scripts/ai/taken.mjs)
  sleutel text NOT NULL,                       -- idempotentiesleutel, bv. 'verhaal:oekraine' of 'batch:2026-11-28T10'
  status text NOT NULL DEFAULT 'wachtend' CHECK (status IN ('wachtend', 'bezig', 'klaar', 'mislukt', 'gepauzeerd', 'geannuleerd')),
  prioriteit smallint NOT NULL DEFAULT 5,      -- lager = eerder; expliciete verzoeken 1, achtergrondwerk 5-9
  invoer jsonb NOT NULL DEFAULT '{}',
  uitvoer jsonb,
  prompt_versie integer,
  provider text,
  model text,
  pogingen smallint NOT NULL DEFAULT 0,
  max_pogingen smallint NOT NULL DEFAULT 3,
  volgende_poging_at timestamptz NOT NULL DEFAULT now(),
  fout text,
  kosten_usd numeric,
  gebruiker uuid REFERENCES nz_gebruikers ON DELETE CASCADE,
  test boolean NOT NULL DEFAULT false,
  aangemaakt_at timestamptz NOT NULL DEFAULT now(),
  gestart_at timestamptz,
  klaar_at timestamptz,
  UNIQUE (taak, sleutel)
);
CREATE INDEX nz_ai_taken_wachtrij ON nz_ai_taken (status, prioriteit, volgende_poging_at);
CREATE INDEX nz_ai_taken_gebruiker ON nz_ai_taken (gebruiker, aangemaakt_at DESC);

ALTER TABLE nz_llm_gebruik
  ADD COLUMN taak text,
  ADD COLUMN taak_id bigint REFERENCES nz_ai_taken ON DELETE SET NULL,
  ADD COLUMN prompt_versie integer;
CREATE INDEX nz_llm_gebruik_taak ON nz_llm_gebruik (maand, taak);

-- Fase 1: monitoring van worker en adapters.
CREATE TABLE nz_worker_status (
  naam text PRIMARY KEY,                       -- 'ingest', 'ai'
  hartslag_at timestamptz NOT NULL DEFAULT now(),
  gestart_at timestamptz NOT NULL DEFAULT now(),
  versie text,
  info jsonb NOT NULL DEFAULT '{}'
);

-- Fase 2: uitgevers met goedkeuring en vertrouwen. Nieuwe uitgevers staan in quarantaine tot een beheerder beslist.
CREATE TABLE nz_uitgevers (
  id bigserial PRIMARY KEY,
  domein text NOT NULL UNIQUE,                 -- zonder www., kleine letters
  naam text NOT NULL,
  land text,
  taal text,
  status text NOT NULL DEFAULT 'wachtend' CHECK (status IN ('goedgekeurd', 'wachtend', 'afgewezen', 'uitgesteld')),
  vertrouwen smallint NOT NULL DEFAULT 0 CHECK (vertrouwen BETWEEN -2 AND 2),
  beoordeling jsonb NOT NULL DEFAULT '{}',     -- verifieerbaar bewijs: https, aantal artikelen, voorbeelden, herkomst
  ontdekt_via text NOT NULL DEFAULT 'configuratie',
  besluit_bron text,                           -- 'migratie' (bestaande configuratie, te controleren) of 'beheerder'
  besluit_door uuid REFERENCES nz_gebruikers ON DELETE SET NULL,
  besluit_at timestamptz,
  uitgesteld_tot timestamptz,
  eerst_gezien_at timestamptz NOT NULL DEFAULT now(),
  laatst_gezien_at timestamptz NOT NULL DEFAULT now(),
  aantal_artikelen integer NOT NULL DEFAULT 0
);
CREATE INDEX nz_uitgevers_status ON nz_uitgevers (status);

ALTER TABLE nz_feedbronnen ADD COLUMN uitgever_id bigint REFERENCES nz_uitgevers ON DELETE SET NULL;

-- Bestaande feeds: uitgever aanmaken als goedgekeurd met besluit_bron 'migratie', zodat de app blijft werken
-- en de beheerder ze in Bronnen beoordelen ziet als "goedgekeurd bij migratie, te controleren".
INSERT INTO nz_uitgevers (domein, naam, taal, status, ontdekt_via, besluit_bron, besluit_at)
SELECT DISTINCT ON (d) d, coalesce(b.uitgever, b.naam), b.taal, 'goedgekeurd', 'configuratie', 'migratie', now()
FROM (SELECT *, lower(regexp_replace(regexp_replace(homepage, '^https?://(www\.)?', ''), '[/:].*$', '')) AS d FROM nz_feedbronnen) b
WHERE d <> ''
ON CONFLICT (domein) DO NOTHING;
UPDATE nz_feedbronnen b SET uitgever_id = u.id FROM nz_uitgevers u
WHERE u.domein = lower(regexp_replace(regexp_replace(b.homepage, '^https?://(www\.)?', ''), '[/:].*$', ''));

-- Fase 2: genormaliseerde artikelen. Ruwe metadata blijft in nz_feeditems; afgeleide gegevens in aparte tabellen.
ALTER TABLE nz_feeditems
  ALTER COLUMN bron DROP NOT NULL,
  ADD COLUMN adapter text NOT NULL DEFAULT 'rss',
  ADD COLUMN extern_id text,
  ADD COLUMN canonieke_url text,
  ADD COLUMN uitgever_id bigint REFERENCES nz_uitgevers ON DELETE SET NULL,
  ADD COLUMN taal text,
  ADD COLUMN land text,
  ADD COLUMN titel_sleutel text,               -- genormaliseerde kop, voor syndicatie
  ADD COLUMN syndicatie_van bigint REFERENCES nz_feeditems ON DELETE SET NULL;
UPDATE nz_feeditems f SET canonieke_url = f.url, uitgever_id = b.uitgever_id, taal = b.taal FROM nz_feedbronnen b WHERE b.id = f.bron;
CREATE INDEX nz_feeditems_canoniek ON nz_feeditems (canonieke_url);
CREATE INDEX nz_feeditems_uitgever ON nz_feeditems (uitgever_id, gepubliceerd DESC);
CREATE INDEX nz_feeditems_titelsleutel ON nz_feeditems (titel_sleutel);
CREATE UNIQUE INDEX nz_feeditems_extern ON nz_feeditems (adapter, extern_id) WHERE extern_id IS NOT NULL;

CREATE TABLE nz_adapter_status (
  adapter text PRIMARY KEY,                    -- 'gdelt'
  aan boolean NOT NULL DEFAULT false,
  instellingen jsonb NOT NULL DEFAULT '{}',    -- zoekvraag, talen, landen, batchgrootte
  checkpoint jsonb NOT NULL DEFAULT '{}',
  laatste_run_at timestamptz,
  laatste_fout text,
  laatste_aantal integer,
  totaal integer NOT NULL DEFAULT 0
);

-- Fase 2: meldingen in de app. groep_sleutel bundelt (één ongelezen melding "N nieuwe bronnen wachten").
CREATE TABLE nz_meldingen (
  id bigserial PRIMARY KEY,
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  soort text NOT NULL,
  titel text NOT NULL,
  tekst text NOT NULL DEFAULT '',
  link text,
  groep_sleutel text,
  aantal integer NOT NULL DEFAULT 1,
  gelezen_at timestamptz,
  aangemaakt_at timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX nz_meldingen_groep ON nz_meldingen (gebruiker, groep_sleutel) WHERE gelezen_at IS NULL AND groep_sleutel IS NOT NULL;
CREATE INDEX nz_meldingen_ongelezen ON nz_meldingen (gebruiker) WHERE gelezen_at IS NULL;

-- Fase 3: configuratie per AI-functie, met versiegeschiedenis.
CREATE TABLE nz_ai_taakconfig (
  taak text PRIMARY KEY,
  aan boolean NOT NULL,
  modus text NOT NULL CHECK (modus IN ('automatisch', 'op-verzoek', 'uit')),
  provider text NOT NULL,
  model text NOT NULL,
  instructies text NOT NULL DEFAULT '',        -- aanvullend; de vaste regels gaan altijd voor
  trigger jsonb NOT NULL DEFAULT '{}',         -- bv. {"interval_minuten": 60, "batch": 20}
  budget_usd numeric NOT NULL,                 -- maandbudget voor deze functie
  max_uitvoer integer NOT NULL,
  versie integer NOT NULL DEFAULT 1,
  gewijzigd_door uuid REFERENCES nz_gebruikers ON DELETE SET NULL,
  gewijzigd_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE nz_ai_taakversies (
  taak text NOT NULL,
  versie integer NOT NULL,
  config jsonb NOT NULL,
  gewijzigd_door uuid REFERENCES nz_gebruikers ON DELETE SET NULL,
  gewijzigd_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (taak, versie)
);

-- Afgeleide gegevens per artikel (classificatie, belang, breaking, samenvatting).
CREATE TABLE nz_artikel_analyse (
  artikel bigint PRIMARY KEY REFERENCES nz_feeditems ON DELETE CASCADE,
  onderwerpen text[] NOT NULL DEFAULT '{}',
  belang numeric,
  breaking boolean NOT NULL DEFAULT false,
  breaking_reden text,
  samenvatting text,
  bron jsonb NOT NULL DEFAULT '{}',            -- per veld: taak, model, prompt_versie
  bijgewerkt_at timestamptz NOT NULL DEFAULT now()
);

-- Fase 4: signalen. Expliciet (volgen, leuk, niet_interessant, verbergen) weegt zwaarder dan impliciet (open, zoek).
CREATE TABLE nz_signalen (
  id bigserial PRIMARY KEY,
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  soort text NOT NULL CHECK (soort IN ('volgen', 'leuk', 'niet_interessant', 'verbergen', 'open', 'zoek')),
  scope text NOT NULL CHECK (scope IN ('artikel', 'verhaal', 'onderwerp', 'uitgever', 'term')),
  doel text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  ongedaan_at timestamptz
);
CREATE INDEX nz_signalen_gebruiker ON nz_signalen (gebruiker, at DESC);

CREATE TABLE nz_relevantie (
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  artikel bigint NOT NULL REFERENCES nz_feeditems ON DELETE CASCADE,
  score numeric NOT NULL CHECK (score BETWEEN 0 AND 1),
  redenen text[] NOT NULL DEFAULT '{}',
  model text,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gebruiker, artikel)
);

CREATE TABLE nz_geleerde_voorkeuren (
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('onderwerp', 'uitgever', 'term')),
  doel text NOT NULL,
  gewicht numeric NOT NULL CHECK (gewicht BETWEEN -1 AND 1),
  uitleg text NOT NULL DEFAULT '',
  bron text NOT NULL DEFAULT 'regels' CHECK (bron IN ('regels', 'ai', 'gebruiker')),
  vastgezet boolean NOT NULL DEFAULT false,    -- door de gebruiker aangepast: niet automatisch overschrijven
  bijgewerkt_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gebruiker, scope, doel)
);

CREATE TABLE nz_interessevoorstellen (
  id bigserial PRIMARY KEY,
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  titel text NOT NULL,
  uitleg text NOT NULL,
  voorbeelden bigint[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'gevolgd', 'afgewezen')),
  aangemaakt_at timestamptz NOT NULL DEFAULT now()
);

-- Fase 5: verhaallijnen (gevolgde verhalen en brede interesses) met versies van de afbakening.
CREATE TABLE nz_verhaallijnen (
  id bigserial PRIMARY KEY,
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  titel text NOT NULL CHECK (length(titel) BETWEEN 1 AND 200),
  omschrijving text NOT NULL DEFAULT '',
  soort text NOT NULL DEFAULT 'verhaal' CHECK (soort IN ('verhaal', 'interesse')),
  verhaal_ref text,                            -- voorbeeldset-verhaal, bv. 'oorlog-oekraine'
  status text NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'opgeslagen')),
  versie integer NOT NULL DEFAULT 1,
  voorbeelden_aantal smallint NOT NULL DEFAULT 5,
  aangemaakt_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gebruiker, verhaal_ref)
);
CREATE TABLE nz_verhaallijn_versies (
  verhaallijn bigint NOT NULL REFERENCES nz_verhaallijnen ON DELETE CASCADE,
  versie integer NOT NULL,
  afbakening jsonb NOT NULL,                   -- {omvat:[], uitgesloten:[], trefwoorden:[], uitsluiten:[]}
  bron text NOT NULL CHECK (bron IN ('voorlopig', 'ai-concept', 'gebruiker')),
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (verhaallijn, versie)
);
CREATE TABLE nz_artikel_koppelingen (
  verhaallijn bigint NOT NULL REFERENCES nz_verhaallijnen ON DELETE CASCADE,
  artikel bigint NOT NULL REFERENCES nz_feeditems ON DELETE CASCADE,
  bron text NOT NULL CHECK (bron IN ('regel', 'ai', 'gebruiker')),
  zekerheid numeric NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'actief' CHECK (status IN ('actief', 'afgewezen')),
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (verhaallijn, artikel)
);

-- Levende dossiers: kort overzicht, gebeurtenissen met bewijs, en verfijningen. Geladen uit de database.
CREATE TABLE nz_dossiers (
  sleutel text PRIMARY KEY,                    -- 'verhaallijn:<id>' of 'verhaal:<id>'
  titel text NOT NULL,
  overzicht text NOT NULL DEFAULT '',
  startdatum date,
  onzeker text NOT NULL DEFAULT '',
  versie integer NOT NULL DEFAULT 0,
  laatste_artikel_at timestamptz,              -- tot hier verwerkt (incrementeel bijwerken)
  model text,
  bijgewerkt_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE nz_dossier_gebeurtenissen (
  id bigserial PRIMARY KEY,
  dossier text NOT NULL REFERENCES nz_dossiers ON DELETE CASCADE,
  datum date NOT NULL,
  titel text NOT NULL,
  tekst text NOT NULL DEFAULT '',
  belangrijk boolean NOT NULL DEFAULT false,
  bewijs jsonb NOT NULL DEFAULT '[]',          -- [{artikel, url, titel, bron, datum}]
  herkomst text NOT NULL DEFAULT 'automatisch' CHECK (herkomst IN ('automatisch', 'verfijning', 'voorbeeldset')),
  aangemaakt_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX nz_dossier_gebeurtenissen_dossier ON nz_dossier_gebeurtenissen (dossier, datum);
CREATE TABLE nz_dossier_verfijningen (
  id bigserial PRIMARY KEY,
  dossier text NOT NULL REFERENCES nz_dossiers ON DELETE CASCADE,
  vraag text NOT NULL,
  tekst text NOT NULL DEFAULT '',
  bronnen jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'wachtend' CHECK (status IN ('wachtend', 'klaar', 'mislukt')),
  taak_id bigint REFERENCES nz_ai_taken ON DELETE SET NULL,
  gebruiker uuid REFERENCES nz_gebruikers ON DELETE SET NULL,
  aangemaakt_at timestamptz NOT NULL DEFAULT now()
);
-- Impact van één artikel ten opzichte van het dossier: nieuw of herhaling, en wat het verandert.
CREATE TABLE nz_artikel_impact (
  artikel_ref text NOT NULL,                   -- Item.id: 'feed-123' of een voorbeeldset-id
  dossier text NOT NULL,
  nieuw boolean NOT NULL,
  ernst text NOT NULL CHECK (ernst IN ('klein', 'middel', 'groot')),
  wat_verandert text NOT NULL,
  voor_wie text NOT NULL DEFAULT '',
  onzeker text NOT NULL DEFAULT '',
  vergeleken_met jsonb NOT NULL DEFAULT '[]',  -- gebeurtenissen uit het dossier waarmee vergeleken is
  model text,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (artikel_ref, dossier)
);

-- Fase 6: secties van Vandaag per gebruiker, en gebruik van acties voor adaptieve snelkoppelingen.
CREATE TABLE nz_secties (
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  id text NOT NULL,
  titel text NOT NULL,
  soort text NOT NULL CHECK (soort IN ('breaking', 'volgen', 'nederland', 'wereld', 'lokaal', 'interesses', 'eigen')),
  filter jsonb NOT NULL DEFAULT '{}',          -- eigen secties: {onderwerpen:[], zoektermen:[]}
  volgorde smallint NOT NULL,
  verborgen boolean NOT NULL DEFAULT false,
  ingeklapt boolean NOT NULL DEFAULT false,
  aantal smallint NOT NULL DEFAULT 5 CHECK (aantal BETWEEN 1 AND 30),
  ai_instructies text NOT NULL DEFAULT '',
  PRIMARY KEY (gebruiker, id)
);
CREATE TABLE nz_actiegebruik (
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  scherm text NOT NULL,
  actie text NOT NULL,
  aantal integer NOT NULL DEFAULT 0,
  score numeric NOT NULL DEFAULT 0,            -- frequentie met verval
  laatst_at timestamptz NOT NULL DEFAULT now(),
  vastgepind boolean NOT NULL DEFAULT false,
  PRIMARY KEY (gebruiker, scherm, actie)
);
CREATE TABLE nz_snelkoppelingen (
  gebruiker uuid NOT NULL REFERENCES nz_gebruikers ON DELETE CASCADE,
  scherm text NOT NULL,
  acties text[] NOT NULL DEFAULT '{}',          -- huidige vaste posities
  bijgewerkt_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gebruiker, scherm)
);

ALTER TABLE nz_instellingen
  ADD COLUMN sortering text NOT NULL DEFAULT 'nieuwste' CHECK (sortering IN ('nieuwste', 'relevant')),
  ADD COLUMN afbeeldingen boolean NOT NULL DEFAULT false,
  ADD COLUMN lettergrootte text NOT NULL DEFAULT 'normaal' CHECK (lettergrootte IN ('klein', 'normaal', 'groot')),
  ADD COLUMN geschiedenis boolean NOT NULL DEFAULT false;
