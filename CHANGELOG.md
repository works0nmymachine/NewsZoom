# Changelog

## [0.7.0] – 25 december 2026: alle eisen nagelopen

Uitgerold op 25 december 2026 (`35c5082`), met migraties `0033_eigen_verhalen.sql` en `0034_markten_en_edities.sql`. Status per eis: [PLAN_VAN_EISEN](docs/PLAN_VAN_EISEN.md).

### Agenda
- OV-storingen van GVB en treinen zonder sleutel (OVapi, GTFS-Realtime). De regel zegt wat er aan de hand is.
- Echte evenementen, films en podia volgen of verbergen; tegel Gevolgd in Uitgaan. Dit werkte alleen nog bij de voorbeeldset.
- Een keuze kan gelden voor alle edities van een evenement.
- Filters voor genre, binnen of buiten en Heel Nederland. Gezin alleen als de bron dat echt zegt.
- LAB111 met voorstellingstijden; films filteren op vandaag, morgen, weekend of week.
- Koppeling voor Ticketmaster (vraagt een gratis sleutel).
- RAI hersteld na een wijziging van hun site. Evenementendata van de gemeente Amsterdam uit de standaardlijst: stopt in 2022.
- Leesbare wegmeldingen zonder telefoonnummers en interne codes, richting ook uit de tekst.
- Mijn filters → Agenda telt echte evenementen.

### Verhalen
- Zelf een verhaal maken, met voorstellen uit het nieuws en een telling vooraf. Oudere artikelen staan onder Eerder.

### Finance
- Koers bovenaan, één pagina per aandeel, nieuws over het bedrijf zelf eerst, nieuwspunten in de grafiek.
- Een hele markt volgen met deelmarkten en spelers, ook zonder beurskoers. Staat in Finance onder Markten en bedrijven.

### Bronnen en weergave
- Eén gebundelde melding als nieuwsfeeds drie keer op rij mislukken.
- Een bron die je al hebt, wordt niet meer voorgesteld.
- Bronnamen staan volledig in de lijst. Tijden in Nederlandse notatie, nette uitgeversnamen.

## [0.6.0] – 30 november 2026: News Engine (releasekandidaat, niet uitgerold)

- Permanente gebeurtenissen, lokale clustering en optionele embeddings, versies, extractieve kernzinnen, lezen/bewaren per gebeurtenis.
- Archiefzoeken, bronplanning, bronbijdragen, OPML en optionele RSSHub/RSS-Bridge-ontdekking.
- Finance-inhoudscache en sectorrelaties; offline leeskopie en synchronisatie van lees-/bewaaracties.
- Migraties 0022–0029; volledige CI, database- en Androidcontrole vereist. Zie [NEWS_ENGINE](docs/NEWS_ENGINE.md).


## [0.5.0] – 28 november 2026: bronnen, agenda op echte data, AI Control Center

