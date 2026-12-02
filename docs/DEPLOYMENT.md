# Deployment

**Status: gebouwd, nog nooit uitgevoerd.** Lokaal getest: build, migraties, standalone server, healthcheck en de worker met alleen zijn eigen dependencies; `docker build` zelf niet (geen Docker in de ontwikkelomgeving). De workflow werkt pas als de server ([SERVER_SETUP](SERVER_SETUP.md)) en GitHub ([OWNER_SETUP](OWNER_SETUP.md)) zijn ingericht. Werkwijze en scripts volgen helpout.

## Beleid (vastgesteld 27 november 2026)

- Alleen branch `main`. Wijzigingen worden direct op `main` gecommit en gepusht.
- Een push start **geen** workflow, ook geen checks. Dat spaart Actions-minuten.
- Productie gaat alleen live als de eigenaar zelf **Deploy NewsZoom** start (GitHub → Actions → Deploy NewsZoom → Run workflow → main). Die rolt alle commits sinds de vorige release in één keer uit.

## Wat de workflow doet

1. Checks: `npm ci`, lint, typecheck, tests, `next build`. Faalt er iets, dan verandert er niets op de server.
2. Configuratie controleren: secrets en variables aanwezig, SSH met vaste hostkey.
3. Precies deze commit uploaden naar `/srv/newszoom/app/releases/COMMIT`.
4. Op de server via `scripts/deploy.sh`: image bouwen, schemadump maken, migreren als rol `newszoom`, `NZ_TAG` omzetten, containers starten: `app` (Next.js) en `ingest` (feeds en koersen).
5. `/api/health` lokaal en publiek controleren op de juiste commit. Pas dan wordt `/srv/newszoom/deploy/last-successful` bijgewerkt.
6. Bij een fout: vorige tag en compose terugzetten en opnieuw starten. De database wordt nooit automatisch teruggezet.

## Bestanden

| Bestand | Rol |
| --- | --- |
| `.github/workflows/deploy.yml` | Handmatige workflow: checks, upload, deploy, controle van buitenaf |
| `scripts/deploy.sh` | Draait op de server als `deploy`: build, dump, migratie, start, health, terugdraaien bij fout |
| `deploy/docker-compose.yml` | `app` op `127.0.0.1:${NZ_APP_PORT}` (384 MiB) en `ingest` (192 MiB), netwerk `supabase_default` |
| `scripts/ingest-worker.mjs` | Feeds uit `data/feeds.json` elke 20 minuten, koersen elke 6 uur |
| `Dockerfile` | Next.js standalone, met `scripts/` en `db/migrations/` |
| `src/app/api/health/route.ts` | `{status, commit}` plus databasecheck |
| `scripts/migrate.mjs` | Past `db/migrations/*.sql` toe, bijgehouden in `nz_migraties` |

## Oude releases

`deploy.sh` bewaart de huidige en de drie vorige releasemappen. Docker-images ruimt hij niet op. Doe dat af en toe als root, alleen voor NewsZoom:

~~~bash
docker images newszoom-app --format '{{.Tag}} {{.CreatedSince}}'
~~~

~~~bash
docker rmi newszoom-app:OUDE_TAG
~~~

Houd de huidige (`/srv/newszoom/app/.env`) en de vorige tag.

## Na de eerste release

