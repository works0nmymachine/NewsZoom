# Build log

## 2026-12-01: Bereikbaarheid gegroepeerd en lokaal geprioriteerd

- Prominente tabbladen **Auto / weg** en **OV**.
- Meldingen binnen het ingestelde gebied en de straal staan vóór gevolgde wegen erbuiten.
- Meldingen zijn per verstoringstype gegroepeerd met aantallen; obstakels zijn standaard ingeklapt.
- Bestaande filters, ontdubbeling en de limiet voor Meer meldingen zijn behouden. Geen deploy uitgevoerd.

## 2026-11-27: repo-basis en serverdraaiboek

- helpout en todoist-lite bekeken als voorbeeld voor server, GitHub en docs.
- Toegevoegd: `AGENTS.md`, `CLAUDE.md`, `.gitignore`, `.env.example`, [SETUP](SETUP.md), [SERVER_SETUP](SERVER_SETUP.md), [OWNER_SETUP](OWNER_SETUP.md), [DEPLOYMENT](DEPLOYMENT.md).
- Besluiten vastgelegd: domein, opslag op de gedeelde server, account via craftstudio-login, alleen `main`, handmatig deployen zonder workflow bij push.

### Status

Alleen documentatie. Geen code, database, workflow, serverwijziging of deployment. Het draaiboek is niet op de server getest; de serverwaarden komen uit de helpout-inventaris van 17 november 2026 en moeten opnieuw gemeten worden (SERVER_SETUP §0).

### Volgende stap

Eigenaar: server, Cloudflare en GitHub inrichten volgens OWNER_SETUP, en de inhoud voor de eerste proef kiezen. Claude: app-skelet met healthroute, Dockerfile en handmatige deployworkflow.

## 2026-11-27: Capacitor en app-skelet

- Besluit: Capacitor-app als schil die de live site laadt (`work.craftstudio.newszoom`); de schil komt later.
- App-skelet: Next.js 16.4.6 standalone, startpagina "in aanbouw", PWA-manifest en iconen, CSP met nonce, `/api/health`, migratiescript.
- Deploy: `Dockerfile`, `deploy/docker-compose.yml`, `scripts/deploy.sh` en workflow **Deploy NewsZoom** (alleen `workflow_dispatch`).

### Getest

Lokaal met PostgreSQL 16: migratie, lint, typecheck, build. De standalone server geeft `/api/health` → `{"status":"ok","commit":…}`, CSP-header aanwezig, manifest en iconen bereikbaar, geen browserfouten op mobiel formaat.

### Niet getest

`docker build` (geen Docker in de ontwikkelomgeving), de workflow en `deploy.sh` op de server. Dat gebeurt bij de eerste release, na de serverinrichting.

## 2026-11-27: alle bouwfases

Op verzoek van de eigenaar zijn alle fases achter elkaar uitgevoerd.

| Fase | Resultaat |
| --- | --- |
| Inhoud | Echte berichten en dossiers voor Oekraïne, Israël–Gaza, Jensen Huang/Nvidia, Vandaag (NL en Wereld), Amsterdam (7 verhalen, dossier over de OLVG-spoedzorg), Finance en Agenda, verzameld met webzoekopdrachten. Samenvattingen in eigen woorden, met links. |
| Inloggen | craftstudio-account via Supabase password grant; eigen sessies (alleen tokenhash in de database); lokale testlogin alleen buiten productie. |
| MVP | Vandaag, Mijn Nieuws, Ontdekken (Nederland, Wereld, Lokaal: Amsterdam met Noord, Nieuw-West en Weesp, inclusief melding bij beperkte dekking), verhaalpagina met vier achtergrondlagen en Sinds je laatste bezoek, Wat verandert dit?, correcties, Mijn filters, Waarom zie ik dit?, Breed overzicht, eigen interesses met voorproef, Bronnen in dit gebied en Bron toevoegen. |
| Ingest | `scripts/ingest-worker.mjs`: 14 feeds (NOS, NU.nl, Parool, BBC, Al Jazeera, Kyiv Independent, TechCrunch, Nvidia, Databricks e.a.), conditionele requests, ontdubbelen, bijwerken bij wijziging, bronstatus, koersen. AT5 (404) en gemeente Amsterdam (403) hebben geen werkende feed en tonen een mislukte controle. |
| Finance | Watchlist, koersgrafiek met nieuwsmarkeringen, koerswijziging per bericht (1/5 handelsdagen, 24 uur/7 dagen), benchmark Nasdaq-100, Wat wist de markt al?, marktbeeld. Echte koersen van Nasdaq en CoinGecko. |
| Agenda | Vandaag/Deze week/Later met verstoringen (gepland of actueel), categorieën aan/uit, evenement en podium volgen/verbergen (specifiek gaat voor categorie), Uitagenda per stad of land met periode, deelwoordzoeken en filters, Films. |
| Android | Capacitor-project (`work.craftstudio.newszoom`) dat de live site laadt, eigen iconen, handmatige APK-workflow met ondertekening via secrets. |

### Getest

