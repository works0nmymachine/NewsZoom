# News Engine — uitbreiding 30 november 2026 (0.6.0 kandidaat)

## Gebouwd
Permanente gebeurtenissen met gewogen woordvergelijking, woordindex en optionele lokale meertalige embeddings; conservatieve getalcontrole en bijna-letterlijke syndicatieherkenning; handmatige correctie; versiegeschiedenis en verschillen sinds gelezen; extractieve kernzinnen; cache per gebeurtenis- en Finance-inhoudshash; archiefzoeken; bronplanning, backoff en bronbijdragen; OPML; optionele RSSHub/RSS-Bridge-ontdekking met originele uitgeverspoort; bewaarde gebeurtenissen; Finance-relaties; vrijwillige offline kopie met gesynchroniseerde lees-/bewaaracties en nieuws van gevolgde Finance-scopes.

## Optionele infrastructuur
Alles werkt zonder model en zonder betaalde AI. Alleen als een eigen Ollama-installatie beschikbaar is: stel NZ_EMBEDDING_URL en NZ_EMBEDDING_MODEL in, laad het model (bijvoorbeeld embeddinggemma:300m) op die eigen server. Geen nieuwe service op de gedeelde host zonder RAM-meting. Embeddings worden na 72 uur in batches gewist; de worker gebruikt woorden als het model niet bereikbaar is. Geen modeldownload of serverinstallatie uitgevoerd. De drempels zijn heuristisch; synthetische tests zijn geen gemeten clusteringkwaliteit op een echte nieuwscollectie.

Stel NZ_RSSHUB_URL / NZ_RSSBRIDGE_URL in voor eigen publieke HTTPS-feedservices, zonder credentials in URL. In Bronnen zoeken → RSSHub / RSS-Bridge kan een beheerder op naam/namespace zoeken. Parameterloze routes worden getest en als voorstellen opgeslagen; geen automatische goedkeuring. Documentatie: https://rss-bridge.github.io/rss-bridge/For_Developers/Actions.html en https://rsshub-doc.pages.dev/en/api. Infrastructuur niet geïnstalleerd of live getest. Routes met verplichte parameters blijven handmatig.

## Offline
Opt-in, lokale leeskopie; geen volledige sitecache of wachtwoorden. Vandaag, Gevolgd, Bewaard en nieuws van opgeslagen Finance-scopes. Alleen gelezen/ongelezen en bewaren/verwijderen worden gesynchroniseerd; andere instellingen en koersgrafieken niet offline. Acties zijn idempotent per UUID, oude leesversies markeren nieuwe versies niet gelezen. Bij samengevoegde/vervallen gebeurtenissen vervalt een oude actie. Bij bewaren/verwijderen wint de laatst gesynchroniseerde actie. Niet getest in Android-WebView of op een echt toestel.

## Retentie
Normale bronartikelen volgen NZ_BEWAAR_DAGEN (standaard 60), opgeslagen gebeurtenissen en actieve dossierkoppelingen blijven bewaard. Niet-bewaarde gebeurtenissen: minimaal tien recente versies, oudere versies na 30 dagen opruimen; oude AI-cacheversies na 90 dagen. Dit is geen hard maximum voor de database, geen VACUUM FULL en geen wijziging van andere apps.

## Releasecontrole
CI NewsZoom (Actions, handmatig) op feature/news-engine-improvements uitvoeren: migraties twee keer, integratiescript, lint, typecheck, unit tests en build. Integratiescript draait uitsluitend op lege lokale testdatabase met NZ_TEST_DB=1. Daarna browser en Android testen. Directe controles van pure functies zijn uitgevoerd; volledige CI/migratie/build nog niet. Geen deployment of productiegegevens gewijzigd.

## Bereikbaarheid en snelheid
Weg/OV-keuze; wegnummer uit DATEX-locatievelden, toelichting of bekend adres; conservatieve bundeling van dubbele meldingen binnen en tussen bronnen zonder ruwe data te verwijderen. OV zonder coördinaten landelijk zichtbaar; NS vereist bestaande koppeling/API-key, andere vervoerders alleen indien bron aanwezig. Detailpagina doet geen externe geocoding tijdens laden. SQL selecteert eerst modus, periode, regio/gevolgde wegen; Vandaag deelt de verkeersquery per request. Minder automatische prefetch, begrensde kaarten, index op nieuwe nieuwsitems en uitgestelde offline refresh. Geen live snelheidsmeting of productie-uitrol.