- Inloggen: open https://newszoom.craftstudio.work en log in met je craftstudio-account.
- Ingest controleren (als root): `newszoom-stack logs` toont per bron `{"nieuw":…}` of een fout. In de app: Ontdekken → Lokaal → Bronnen in dit gebied.
- Instelbaar in `.env.newszoom` (optioneel): `NZ_INGEST_MINUTEN` (standaard 20), `NZ_KOERS_UREN` (6), `NZ_BEWAAR_DAGEN` (60), `NZ_USER_AGENT`. Na wijzigen: `newszoom-stack up`.
- Nieuwe feed toevoegen: in de app via **Menu → Bronnen** (per doel, met Bron toevoegen), of vast in `data/feeds.json` (committen en deployen). Zie [BRONNEN](BRONNEN.md).
- Na een release: open **Menu → Bronnen** en controleer dat de feeds werken en de laatste ophaalronde recent is.
- AI-achtergrond: zet `OPENAI_API_KEY` (en eventueel `ANTHROPIC_API_KEY`) volgens [SERVER_SETUP §5.1](SERVER_SETUP.md#51-geheimen), dan `newszoom-stack up`. Provider, model en budget wijzig je in **Menu → AI en budget**. In de logs van de worker staat per opdracht `achtergrond … klaar` met de kosten, of `MISLUKT` met de reden.

## 0.4.0

- Zet vóór de deploy `NZ_BEHEERDERS` in `.env.newszoom` (jouw craftstudio-e-mailadres), anders kan niemand de AI-instellingen en het bronbeleid wijzigen.
- Migratie `0008` keurt de bestaande feeds goed met besluit "migratie". Controleer ze na de deploy in **Menu → Bronnen beoordelen → Bij migratie goedgekeurd**.
- Controles zonder uitrol (handmatig, kost Actions-minuten): `gh workflow run ci.yml --repo works0nmymachine/NewsZoom --ref main`.
- Na de deploy: **Menu → Monitoring** toont de hartslag van ingest en AI-wachtrij; **Menu → AI Control Center** per functie **Test uitvoeren**.

## 0.5.0

- Migraties `0011` (verhaalaanpassingen), `0012` (bronsuggesties) `0013` (eigen instrumenten, live marktbeeld) `0014` (instrumenten via Yahoo Finance) `0015` (samenvattingen van onderwerpen) `0016` (nieuw Pathé-adres) `0017` (bron handmatig aangepast) `0018` (eigen interesse als groeiend dossier) en `0019` (straat en plaats bij verkeersmeldingen) horen ook bij 0.5.0; `0032` voegt rijrichting en wegnummers uit OpenStreetMap toe en laat lopende meldingen één keer opnieuw opzoeken. De worker zoekt straat en plaats op bij OpenStreetMap Nominatim (hooguit twintig per ronde, ruim een seconde ertussen, blijvend bewaard); dat vraagt uitgaand verkeer naar nominatim.openstreetmap.org. Na de deploy maakt de worker de standaardbronnen voor verkeer (NDW), evenementen (Gemeente Amsterdam, RAI, I amsterdam) en films (Pathé Tuschinski) zelf aan, goedgekeurd; zie [BRONNEN](BRONNEN.md#standaardbronnen). Yahoo Finance is een onofficiële bron zonder garantie; valt hij weg, dan blijven de Nasdaq-reeksen werken en ontbreken de Europese indices in het marktbeeld; ook de aandelenkoersen en het beursnieuws op de index- en aandeelpagina's komen dan niet (de pagina zegt dat). De samenstelling van de indices staat in `data/indices.json` en verandert niet vanzelf; vernieuwen met `node scripts/indices-samenstelling.mjs` en committen.
- Migraties `0009` (bronnen, bestemmingen, agenda, verkeer, modelregister, instructies, RLS) en `0010` (sortering Belang) draaien in `deploy.sh`. `0009` zet RLS aan op alle `nz_`-tabellen; de app en worker werken zonder lezer-instelling zoals voorheen. Controleer na de deploy dat de app-rol geen superuser of `BYPASSRLS` is, anders is de lezer-isolatie (`alsGebruiker`) alleen een extra filter:

~~~bash
docker exec newszoom-app-1 node -e "const {Client}=require('pg');const c=new Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query('select rolsuper, rolbypassrls from pg_roles where rolname=current_user')).then(r=>{console.log(r.rows[0]);c.end()})"
~~~

- De worker haalt nu ook grote NDW-bestanden op (planning ~15 MB gzip). `docker-compose.yml` geeft de ingest-container 512 MB (`NODE_OPTIONS=--max-old-space-size=384`); lokaal gemeten piek ~360 MB.
- Na de deploy, als beheerder: **Menu → Bronnen → Bron toevoegen** → "Rijkswaterstaat" → kies de koppelingen (bijvoorbeeld afsluitingen en planning) met bestemming Agenda → Bereikbaarheid (en eventueel Vandaag → Lokaal) → vink *uitgever direct goedkeuren* aan → Opslaan. Doe hetzelfde voor Melkweg (Uitgaan) en Pathé Tuschinski (Films). Zonder bronnen tonen de agenda-schermen de voorbeeldset met een melding.
- **Menu → AI Control Center → Modellen → Beschikbare modellen ophalen** controleert welke modellen de providers aanbieden (vraagt de API-keys). Vul ontbrekende prijzen in met bron.
- Optioneel: `NS_API_KEY` en `TMDB_API_KEY` ([SERVER_SETUP §5.1](SERVER_SETUP.md#51-geheimen)).


## Geplande samenvattingen (vanaf migratie 0020)

- De ingest-worker plant iedere dag om **06:00, 12:00 en 18:00 Europe/Amsterdam** een idempotente ronde, onafhankelijk van bezoeken aan de app. Tijdszone en zomertijd worden met `Intl.DateTimeFormat` bepaald.
- Migratie `0020_samenvatting_rondes.sql` bewaart de geplande en handmatige rondes. De bestaande `nz_ai_taken`-wachtrij voert de samenvattingen uit en `nz_bundel_samenvattingen` bewaart de teksten.
- De ronde kijkt naar de laatste 24 uur van artikelen van **goedgekeurde uitgevers**, bundelt sterk overeenkomstige artikelen van minimaal twee verschillende uitgevers, en zet maximaal 80 groepen in de AI-wachtrij. De samenvatting gebruikt hooguit zes artikelen per groep.
- Al opgeslagen groepen worden hergebruikt. Een gewijzigde groep met extra artikel-id's krijgt een nieuwe cache-sleutel.
- Op **Vandaag** kan de lezer ook expliciet **Samenvattingen vernieuwen** kiezen; maximaal één handmatige ronde per gebruiker per vijf minuten. Vóór deze ronde worden RSS-bronnen opnieuw gecontroleerd als de laatste geslaagde feedronde meer dan vijf minuten geleden was. Ook geplande rondes werken zo. Parallelle feedrondes worden in hetzelfde workerproces samengenomen.
- De status op Vandaag vermeldt wanneer de ronde is gepland en hoeveel AI-taken nog niet klaar zijn. Het afronden van de planning betekent **niet** dat alle teksten klaar zijn.
- De samenvattingsfunctie moet aanstaan, een ondersteunde provider en werkende API-key hebben en binnen het ingestelde AI-budget blijven. Bij uitgeschakelde AI of onvoldoende budget worden geen fictieve teksten getoond. De worker registreert fouten; een volgende ronde kan nieuwe bundels opnieuw aanbieden.
- Bestaande losse berichten blijven zichtbaar; voor groepen zonder samenvatting kan de detailpagina haar bestaande gedrag gebruiken. **Er wordt geen algemene nieuwssamenvatting van alle berichten gefabriceerd.**
- Test na handmatige deploy: controleer `nz_samenvatting_rondes`, `nz_ai_taken` (`taak = 'samenvatting'`) en `nz_bundel_samenvattingen`. Controleer een cachehit door een reeds samengevatte bundel opnieuw te openen.


## Logica eerst: bundelen zonder AI

- Artikelen herkennen en bundelen gebeurt met regels (titeloverlap, bronidentiteit en tijd), **ook zonder AI-provider of API-key**. Een geplande ronde wordt dan niet als mislukt geregistreerd: er komen alleen geen inhoudelijke AI-samenvattingen.
- De detailpagina toont bij een ontbrekende AI-samenvatting hoogstens drie unieke fragmenten uit de reeds beschikbare feedbeschrijvingen, telkens met de **oorspronkelijke bron**. Dit is uitdrukkelijk een *bronnenoverzicht*, geen onafhankelijke verificatie of synthetische samenvatting; ontbreekt broninhoud, dan verzint de app niets.
- Openen van de berichtpagina start zelf geen nieuwe AI-samenvatting. Inhoudelijke samenvattingen ontstaan via de automatische rondes en de expliciete handmatige verversing.
- **Vandaag** toont het tijdstip van de laatste afgeronde ronde met datum (Nederlandse tijd), de resterende AI-taken en of de ronde alleen zonder AI heeft gebundeld.
- Let op: de onderliggende kopgebaseerde bundeling is conservatief en kan anders geformuleerde berichten missen. Er wordt niet beweerd dat bronnen het eens zijn of dat ze onafhankelijk zijn gecontroleerd.


## Lokale tijd en zonafhankelijk thema

- Op **Vandaag** toont `Laatste update` de kloktijd en datum in de taalnotatie en tijdzone van het **apparaat**. De server gebruikt als tijdelijke eerste weergave Nederlands en Amsterdamse tijd; daarna volgt de apparaatnotatie. Het tijdstip in de database blijft UTC (`timestamptz`).
- De standaardweergave is **Automatisch op basis van zon**. Hiervoor gebruikt NewsZoom uitsluitend de coördinaten van het in de app gekozen **lokale nieuwsgebied** (bij ontbreken Amsterdam), niet de GPS-locatie. De zonsopkomst en zonsondergang worden lokaal met een astronomische benadering berekend, zonder API-kosten of locatiepermissie.
- Bij het openen van de app berekent de server het thema al voor de eerste pagina. De browser controleert daarna elke minuut opnieuw en na terugkeer uit de achtergrond. Handmatig **Licht**, **Donker** en **Zoals systeem** blijven als expliciete keuzes beschikbaar.
- Bij uitzonderlijke locaties zonder berekenbare opkomst/ondergang geldt de systeemvoorkeur. Wil je dat het thema van je **actuele GPS-positie** afhangt in plaats van je gekozen regio, dan vereist dat een afzonderlijke toestemmingsoptie; deze implementatie vraagt daar bewust niet om.


## Finance — nieuws, bronbundels en samenvattingen (migratie 0021)

- `0021_finance_nieuws.sql` bewaart de **gedeelde samenvattingscache per Finance-scope** en de **expliciet gekozen Finance-interesses per account**.
- Finance-hoofdpagina: algemeen financieel nieuws wordt bij de bestaande vaste rondes om **06:00, 12:00 en 18:00 Europe/Amsterdam** ververst, zonder dat iemand de app opent. De bestaande wekelijkse marktbeeld-/koersduiding blijft daarnaast bestaan.
- Per index (`/finance/index/...`), fonds/aandeel (`/finance/aandeel/...`) en instrument (`/finance/...`) worden bronartikelen op basis van naam, ticker en feedbeschrijving met regels gezocht. De app start **niet vanzelf AI** bij openen.
- **Nu analyseren** vernieuwt alleen de desbetreffende scope. **Bewaar als interesse** neemt de scope voortaan op in het 06/12/18-ritme. Een gewone koers-watchlist veroorzaakt geen dagelijkse AI-analyse. **Interesse uitzetten** verwijdert uitsluitend deze automatische nieuwsverwerking.
- De selectie gebruikt alleen bestaande artikelen van **goedgekeurde uitgevers**. Dubbele nieuwsfeiten worden op koppen en tijd gegroepeerd met alle bronlinks. AI-samenvatting wordt per scope in de bestaande budgetbewuste `samenvatting`-wachtrij uitgevoerd en met de artikel-ID's in de DB opgeslagen. Een gewijzigde set maakt de samenvatting ongeldig; nieuwe tekst wordt op de achtergrond gemaakt. Bij geen AI toont de app de bronartikelen zonder een fictieve samenvatting.
- De Finance-AI-instructie maakt expliciet **geen causaal verband tussen nieuws en koersbewegingen zonder bewijs**. Yahoo Finance blijft een afzonderlijke onofficiële koers/nieuwsbron; alleen artikelen in `nz_feeditems` van goedgekeurde uitgevers worden in de AI-prompt opgenomen.
- De pagina's tonen de datum en tijd van de laatste gecontroleerde en samengevatte scope, lokaal weergegeven op het apparaat.
- Test na handmatige deploy zowel `nz_finance_nieuws`, `nz_finance_interesses` als de `nz_ai_taken` met `sleutel LIKE 'finance:%'`. Bezoek van een niet-gevolgd aandeel mag geen automatische AI-taak aanmaken.