- 38+ unittests: filterregels, interesses, feedparser, koersmeting (inclusief beursuren, openingssprong, weekend, crypto), agenda (periodes, zoeken, voorrang), craftstudio-login met nep-fetch, en een controle van de hele voorbeeldset.
- Productiebuild als standalone server met PostgreSQL 16: alle 14 pagina's geven 200 zonder horizontale scroll op telefoonformaat en zonder consolefouten (CSP actief). Doorlopen: verhaal volgen, onderwerp verbergen (verhaal blijft zichtbaar), Breed overzicht, Mijn filters, Waarom zie ik dit?, bron voorstellen, interesse met voorproef, watchlist, evenement volgen.
- Ingest-worker lokaal tegen echte feeds, en apart met alleen zijn eigen dependencies (zoals in de container).
- Nvidia-feiten in de voorbeeldset (vertrek en terugkeer van Huang) nagelopen via TechCrunch, Al Jazeera en AP; de koersdata bevestigen +31,5% op 23 november.

### Niet getest

- `docker build`, de deployworkflow en `deploy.sh` op de server (geen Docker en geen SSH in de ontwikkelomgeving).
- Inloggen met een echt craftstudio-account.
- De APK-build (geen Android SDK lokaal).

### Bekende beperkingen

- De voorbeeldset is een momentopname van 27 november 2026. Feedberichten worden niet automatisch aan verhalen gekoppeld en hebben geen eigen achtergrond.
- Amsterdam: Parool-artikelen zijn alleen op kop en RSS-gegevens samengevat; de correctie in het OLVG-dossier is een gelabeld voorbeeld (geen echte correctie gevonden). De correcties bij Oekraïne, Israël–Gaza en Nvidia zijn echt.
- Bronnen in de voorbeeldset: niet alle grote titels waren doorzoekbaar (o.a. Reuters, NRC, Volkskrant). Waar alleen een datum bekend was, staat 12:00 als tijd.
- Marktbeeld: de cijfers komen uit de bronnen; de bijdrage per bedrijf aan de index is niet berekend.

## 2026-11-27: serverinrichting en eerste release

- Eigenaar heeft de server ingericht volgens SERVER_SETUP §0–§9 en de GitHub-environment `production` gezet (secrets via `ssh … | gh secret set`).
- Eerste release via de workflow Deploy NewsZoom: geslaagd volgens de eigenaar. Van buitenaf gecontroleerd: `https://newszoom.craftstudio.work/api/health` geeft `{"status":"ok","commit":"e35ded8…"}`, `/` stuurt door naar `/inloggen`, CSP en HSTS aanwezig.
- Tijdens de inrichting is het root-wachtwoord per ongeluk in een terminal en de chat beland; de eigenaar heeft het gewijzigd. Inloggen als root met een SSH-sleutel in plaats van een wachtwoord staat nog open.
- Nog niet bevestigd: inloggen met een echt craftstudio-account, ingest-logs op de server, §10 backup- en hersteltest, §11 regressiecontrole na de release.

## 2026-11-28: UI/UX-ronde 0.2.0

Op verzoek van de eigenaar is de app van alle kanten bekeken op actualiteit, filteren, navigatie, uiterlijk en bronnen, met de principes uit de andere repo's (helpout, TodoApp, boodschappenlijstje, Stek, MovieMate, Nomi, BookSearch, FlightWatch, TripForge, Huisboek). De eigenaar keurde de lijst goed ("Bouw alles"). Details: [CHANGELOG](../CHANGELOG.md).

### Wat er mis was

- Vandaag toonde op 28 november alleen berichten van 22–27 november: de voorbeeldset had belang 2–3, feedberichten altijd 1, zonder tijdsverval.
- Feedberichten hadden geen onderwerp en geen verhaal. Filteren op onderwerp en Volg dit verhaal werkten alleen op de 58 handmatige berichten.
- Hetzelfde nieuws van meerdere bronnen stond los onder elkaar. 14 feeds, waarvan landelijk alleen NOS en NU.nl.
- Elke filterklik herlaadde de pagina en sprong naar boven, zonder Ongedaan maken. Kaarten hadden vier knoppen. Uitloggen stond in elke kop.

### Gebouwd

| Onderdeel | Waar |
| --- | --- |
| Onderwerpen en verhaalkoppeling op trefwoorden | `src/lib/herkenning.ts`, `koppel` per verhaal in `data/mvp/*.json` |
| Tijdsverval, bundeling, spreiding | `src/lib/rangorde.ts`, `src/lib/selectie.ts` |
| 30 feeds, afbeeldingen, categorieën, RSS 1.0, ruisfilter, ophaallogboek | `data/feeds.json`, `scripts/feed-parser.mjs`, `scripts/ingest-worker.mjs`, migratie `0006` |
| Kaart met ⋯-paneel, Meer/Minder/Verbergen zonder paginasprong met Ongedaan maken | `src/components/bericht-kaart.tsx`, `kaart-menu.tsx`, `meldingen.tsx`, `regelWijzigen` |
| Versheid en verversen | `bijgewerkt.tsx`, `verversen.tsx`, `/api/nieuw`, `nz_bezoeken` |
| Navigatie | `nav.tsx` (SVG-iconen, tabgeheugen, zijbalk), `hoofd-menu.tsx`, `terug-knop.tsx` |
| Zoeken en filters | `/ontdekken` (zoekbalk onderin, filterpaneel) |
| Nieuwe pagina's | `/start`, `/instellingen`, `/bronnen` |
| Agenda en Finance | Lopende tentoonstellingen apart, acties zonder paginasprong; feednieuws per instrument |
| Browsercontrole | `scripts/browser-check.mjs` (`npm run browser`) |

### Eigen keuzes