Niet uitgerold. Migraties `0009_bronnen_agenda_rls.sql` en `0010_sortering_belang.sql` draaien bij de deploy. Zie [DEPLOYMENT](docs/DEPLOYMENT.md#050).

### Bronnen
- Elke bron toevoegen op naam, website, RSS- of API-adres. NewsZoom zoekt de organisatie op (register met o.a. Rijkswaterstaat → NDW, NS, Gemeente Amsterdam, Melkweg, Pathé), vindt koppelingen op de pagina (RSS, iCal, JSON-LD, Next.js-data), test elke koppeling echt en toont voorbeelden, kwaliteit en versheid. Op verzoek zoekt AI naar officiële databronnen (die worden ook getest).
- Herbruikbare connectoren: RSS/Atom, JSON (met paginering), iCalendar, JSON-LD (evenementen en films), XML, DATEX II (NDW, ook als stroom voor grote bestanden), NS en TMDB (met key).
- Bestemmingen per bron (Vandaag Lokaal/Nederland/Wereld/eigen, Agenda Evenementen/Bereikbaarheid/Films, Volgen): aanbevolen en voorgeselecteerd met voorbeelden per bestemming, expliciet opslaan, later te wijzigen. Routering per item op inhoud: een geplande A10-afsluiting gaat naar de Agenda, een actieve ook naar Vandaag.
- Bronbeheer met compacte rijen en ⋯-menu; detail met gezondheid (laatst gelukt, laatste poging, aantal, versheid, fouten), bestemmingen, pauzeren, opnieuw verbinden, alleen deze koppeling verwijderen, synchronisatiegeschiedenis.
- Sync per bron met eigen interval (verkeer 5 min, agenda dagelijks), exponentiële backoff, melding voor beheerders na drie fouten op rij. Nieuwe uitgevers blijven verborgen tot goedkeuring.

### Agenda
- Bereikbaarheid op echte NDW-data: actief, gepland, opgeheven en geannuleerd, altijd met de status van nu. Ontdubbeld over aanbieders. Gevolgde wegen (A10, A1, A2, A4, A9 of eigen). Filters: periode (vandaag t/m maand, eigen data), plaats en straal, wegen, status, soort.
- Belangrijke verstoringen in de buurt verschijnen compact op Vandaag → Lokaal zolang ze spelen; langlopende werken blijven in de Agenda.
- Uitgaan en Films uit de database (Melkweg, Pathé via JSON-LD), met filters voor periode, plek, categorie, prijs en gezin. Geen verzonnen voorstellingstijden. Lege lijsten zeggen waarom: geen bronnen, storing, filters of niets.

### AI Control Center
- Per functie ook: systeeminstructie (vervangt de standaard taakinstructie, vaste regels blijven), taaksjabloon, invoer- en uitvoerlimiet, modus Periodiek, geschatte kosten per aanroep, tokens deze maand, zuiniger alternatief.
- Modellen: GPT-5, GPT-5 mini en nano, Claude Sonnet 4.5 en Haiku 4.5 erbij; modellen ophalen bij OpenAI en Anthropic (beschikbaarheid), handmatig model-ID met prijs en bron. Zonder betrouwbare prijs is een model niet te kiezen en wordt een aanroep geweigerd: geen verzonnen prijzen meer.
- Gebruik en kosten: per dag, per maand en per model (tokens in/cache/uit). Budgetmeldingen bij 80% en 100% en bij een functielimiet.
- Eigen AI-instructies per sectie, onderwerp en gevolgd verhaal, gevalideerd en met versies.

### Verhalen
- Verhaalpagina in vijf delen: huidig artikel met korte samenvatting, achtergrond (tijdlijn, betrokkenen en plaatsen, dieper graven), Wat verandert er (ingeklapt), laatste en alle artikelen (ingeklapt).
- Dossier met achtergrond, betrokkenen en plaatsen, incrementeel bijgewerkt. Impact per artikel: wat is nieuw, wat veranderd, wat gelijk, waarom het ertoe doet, verandert het het beeld.
- Afbakening met personen, organisaties, locaties en historische context. Feedback per artikel (hoort erbij, niet, relevanter, minder relevant) stuurt het koppelen bij. Verfijnen op context, gebeurtenis, organisatie, bewering of periode.

### Na de eerste review
- **Bronnen zoeken** (Bronnen, Uitgaan, Films, Bereikbaarheid): voorstellen voor bronnen die je nog niet hebt, uit het register (gratis) en op verzoek gezocht door AI op het web. Elk AI-voorstel wordt eerst getest; Toevoegen opent het gewone ontdekkingsscherm. Niet interessant en Terugzetten.
- **Categorieën in de Agenda**: één lijst, elke categorie los aan en uit (meerdere tegelijk), Alles en Niets, en Als standaard bewaren. Ook de voorbeeldset volgt je keuze. Films idem.
- Tabs Bereikbaarheid/Uitgaan/Films onder de knoppen Periode/Plek/Soort.
- **Verhalen beheren**: de verhalen uit de voorbeeldset (labels als Oorlog in Oekraïne) bekijken, bewerken, verwijderen en herstellen.
- Bron toevoegen in gewone taal; categorie boven berichten in Ontdekken; Vandaag → Nederland toont grote actieve snelwegafsluitingen.

- **Bericht openen**: een titel opent eerst een berichtpagina in de app met een korte samenvatting (AI, op basis van het artikel zelf als de site dat toelaat, anders de feedtekst) en de knop Lees het artikel. De bronnaam op de kaart linkt nog direct naar de site.
- **Uitgaan**: eerst een categorie kiezen (met aantallen), dan de lijst; Films is een categorie onder Uitgaan; periode en plek staan in Filters (ook bij Bereikbaarheid).
- **Dataplatformnieuws**: bronnen voor Databricks (blog en release notes), Snowflake, dbt, Microsoft Fabric, BigQuery, SiliconANGLE, TechCrunch en InfoWorld. Ze verschijnen in Technologie, interesses en Ontdekken, niet in Wereld. De bron telt mee bij interesses.

- **Finance live**: het marktbeeld rekent het weekrendement van S&P 500 (via de SPY-tracker), Nasdaq Composite en de halfgeleiderindex uit echte slotkoersen; de toelichting schrijft AI uit opgeslagen marktnieuws, met bewijs (zonder AI: de marktkoppen van die week). Het oude marktbeeld en de duiding heten nu duidelijk Voorbeeld.
- **Instrument toevoegen**: zoek een aandeel, ETF, index (Nasdaq) of cryptomunt (CoinGecko) en zet hem op je watchlist; koersen worden meteen getest en daarna door de worker bijgehouden, met nieuws uit de feeds op de detailpagina.

- **Europese indices**: het marktbeeld toont nu ook AEX, DAX, CAC 40, Euro Stoxx 50 en FTSE 100, en de echte S&P 500 (via Yahoo Finance, onofficieel). Instrumenten zoeken vindt ook Europese noteringen in eigen valuta (ASML.AS in euro) en indices (^AEX); crypto-tokens die aandelen nabootsen zijn weggefilterd.

- **Eén onderwerp, meerdere bronnen**: berichten van hetzelfde verhaal binnen 24 uur worden op Vandaag, Ontdekken en Mijn Nieuws één kaart (ook bij Nieuwste). Openen toont een samenvatting van wat de artikelen samen melden (AI, hooguit zes artikelen) met de artikelen onderaan als bronnen, en een link naar de rest van het verhaal.

- **Niet interessant**: de snelknop op een kaart geldt nu alleen voor dat bericht, niet meer voor het hele onderwerp of verhaal (dat kies je bewust via ⋯). Nieuw onderwerp **Showbizz**, los van Cultuur. Voorkeuren leren leidt geen afkeer van een onderwerp af uit losse afgewezen berichten.
- **Agenda**: naast de datum een context als vandaag, morgen, dit weekend, volgende week, over 2 weken, nu (nog 3 dagen) of sinds vorige week.

- **Evenement openen**: een detailpagina met datum en context, categorie en genres, waar (met adres als de site dat geeft), prijs, beschrijving, en de knoppen Website en tickets, Bekijk in Maps en In je agenda zetten (.ics). Extra beschrijving en prijs komen van de evenementpagina zelf als die dat toelaat.
- **Bronnen**: een botcontrole van een site geldt als storing ("de site blokkeert automatische toegang") in plaats van een lege lijst; NewsZoom omzeilt die niet. Melkweg doet dat sinds 29 november. Pathé: nieuw adres van Tuschinski (migratie `0016`).
- **Standaardbronnen** voor verkeer (NDW: actueel, afsluitingen, planning), evenementen (Gemeente Amsterdam, RAI, vijf categorieën van I amsterdam) en films (Pathé Tuschinski) in `data/feeds.json`; de worker maakt ze aan en keurt ze goed.
- **Finance**: tik op een index in het marktbeeld voor koers, grafiek en de aandelen erin (laatste slotkoers en dagverandering, sorteren op stijgers/dalers/naam). Tik op een aandeel voor koers, grafiek en het laatste nieuws (eigen bronnen in de app, plus financiële pers via Yahoo Finance). Samenstelling in `data/indices.json` (Wikipedia, Nasdaq), te vernieuwen met `node scripts/indices-samenstelling.mjs`.
- **Mijn Nieuws** als tegels: gevolgde verhalen, eigen interesses, onderwerpen en verhaallijnen. Per interesse een pagina met samenvatting van de nieuwste artikelen, achtergrond en de laatste artikelen.
- **Eigen interesse als groeiend dossier** (migratie `0018`): een interesse die je toevoegt krijgt een verhaallijn die blijvend alle passende artikelen verzamelt (ook ouder dan een week); de worker koppelt nieuwe artikelen met jouw zoektermen en werkt het levende dossier bij (stand van zaken, achtergrond, tijdlijn, partijen) als AI aan staat. Bestaande interesses krijgen dat bij het eerste bezoek.
- **Bron toevoegen**: per koppeling het soort (open feed, open API, gegevens uit de webpagina, API met sleutel); bij een API met sleutel de stappen (aanvragen, regel in `.env.newszoom`, deploy, Opnieuw testen); AI kan altijd (opnieuw) zoeken en krijgt mee wat al gevonden is, en meldt of een API een sleutel vraagt.
- **Verkeersmelding openen**: elke melding is aan te tikken (lijst, kaart en Vandaag) en heeft een eigen pagina met status, tijd, weg, straat en plaats, wegbeheerder, kaart, Google Maps en bronnen. Straat en plaats komen uit OpenStreetMap bij de coördinaten, omdat NDW bij veel meldingen geen weg noemt (migratie `0019`); de titel gebruikt die als er geen wegnummer is.
- **Rijrichting per melding** (migratie `0032`): uit de NDW-locatie ('beide richtingen', of de koers van de lijn bij één rijrichting), met pijl in de lijst; op snelwegen 'richting <stad>' (grote stad in die richting, niet op de ring A10), anders 'rijrichting zuid'. Wegnummers ook uit OpenStreetMap (veld ref) bij de coördinaten, omdat Rijkswaterstaat-meldingen ze vaak niet noemen.
- **Bereikbaarheid compacter**: één chiprij voor waar (In de buurt, gevolgde wegen, OV), tabs voor status met aantallen (Nu, Gepland, Voorbij), soort-chips met aantallen, en meldingen als compacte rijen van twee regels (weg, wat en waar, tijd); details en kaart op de meldingspagina. Paneel Gevolgde wegen opgeschoond.
- **Kruimelpad** dun boven de titel (bijvoorbeeld Finance › AEX › ASML › Bericht); de terugknop gaat naar de vorige kruimel.
- **Bron aanpassen** (beheerder): adres, type verbinding, soort inhoud, bestemmingen en interval in één formulier; een nieuwe verbinding wordt eerst getest (migratie `0017`).

- **Kaartweergave**: Uitgaan en Bereikbaarheid hebben een schakelaar Lijst | Kaart. Evenementen in hun categoriekleur (meerdere op één plek in één popup), verkeer rood (nu actief), blauw (gepland), grijs (opgeheven); popups linken naar de details. Kaart van OpenStreetMap via Leaflet (gebundeld), donkere tegels in donker thema.

- **Agenda per podium**: tik op een podium (op een kaart, de evenementpagina of in een kaartpopup) en je ziet de hele komende agenda daar, alle categorieën, met een Maps-link. Het keuzescherm van Uitgaan toont ook de podia met aantallen.

- **Ontdekken weg, functies verdeeld**: onderin nog vier knoppen (Vandaag, Mijn Nieuws, Finance, Agenda). Zoeken in al het nieuws met filters zit achter het vergrootglas (`/zoeken`; oude Ontdekken-links sturen door). Op Vandaag: per sectie Alle berichten in het ⋯-menu, onderaan Alles van deze week, en in Lokaal de wijken (Noord, Nieuw-West, Weesp). Mijn Nieuws: Verborgen door je filters. Bronnen: lokale bronnen per gebied, met een lokale bron voorstellen.

### Overig
- Sortering Belang naast Nieuwste en Meest relevant; sectie Technologie standaard (ingeklapt); leespositie op Vandaag terug na terugnavigeren.
- Meldingen: breaking news (opt-in, hooguit 3 per dag), budget, bronstoringen.
- RLS op alle tabellen; persoonlijke tabellen geforceerd per lezer (`alsGebruiker`).
- Hersteld: de verkeers- en agendaquery faalde stil op parametertypes (lege lijsten); hydratatiefout door formulieren in alinea's.

## [0.4.0] – 28 november 2026: intelligent nieuws

Uitvoering van [IMPLEMENTATION_PLAN](docs/IMPLEMENTATION_PLAN.md). Niet uitgerold. Migratie `0008_intelligent_nieuws.sql` draait bij de deploy. Zet vóór de deploy `NZ_BEHEERDERS` op de server.

### Fundament
- Rollen: beheerders (`NZ_BEHEERDERS`) wijzigen AI, budget en bronbeleid; elke wijziging wordt server-side gecontroleerd.
- Eén duurzame AI-wachtrij voor alle functies: idempotent per sleutel, prioriteit, drie pogingen met backoff (1, 4, 16 min), vastgelopen taken terug in de rij. Kosten per functie, model en promptversie.
- Monitoring (Menu → Monitoring): hartslag van ingest en AI-lus, wachtrij per functie, fouten met Opnieuw proberen, GDELT-status.
- Geen stille terugval op de voorbeeldset: lukt het laden van live nieuws niet, dan staat dat op Vandaag.
- CI-workflow (handmatig): lint, typecheck, tests tegen PostgreSQL met migraties (twee keer), build. Geen uitrol.

### Bronnen
- Uitgevers met goedkeuring: nieuwe uitgevers (uit GDELT, Bron toevoegen, Scan of onderzoek) staan in quarantaine en verschijnen nergens tot een beheerder ze goedkeurt. Bronnen beoordelen met bewijs en voorbeelden; goedkeuren, afwijzen, een week uitstellen, ook meerdere tegelijk.
- Meldingen in de app met ongelezen-teller; wachtende bronnen als één gebundelde melding.
- Vertrouwen per uitgever (−2..2) verandert alleen de bevestigingseis; belangrijk nieuws met te weinig onafhankelijke uitgevers krijgt het label *Nog niet bevestigd*. Overgenomen persbureauberichten tellen niet als onafhankelijk.
- Genormaliseerde artikelen: canonieke URL, uitgever, taal, kopsleutel; geen dubbele opslag van hetzelfde adres; syndicatie gemarkeerd.
- GDELT als begrensde ontdekstroom (standaard uit): checkpoint, batch per ronde, dagquotum.

### AI Control Center
- Tien functies in één kader: classificatie, persoonlijke relevantie, verhaalkoppeling, breaking news, voorkeuren leren, samenvatting, tijdlijn en dossier (met impactanalyse), diepgaand onderzoek (Verfijnen), interesses ontdekken, Scan met AI. Per functie: modus, model, eigen instructies (met promptvoorbeeld), trigger, maandbudget, maximale uitvoer, test, versiegeschiedenis en standaard herstellen.
- Uitgebreide modelkeuze: GPT-4.1, GPT-4.1 mini en GPT-4.1 nano (nano kan niet zoeken), GPT-4o en 4o mini, naast de bestaande modellen.
- Vaste regels (veiligheid, bewijs, formaat, bronbeleid, budget) altijd in de prompt en door de code gecontroleerd; artikeltekst afgebakend als gegevens.
- Budget per functie en voor de hele app; boven 80% pauzeert automatisch achtergrondwerk.
- Regels eerst (trefwoorden, bundeling), model alleen voor de rest.

### Personalisatie
- Signalen: Interessant, Niet interessant (per bericht, verhaal, onderwerp of bron; stapelt en vervalt), verbergen; openen en zoeken als zwak, begrensd signaal. Ongedaan maken overal.
- Geleerde voorkeuren zichtbaar en aanpasbaar in Mijn filters.
- Waarom zie ik dit? met de echte factoren en hun effect.
- Begint breed, wordt selectiever; groot nieuws en breaking blijven zichtbaar; één ontdekkingsplek per sectie.

### Volgen en dossiers
- Volgen van een verhaal of brede interesse (vrije tekst) begint direct, met een conceptafbakening. Afbakening inline bewerken naast voorbeelden die erbij horen en erbuiten vallen; expliciet opslaan, versies.
- Hoort niet bij dit verhaal: alleen voor dat dossier, met Ongedaan maken.
- Levend dossier uit opgeslagen, goedgekeurde bronnen: kort overzicht, belangrijkste gebeurtenissen, volledige geschiedenis ingeklapt; Verfijnen voegt bevindingen met bronnen toe.
- Impactanalyse per artikel tegen het dossier: nieuw of herhaling, ernst, voor wie, onzeker.

### Vandaag en interface
- Breaking bovenaan, dan Volgen en de secties; eigen secties, volgorde, verbergen, aantal, inklappen; Meer laden op dezelfde pagina.
- Nieuwste eerst standaard, Relevant met één tik. Tekst eerst; afbeeldingen en lettergrootte instelbaar.
- Sectie-instellingen als paneel over Vandaag, met AI-instructies per sectie en Scan met AI.
- Adaptieve snelkoppelingen (hooguit twee, met drempel en hysterese, vastpinnen en terugzetten).
- Expliciet opslaan met waarschuwing bij niet-opgeslagen wijzigingen. Compactere kaarten op de telefoon.


## [0.3.0] – 28 november 2026

Niet uitgerold. Migraties `0006_actualiteit.sql` en `0007_ai_en_bronnen.sql` draaien bij de deploy.

### Achtergrond op aanvraag
- **Achtergrond laten samenstellen** op een verhaal zonder dossier en bij elk los bericht (⋯ → Achtergrond). Een taalmodel (OpenAI of Claude) zoekt op het web en schrijft Kort, Deze week, Afgelopen maanden en Vanaf het begin, met bronnen. Gelabeld als automatisch en niet gecontroleerd; links die het model niet echt vond worden weggelaten.
- **AI en budget** (Menu): maandbudget (standaard $10), tokenteller per maand, laatste aanroepen, provider en model. Vóór elke aanroep wordt de maximale prijs gereserveerd.

### Bronnen
- **Bronnen per doel**: Nederland, Wereld, Lokaal, Finance (ook koersen), Agenda en Achtergrond, met status. Per doel een bron toevoegen: NewsZoom zoekt de feed en haalt direct de eerste berichten op; zonder feed wordt het een voorstel. Ophalen pauzeren; zelf toegevoegde bronnen verwijderen.
- Bescherming tegen SSRF bij het ophalen van door gebruikers opgegeven adressen.

### Filters
- Mijn filters per sectie: Nieuws, Eigen interesses, Finance en Agenda.
- Agendacategorieën als gekleurde chips met pictogram, ook in donkere modus, en een gekleurde rand op de kaarten.
- Vandaag zegt het als er geen filters actief zijn.

## [0.2.0] – 28 november 2026

Niet uitgerold. Deploy via de workflow **Deploy NewsZoom**; migratie `0006_actualiteit.sql` draait daarbij automatisch.

### Actualiteit
- Vandaag toont het nieuws van de afgelopen anderhalve dag. De volgorde gebruikt tijdsverval (halfwaarde 18 uur), zodat de voorbeeldset van 27 november niet meer boven vers nieuws blijft staan.
- Hetzelfde nieuws uit meerdere bronnen is één kaart met **Ook bij …**; meer bronnen tellen mee voor het belang.
- **Bijgewerkt … geleden** in de kop (oranje als het ouder is dan 40 minuten), een knop **N nieuwe berichten · Vernieuwen**, trek-om-te-verversen en verversen na 10 minuten afwezigheid.
- Label **Nieuw** voor berichten sinds je vorige bezoek. Berichten per dag gegroepeerd.

### Filteren en zoeken
- Feedberichten krijgen onderwerpen (feedcategorie of trefwoorden) en worden bij een sterke match aan lopende verhalen gekoppeld. **Waarom zie ik dit?** toont waarom.
- Meer, Minder en Verbergen zonder paginasprong, met **Ongedaan maken**. Na drie verhalen met hetzelfde onderwerp stelt NewsZoom voor dat onderwerp minder te tonen.
- Ontdekken is de zoektab: zoekbalk onderin, filters voor periode, onderwerp, bron, soort, taal en weergave. Zoeken vindt ook verborgen berichten, met een label.
- Mijn filters: onderwerpen, bronnen en verhalen direct instellen. Eerste keer: onderwerpen en gebied kiezen, of overslaan.

### Bronnen
- 30 feeds in plaats van 14, waaronder NRC, de Volkskrant, Trouw, AD, RTL Nieuws, De Telegraaf, NOS-rubrieken, DW, France 24, Euronews, The Verge, Ars Technica en AD Amsterdam. Zie [BRONNEN](docs/BRONNEN.md).
- Afbeeldingen uit de feed, RSS 1.0, puzzels en aanbiedingen genegeerd, HTML-entiteiten omgezet.
- Pagina **Bronnen** met status per feed en de laatste ophaalrondes.

### Uiterlijk en navigatie
- Rustigere kaart: titel, bron en tijd, afbeelding, en de overige acties achter ⋯.
- Eigen SVG-iconen, Menu rechtsboven (filters, bronnen, instellingen, uitloggen), zijbalk vanaf 768 px, tabs die hun laatste scherm onthouden, terugknop op detailpagina's.
- Instellingen: thema (systeem, licht, donker), lokaal gebied, account en versie.
- Laadscherm, foutpagina en 404 in het Nederlands.
- Agenda: plaats wisselt direct, lopende tentoonstellingen apart, volgen en verbergen zonder paginasprong. Finance: feednieuws per instrument en een label bij een verouderde koers.

### Kwaliteit
- `npm run browser`: browsercontrole op 360 en 1280 px voor 16 schermen, plus de stromen verbergen met Ongedaan maken en filteren.
- Tests voor onderwerpherkenning, verhaalkoppeling, bundeling, tijdsverval en spreiding.

## [0.1.0] – 27 november 2026

Eerste versie: Vandaag, Mijn Nieuws, Ontdekken met Lokaal Amsterdam, dossiers, filters, Finance, Agenda en Uitagenda, ingest-worker en Android-schil. Zie [BUILD_LOG](docs/BUILD_LOG.md).