- **Geen taalmodel.** Onderwerpen en koppelingen komen uit vaste trefwoorden. Bij twijfel geen koppeling (principe uit Stek en BookSearch). 29% van 682 feedberichten kreeg geen onderwerp; filters op onderwerp gelden daar niet, en het paneel zegt dat.
- **Afbeeldingen direct van de uitgever**, lazy en zonder referrer, zoals MovieMate. De eigenaar beantwoordde de vraag niet; dit is de eenvoudigste optie. Nadeel: de uitgever ziet het IP-adres van de lezer. Alternatief: via de eigen server laden (niet gebouwd).
- **Feedbelang**: 1, +0,5 bij een gekoppeld verhaal, +0,5 bij een herkend onderwerp. Berichten zonder herkenbaar onderwerp zijn vaak achtergrond of vermaak en zakken daardoor iets.
- **Bundelen** alleen bij hetzelfde adres of minstens 3 gedeelde kernwoorden (60% van de kortste kop) binnen 36 uur. Op 610 echte berichten: 34 bundels, geen foute gevonden bij handmatige controle. Engelse en Nederlandse koppen over hetzelfde nieuws worden niet gebundeld.
- **Zoeken negeert verberg-regels** en labelt die berichten (Nomi, MovieMate). Breed overzicht zit nu in het filterpaneel.
- **3× Minder-voorstel** telt verhalen met Minder of Verbergen die een onderwerp delen. Een onderwerpregel komt alleen na een tik op het voorstel.
- **Geen skeletons per kaart**, wel één laadscherm (`loading.tsx`) en bezig-staten op knoppen, in lijn met helpout.
- **Pushmeldingen, offline-modus en native Android-terugknop/delen zijn niet gebouwd.** Web Push werkt waarschijnlijk niet in de Capacitor-WebView (niet getest); native onderdelen vragen plugins en een nieuwe APK.

### Getest

- Lint, typecheck, 70 unittests (nieuw: herkenning, koppeling, bundeling, tijdsverval, spreiding, parser met afbeeldingen/RDF/entiteiten, lopende evenementen), productiebuild.
- Lokaal met PostgreSQL 16 en een echte ingestronde: alle 30 feeds gaven berichten (662 nieuw).
- `npm run browser`: 34 controles gelukt (16 schermen op 360 en 1280 px zonder foutpagina, horizontale scroll, consolefouten of naamloze knoppen; verbergen via ⋯ zonder paginasprong met Ongedaan maken; filteren met een schone adresbalk).

### Review en verfijning

Een onafhankelijke codereview op de hele wijziging vond tien punten. Allemaal opgelost:

- Een ongeldige numerieke HTML-entiteit in één feed kon alle nieuwspagina's laten falen. Nu worden alleen geldige tekens omgezet.
- Onderwerpen opnieuw kiezen kon een eerdere Meer- of Minder-keuze niet terugzetten naar Gewoon.
- Bij het voorstel na drie verhalen verdween Ongedaan maken. Een mislukte Ongedaan maken gaf geen melding.
- Ontdekken sneed de lijst op score en groepeerde daarna per dag. Meer berichten voegde daardoor kaarten middenin toe.
- Het filterformulier liet na Terug uitgeschakelde velden achter. Het navigeert nu binnen de app en sluit het paneel.
- De teller voor nieuwe berichten miste berichten direct na het verversen en telde verborgen bronnen mee.
- Klein: de herkenningscache hield verouderde koppelingen vast, het anker op de verhaalpagina ontbrak, en bij Start konden onbekende onderwerpen worden opgeslagen.

Daarna zelf gevonden en opgelost:

- Bundelen kostte 1,2 s per pagina voor 722 berichten. Nu 48 ms, omdat kernwoorden per bericht één keer worden berekend.
- De paneelinhoud van ⋯ wordt pas gemaakt bij openen. De HTML van Ontdekken ging van 478 naar 370 KB, gzip 55 KB.
- Hetzelfde bericht stond op Vandaag soms in twee secties. Elk bericht staat nu in één sectie.
- Uitgever en ruisfilter worden ook bij het tonen uit `data/feeds.json` gelezen, zodat ze gelden voor berichten van vóór de wijziging.
- Valse treffer: "Eloise van Oranje" telde als Sport.

### Niet getest

- Deploy van 0.2.0 en migratie `0006` op de server.
- De feeds vanaf de Hetzner-server. In de ontwikkelomgeving moest Node via de proxy (`NODE_USE_ENV_PROXY=1`); op de server is dat niet nodig.
- Inloggen met een echt craftstudio-account (ongewijzigd).
- De Android-app met de nieuwe UI (de schil laadt de live site, dus na een deploy is hij bijgewerkt).

### Bekende beperkingen

- De dossiers en de agenda blijven een momentopname van 27 november. Dossierteksten tonen nu hun datum; nieuwere feedberichten staan erboven als **Nieuwste berichten**.
- Engelse koppen worden niet vertaald.
- Onderwerpherkenning mist samenstellingen zoals "Iranoorlog" en kan bij figuurlijk taalgebruik verkeerd toekennen ("storm van kritiek").
## 2026-11-28: 0.3.0 – AI-achtergrond, bronnen per doel, filters per sectie

- **Achtergrond op aanvraag:** op een verhaal zonder dossier en bij elk los bericht (`/achtergrond/[id]`) staat **Achtergrond laten samenstellen**. De opdracht gaat in een wachtrij (`nz_achtergronden`); de ingest-worker roept OpenAI (Responses API met `web_search`) of Claude (Messages API met de web search tool, fallbacks `default`) aan. Het resultaat heeft dezelfde lagen als een handmatig dossier en is gelabeld als automatisch samengesteld en niet gecontroleerd. Links die het model niet tijdens de opdracht vond worden weggelaten.
- **Budget en tokenteller:** maandbudget $10 (instelbaar). Vóór elke aanroep wordt de maximale prijs gereserveerd onder een advisory lock; daarna worden de echte tokens, zoekopdrachten en kosten geboekt (`nz_llm_gebruik`). Prijzen uit `scripts/llm/prijzen.mjs` (peildatum 27 november 2026), overschrijfbaar met `NZ_LLM_PRIJZEN`.
- **Samengevoegd met 0.2.0:** 0.2.0 kwam tegelijk op `main` (eigen menu, Instellingen en Bronnen). De onderdelen van deze ronde zitten nu daarin: **Menu → AI en budget** (in Instellingen) en **Menu → Bronnen** (per doel). Migratie heet `0007_ai_en_bronnen.sql`; de tabel voor app-brede instellingen heet `nz_app_instellingen`, omdat `nz_instellingen` in 0.2.0 per gebruiker is.
- **AI en budget, Bronnen:** Instellingen toont de tokenteller, de laatste aanroepen, provider- en modelkeuze en het budget. Bronnen toont per doel (Nederland, Wereld, Lokaal, Finance, Agenda, Achtergrond) wat er gebruikt wordt, met status. Per doel een bron toevoegen: de app zoekt de RSS/Atom-feed (ook via `<link rel="alternate">`), haalt direct de eerste berichten op en slaat anders een voorstel op. Bronnen pauzeren; zelf toegevoegde bronnen verwijderen.
- **SSRF-bescherming:** `scripts/veilig-ophalen.mjs` laat alleen http(s) op poort 80/443 naar publieke adressen toe, controleert het IP bij het verbinden (ook na DNS) en volgt redirects zelf. De worker gebruikt dit voor bronnen van gebruikers.
- **Filters:** Mijn filters per sectie (Nieuws, Eigen interesses, Finance, Agenda). Agendacategorieën als gekleurde chips met pictogram (ook in donkere modus) en een gekleurde rand op de kaarten. Zonder filters verdwijnt de schakelaar Met mijn filters/Breed overzicht en zegt de app dat er geen filters actief zijn; Vandaag legt uit dat het een selectie is (drie per sectie, één per verhaal).

### Getest

- Na het samenvoegen met 0.2.0: lint, typecheck, 87 unittests (ook de databasetests tegen PostgreSQL 16), productiebuild, migraties `0006` en `0007` op een lege database, een ingestronde met alle 30 feeds.
- `scripts/browser-check.mjs` tegen de productiebuild (ingelogd via een sessiecookie): 34 controles gelukt. Tegen `next dev` bleef de testlogin hangen doordat de dev-server steeds herlaadde; niet verder uitgezocht.
- Unittests van deze ronde:  prijzen, maand in Amsterdamse tijd, budgetreservering en -weigering, providerkeuze, een volledige achtergrond met een nep-model tegen PostgreSQL 16, linkcontrole, feeddetectie en SSRF (interne IP's, poorten, schema's, `localhost` via DNS).
- Productiebuild als standalone server: 15 pagina's 200, geen horizontale scroll op 390 px, geen consolefouten. Doorlopen: menu, achtergrond aanvragen (wachtrij, verversen), klaar dossier tonen, AI-instellingen opslaan, intern adres als bron geweigerd, bron pauzeren/hervatten, agendacategorie uit (Agenda) en weer aan (Mijn filters → Agenda), donkere modus.
- Worker: opdracht zonder key wordt netjes `mislukt`; bron van een gebruiker op een interne poort wordt geweigerd.

### Niet getest

- Een echte aanroep van OpenAI of Claude (geen key in de ontwikkelomgeving). De eerste echte achtergrond na het zetten van de key is de test; controleer daarna de kosten in Instellingen tegen het dashboard van de provider.
- Een externe site als bron toevoegen: de ontwikkelomgeving heeft alleen internet via een proxy, die `veilig-ophalen` bewust niet gebruikt. Op de server speelt dit niet.

## 2026-11-28: 0.4.0 – intelligent nieuws (IMPLEMENTATION_PLAN)

Alle zeven fases uit [IMPLEMENTATION_PLAN](IMPLEMENTATION_PLAN.md) zijn gebouwd, samen met de extra eisen: compacte mobiele UI, tien AI-functies die elk apart in te stellen zijn, uitgebreide modelkeuze (GPT-4.1, mini en nano), impactanalyse per artikel tegen het dossier, en ingeklapte artikellijsten met uitklapbare achtergrond. Niet uitgerold. Zie [CHANGELOG](../CHANGELOG.md) voor wat de lezer merkt.

### Wat waar staat

| Fase | Code |
| --- | --- |
| 1 Fundament | `db/migrations/0008_intelligent_nieuws.sql`, `src/lib/sessie.ts` (`rolVoor`, `vereisBeheerder`), `scripts/ai/wachtrij.mjs`, `scripts/ai/uitvoeren.mjs`, `nz_worker_status`, `/beheer`, `.github/workflows/ci.yml` |
| 2 Bronnen | `scripts/nieuws/normaliseer.mjs`, `scripts/nieuws/poort.mjs`, `scripts/feed-opslaan.mjs`, `scripts/adapters/gdelt.mjs`, `src/lib/bevestiging.ts`, `/beheer/bronnen`, `/meldingen` |
| 3 AI Control Center | `scripts/ai/taken.mjs` (register, vaste regels, prompt), `scripts/ai/functies.mjs` (tien functies), `scripts/ai/planner.mjs`, `scripts/llm/prijzen.mjs` (modellen), `/beheer/ai`, `/scan/[id]` |
| 4 Personalisatie | `src/lib/persoonlijk.ts`, `src/lib/profiel.ts`, `src/lib/selectie.ts`, `/a/[id]` (openen), `src/components/signaal-knoppen.tsx`, Mijn filters → Wat NewsZoom heeft geleerd |
| 5 Volgen en dossiers | `src/lib/verhaallijnen.ts`, `scripts/nieuws/verhaallijnen.mjs`, `/volgen`, `/volgen/[id]`, `/dossier/[sleutel]`, `src/components/impact.tsx` |
| 6 Vandaag | `src/app/page.tsx`, `src/lib/secties.ts`, `src/lib/snelkoppelingen.ts`, `src/components/klap-sectie.tsx`, `src/components/bewaar-formulier.tsx`, `/instellingen/secties` |
| 7 Validatie | `src/lib/*.test.ts` (o.a. `ai-integratie.test.ts`, `persoonlijk.test.ts`, `scripts-puur.test.ts`), `vitest.config.ts` |

### Eigen keuzes

- **Beheerders** via `NZ_BEHEERDERS` (e-mail) op de server; zonder die variabele kan in productie niemand gedeelde instellingen wijzigen. Lokaal is de testgebruiker beheerder.
- **Bestaande feeds** zijn bij de migratie goedgekeurd met besluit "migratie" (zichtbaar in Bronnen beoordelen → Bij migratie goedgekeurd). Feeds in `data/feeds.json` gelden als besluit van de eigenaar. Al het andere (GDELT, Bron toevoegen door een lid, links uit Scan en onderzoek) komt in quarantaine.
- **Ruwe data apart van afgeleide data**: `nz_feeditems` blijft ruw; classificatie, breaking en samenvatting staan in `nz_artikel_analyse`, persoonlijke scores in `nz_relevantie`.
- **Regels eerst**: trefwoorden, bundeling en afbakening werken zonder model; AI alleen voor de rest. Zonder API-key werkt alles behalve de AI-stappen. Embeddings zijn niet gebouwd.
- **Drempels** (afstelbaar, niet getest met echt gebruik): Niet interessant ×0,5 per keer, halfwaarde 30 dagen; impliciet maximaal +0,4; AI-relevantie ±0,6; geleerde voorkeur ±0,8; selectiviteit groeit tot 0,5 bij 100 expliciete signalen; verhaalkoppeling vanaf score 3 (twijfel 1–2, AI koppelt vanaf zekerheid 0,7); breaking-kandidaat vanaf 3 onafhankelijke uitgevers in 3 uur (zonder AI pas vanaf 5); snelkoppeling vanaf score 5, verdringen bij 1,5× zo vaak, hooguit twee.
- **Standaardmodellen**: zuinig GPT-4.1 mini, gebalanceerd GPT-4.1, geavanceerd GPT-6.2 Sol; Claude Haiku/Sonnet/Opus 5.5 bij Anthropic. Budget per functie telt op tot $10.
- **CI** alleen handmatig (`workflow_dispatch`), net als de deploy: een push draait niets.
- **Snelkoppelingen** op Vandaag; andere schermen houden hun vaste knoppen.

### Getest

- Lint, typecheck, productiebuild.
- 131 unit- en integratietests (1 overgeslagen zonder `NZ_TEST_DB`), waaronder tegen PostgreSQL 16 met een eigen testdatabase: idempotente wachtrij en backoff; alle AI-paden met een nep-model (classificatie regels-eerst, samenvatting uit cache, budget per functie op, 80%-pauze voor achtergrondwerk, functie uit, geen key, model dat niet kan zoeken, Scan met bronpoort en beheerdersmelding, dossier alleen met bewijs en incrementeel, impact, Verfijnen met bronpoort); dedup en syndicatie; bronpoort in de app; regelkoppeling met behoud van afwijzingen; breaking-kandidaten; isolatie tussen accounts; beheerdersrol.
- Migratie `0008` op een bestaande database met 1053 artikelen: alle feeds en artikelen kregen een uitgever, niets verloren.
- Worker lokaal met echte feeds: ingest, normalisatie, planner en AI-lus. Zonder key: regels classificeerden 126 artikelen, AI-taken stopten met "Geen API-key", ingest liep door, hartslag van beide lussen actueel.
- Productiebuild in de browser op 390 px: 17 schermen zonder foutpagina, horizontale scroll of consolefouten. Doorlopen: secties, sortering, Meer laden ter plekke, Niet interessant met Ongedaan maken, sectiepaneel met expliciet opslaan, volgen met conceptafbakening en opslaan als versie, impact aanvragen, uitgever goedkeuren, AI-functie opslaan als versie en test starten, secties bewerken, quarantainebericht niet vindbaar.

### Niet getest en blokkades

- **Echte AI-aanroepen**: geen OpenAI- of Anthropic-key in de ontwikkelomgeving. Model-ID's, prijzen en webzoek-kosten (GPT-4.1: $25 per 1000) komen uit de prijslijst in de code en zijn niet tegen de providers gecontroleerd. Nodig: key op de server, dan per functie **Test uitvoeren** en de kosten vergelijken met het providerdashboard.
- **GDELT live**: `api.gdeltproject.org` was vanuit de ontwikkelomgeving niet bereikbaar (time-out). De adapter is getest met het gedocumenteerde antwoordformaat. Volume, kosten en kwaliteit moeten op de server worden gemeten; de adapter staat standaard uit.
- **World News API, AP, Reuters**: niet gebouwd (voorwaarden, dekking en opslagrechten eerst beoordelen).
- **Precisie** van classificatie, koppeling, breaking en relevantie is niet gemeten met echte data; daarvoor zijn echte AI-uitvoer en een gelabelde set nodig.
- **Android/Capacitor**: geen Android SDK lokaal; APK niet gebouwd. De app laadt de live site, dus de nieuwe UI komt mee na een deploy; terugknop en toetsenbord in de WebView niet getest.
- **Migratie en terugdraaien op een kopie van productie**: niet gedaan (geen toegang). `deploy.sh` maakt vóór de migratie een back-up; terugdraaien = vorige release plus herstel van die back-up.
- **CI-workflow** zelf niet gedraaid (handmatig, kost Actions-minuten).
- **Onderzoek (Verfijnen, achtergrond) en Scan** gebruiken het webzoeken van de provider; zonder key niet getest met echte resultaten.

## 2026-11-28: 0.5.0 – bronnen, agenda op echte data, AI Control Center

Opdracht: de resterende functionaliteit (bronontdekking en bestemmingen, agenda-ingest, AI-instellingen, verhaalpagina, meldingen, tests). Wat er is gebouwd staat in de [CHANGELOG](../CHANGELOG.md). Niet uitgerold.

### Eigen keuzes

- **Register plus ontdekking** in plaats van vrij zoeken: bekende organisaties staan in `data/bronnenregister.json` met geteste koppelingen; voor de rest leest NewsZoom de opgegeven pagina (RSS, iCal, JSON-LD, Next.js-data) en, op verzoek, zoekt AI naar officiële bronnen. Alles wordt echt opgehaald en getest voor het kan worden opgeslagen.
- **NDW als verkeersbron** van Rijkswaterstaat (organisatie en aanbieder apart getoond). NDW-meldingen hebben geen wegnummerveld; wegen komen uit de tekst (`A10`, `S116`). Werkt voor de planning en afsluitingen; het actuele beeld noemt vaak geen weg en wordt dan op plek getoond.
- **Status bij het lezen**: actief, gepland of opgeheven wordt bij elke weergave berekend uit start, eind, annulering en opheffing. Een momentopname (actueel beeld, afsluitingen) heft op wat niet meer in de feed staat. Zo blijft niets ten onrechte actief.
- **Vandaag → Lokaal** krijgt alleen verstoringen die kort duren (≤ 14 dagen) of net begonnen zijn, ernstig zijn en in de buurt of op een gebiedsweg liggen; hooguit drie, snelwegen eerst. Langlopende werken staan in de Agenda.
- **Geen verzonnen prijzen**: een onbekend model kost niet meer "het duurste"; zonder prijs (ingebouwd, of handmatig met bron) weigert NewsZoom het model en de aanroep. Gedateerde versies (`gpt-4.1-mini-2025-04-14`) krijgen de prijs van het basismodel.
- **Systeeminstructie** vervangt alleen de taakinstructie; de vaste regels (veiligheid, bewijs, formaat, bronbeleid) en het JSON-formaat blijven altijd staan. Instructies die regels willen opheffen of naar geheimen vragen worden geweigerd.
- **RLS**: aan op alle `nz_`-tabellen; persoonlijke tabellen met `FORCE` en een policy op `nz.gebruiker`. Zonder die instelling (worker, beheer) ziet de app alles zoals voorheen; met `alsGebruiker` alleen de eigen rijen. Werkt alleen als de app-rol geen superuser of BYPASSRLS is (zie DEPLOYMENT 0.5.0).

### Getest

- Lint, typecheck, productiebuild.
- 166 tests, waarvan de databasetests tegen PostgreSQL 16 (testdatabase met alle migraties). Nieuw: NDW-fixture uit echte data met een A10-afsluiting; status in de tijd; wegnummers; routering (verkeer, artikelen, evenementen) en aanbevelingen; agendafilters; iCal; register en aanbieder; kwaliteit en versheid; backoff; sync met fouten, backoff en beheerdersmelding; ontdubbelen van evenementen; RLS (ook met een superuser zoals in CI, via een rolwissel); AI: periodieke modus, modellen ophalen (nep-provider), budget- en breakingmeldingen, systeeminstructie en taaksjabloon, invoerlimiet, onbekende prijs geweigerd en handmatige prijs geaccepteerd; instructies met validatie en versies; dossier met achtergrond, betrokkenen en plaatsen (incrementeel); impact met nieuw/gelijk/waarom; koppelen met entiteiten en feedback.
- Integratiestromen: **A** Rijkswaterstaat → ontdekken → vier geteste koppelingen met voorbeelden → opslaan met Agenda → sync → A10-afsluiting in de Agenda (gepland vóór, actief tijdens). **B** nieuwe uitgever via RSS → quarantaine en beheerdersmelding → sync, niet zichtbaar → goedkeuren → zichtbaar met routering naar Lokaal. **C** Israël–Gaza-verhaal → dossier met achtergrond en betrokkenen → impact van een nieuw artikel → incrementeel bijwerken, verhaalinstructie in de prompt (nep-model). **D** GPT-4.1 mini voor classificatie → test → juiste model, 1000/200 tokens en de juiste kosten geboekt. **E** A10 van twee aanbieders → één melding met twee bronnen → niet op Vandaag zolang gepland, wel als actief → opgeheven in beide → weg van Vandaag.
- Echte data lokaal: NDW actueel beeld (775 situaties, 3 s), afsluitingen (58 in de regio), planning (1177 in de regio, 18 s, piek ~360 MB), Melkweg (256 evenementen), Pathé Tuschinski (20 films). Ontdubbeling over NDW-feeds: 82 dubbel.
- Productiebuild in de browser op 390 px met die data: 18 schermen zonder foutpagina, horizontale scroll of consolefouten. Bereikbaarheid 140 kaarten (A10-weekendafsluiting bovenaan), Uitgaan 79, Films 21, 38 bronrijen, AI Control Center met tien functies, modellen en gebruik; Vandaag → Lokaal met twee verstoringen. Daarbij gevonden en hersteld: de verkeers- en agendaquery faalde stil op parametertypes (lege lijsten), een hydratatiefout door formulieren in een alinea, en een lang adres dat horizontaal scrolde.

### Niet getest en blokkades

- **Echte AI-aanroepen**: nog steeds geen OpenAI- of Anthropic-key in de ontwikkelomgeving. Modellen ophalen, Test uitvoeren, AI-bronontdekking, Verfijnen en Scan zijn alleen met een nep-provider getest. De prijzen van GPT-5 en Claude 4.5 komen uit de openbare prijspagina's (augustus 2025 en 2025) en zijn niet opnieuw gecontroleerd; GPT-6-modellen staan alleen in de lijst als de provider ze teruggeeft en er een prijs bij komt.
- **NS en TMDB**: connectoren gebouwd, niet getest zonder `NS_API_KEY` en `TMDB_API_KEY`.
- **Zonder bruikbare koppeling**: Van A naar Beter (geen publieke API), I amsterdam, Paradiso, Uitkrant (verbinding geweigerd), Eventbrite en Meetup (API met account en voorwaarden), Zuidas (geen feed gevonden). GVB-storingen kunnen via OVapi GTFS-realtime, maar daarvoor is een protobuf-adapter nodig die niet gebouwd is. De evenementen-opendata van Amsterdam werkt, maar is verouderd (2022) en wordt zo gemarkeerd.
- **Film-voorstellingstijden**: niet beschikbaar in de gevonden bronnen; NewsZoom toont alleen releasedatum en bioscoop, geen verzonnen tijden.
- **Precisie** van routering, koppeling met feedback en verkeersselectie voor Vandaag is gecontroleerd op voorbeelden, niet gemeten op een gelabelde set.
- **Android/Capacitor**: geen Android SDK; APK niet gebouwd. Swipe, terugknop en toetsenbord in de WebView niet getest.
- **Migraties op een kopie van productie** en de **CI-workflow** zelf: niet gedraaid (geen toegang; handmatige workflow).

## 2026-12-01 — productiehotfix op main

Deploy 46364246758 stopte tijdens migratie 0021 (`schema auth does not exist`). Policy aangepast aan bestaande beperkte NewsZoom-serverrol; herstelmigratie 0021a voor eerdere installaties. CI-YAML stapnaam met dubbele punt gequote. Bereikbaarheid en snelheid gericht overgenomen, zonder overige News Engine-migraties. Indexen, minder prefetch en dubbele verkeersquery, parallelle paginadata en indexering van persoonlijke signalen/bundels. Logregels `[nz-perf]` bij trage context en Vandaag, zonder persoonsgegevens. Geen servermeting (host niet bereikbaar vanuit deze omgeving); volledige workflow moet met de nieuwe commit worden gestart. Herstart van een oude run bouwt oude SHA. Geen uitrol bevestigd.

### Tweede herstelronde 2026-12-01
Deploy 46586678856 stopt in 0020_samenvatting_rondes.sql; eerdere 0021-fix was onvoldoende. 0020 en herstelmigratie 0020a gebruiken de eigen serverrol/RLS zonder auth.uid(). Nieuwsdetail laadt niet meer de ongebruikte persoonlijke scoregegevens; onafhankelijke queries parallel; topselectie stopt zodra voldoende unieke kaarten gekozen zijn. Route-loading geeft directe feedback; minder prefetch. Volledige CI en productie nog niet geverifieerd.

### 2026-12-01 — derde herstelronde
Deploy 46596277982 stopte opnieuw in 0020 door een enkel dollarteken in het DO-blok; gecorrigeerd naar dubbele begrenzers. Webpool begrensd (6 connecties, 3s verbinden, 5s statement, 1,5s lock); ingest en andere apps ongewijzigd. Agenda vraagt alleen bronstatus op, niet alle brontellingen, en laat een queryfout zichtbaar worden met herladen. Extra timings voor SQL en groepering. Geen productie- of volledige CI-validatie beschikbaar.


## 2026-12-01: schermen stapsgewijs laden

- Vandaag: nieuws hoeft niet meer te wachten op verkeersgegevens of de status van samenvattingsrondes; verkeerskaarten en status streamen apart.
- Finance: financieel nieuws, marktbeeld, persoonlijke instrumenten, individuele koersen en nieuws uit feeds hebben eigen Suspense-grenzen. Marktbeeld wacht niet op algemene nieuwsfeeds.
- Bereikbaarheid: kop en Weg/OV-keuze staan buiten de trage lijstquery; tijdens het laden is een lokale status zichtbaar.
- Marktbeeld haalt koersreeksen in één query op en leest AI-status parallel; momentopname blijft de terugval.
- Geen wijziging van autorisatie, sortering of filters. Geen productie-deploy; typecheck, build en metingen op productie nog nodig. Dit verbetert onafhankelijk laden, maar is geen bewijs dat de totale queryduur is opgelost.

## 2026-11-30: News Engine-uitbreiding na vergelijking met open-source nieuwsapps

Code en migraties 0022–0026 opgeslagen op een aparte reviewbranch. Zie [NEWS_ENGINE](NEWS_ENGINE.md) voor de wijzigingen, configuratie en beperkingen. Geen serverwijziging of deploy. Volledige CI, migratietest en Androidtest nog niet uitgevoerd.

## 2026-11-30: vervolg News Engine

Aanvullende commits: retentie en woordindex; Finance-inhoudshash en sectoren; offline wachtrij; bridge-ontdekking; lokale kernzinnen en bronbijdragen; integratiescript voor CI. Directe controles van 20 pure functies/gevallen geslaagd, syntaxcontrole van de bekeken JavaScript-modules geslaagd. Migraties 0022–0029 en volledige build nog niet uitgevoerd. Bestaande migratie 0021 is aangepast voor gewone PostgreSQL; 0027 vervangt ook de policy op reeds gemigreerde installaties. Reviewbranch, geen productie-uitrol. Zie NEWS_ENGINE.md.

## 2026-11-30: Bereikbaarheid en snelheid

Weg/OV-schakelaar, wegnummer uit bronlocatievelden en opgeslagen adres, dubbele meldingen samenvoegen zonder de ruwe meldingen te wissen. Queryfilters, extra indexen (0030), geen geocoding in detailpagina, minder prefetch en dubbele verzoeken. Directe logische controles uitgevoerd; geen productiebenchmark, volledige CI of uitrol.

## Integratie 2026-12-01

News Engine gecombineerd met de productiehotfixes; CI en productie nog niet geverifieerd.

### Infrastructuurmerge
Ook de storage/security-guardrails zijn geïntegreerd: atomische pre-deployback-up, begrensde automatische back-upretentie, audit-scripts en runbooks. Herstel CI-stapnaam met dubbele punt; workflows blijven handmatig. Geen serveraudit, migratie of uitrol uitgevoerd.
### Deploy-herstel 2026-12-01
Run 46630724116: installatie, migraties en News Engine-integratietest geslaagd. Lint stopte bij server-timing, Finance JSX in try/catch, lokale-tijd-hydratatie en verkeerd geplaatste tests. Alle negen meldingen gericht aangepakt; geen testcontrole globaal uitgeschakeld. Typecheck, volledige tests en build in die run nog niet gestart.

CI/deploy voert na geslaagde installatie en migraties alle vier codecontroles uit, ook bij een eerdere checkfout. Een enkele fout blokkeert nog altijd de productiejob. Geen automatische deploy toegevoegd.

### Deploy-herstel (run 46639958438)
Installatie, migraties, News Engine-integratie en lint geslaagd; 243/245 tests geslaagd (één overgeslagen). TypeScript: optionele gebruiker bij Finance expliciet als string|null getypeerd en bridgeconfig accepteert een beperkte omgevingsmap. Verkeersintegratietest verwacht geen onveilige geo-dubbel_van meer; test daadwerkelijke groepering, beide bron-ID's en intrekking per bron. Pure groepering met fixturegegevens gecontroleerd; volledige CI nog niet opnieuw uitgevoerd.

## 2026-12-25: alle eisen nagelopen (0.7.0)

Elke eis uit de verzoeken, het implementatieplan en de ontwerpdocumenten is tegen de code en het scherm gelegd. Uitkomst: [PLAN_VAN_EISEN](PLAN_VAN_EISEN.md). De gevonden gaten staan in de [CHANGELOG](../CHANGELOG.md).

**Gecontroleerd in de ontwikkelomgeving**
- Live opgehaald: OVapi (78 meldingen), LAB111 (100 films, 390 voorstellingen), RAI (26 evenementen), vijf agenda's van I amsterdam, NDW. LAB111 gaf één keer een onleesbaar antwoord; de volgende poging lukte.
- In de browser doorlopen op telefoonbreedte: verhaal maken, verwijderen en herstellen; evenement en podium volgen en verbergen; filters; OV en wegen; films; bronbeheer.
- Lokaal gaven 15 nieuwsfeeds HTTP 403 (onder meer AD, NRC, NU.nl, Volkskrant en BBC). Op 28 november werkten ze nog. Of dat op de server ook zo is, is niet vastgesteld: kijk na de deploy in **Bronnen**.

- Een markt met drie delen aangemaakt, gefilterd, aangepast en in Finance teruggezien; een evenement voor alle edities gevolgd en in Mijn filters teruggezien.
- 272 tests geslaagd (1 overgeslagen), types, lint en build schoon. Alle migraties draaien op een lege database, de News Engine-controle slaagt daar ook. 46 pagina's laden zonder fout.

**Niet gecontroleerd**
- AI-functies, NS, TMDB en Ticketmaster met een echte sleutel. Ticketmaster is alleen getest met een voorbeeldantwoord.
- Android-app op een telefoon; er is geen APK gebouwd.
- Productie: uitgerold op 25 december 2026 via **Deploy NewsZoom** ([run 51800837849](https://github.com/works0nmymachine/NewsZoom/actions/runs/51800837849)). Alle controles in die run slaagden en `/api/health` meldt commit `35c5082`. De pagina's achter de login en de feedstatus op de server zijn na de deploy niet gecontroleerd.
