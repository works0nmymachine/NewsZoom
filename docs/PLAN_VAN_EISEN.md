# Plan van eisen

Alle eisen aan NewsZoom op één plek, met de status. Bijgewerkt op 25 december 2026 na een controle van elke eis tegen de code en het scherm.

**Bronnen van de eisen:** de verzoeken van de eigenaar, het [implementatieplan](IMPLEMENTATION_PLAN.md) en de ontwerpdocumenten ([functioneel ontwerp](FUNCTIONEEL_ONTWERP.md), [Agenda](AGENDA.md), [Finance](FINANCE.md)).

**Status**

| Teken | Betekenis |
| --- | --- |
| ✅ | Gebouwd en gecontroleerd: test, browser of echte bron. Zegt niets over uitrol |
| 🟡 | Gebouwd, maar deels gecontroleerd of deels gedekt; de reden staat erbij |
| ⛔ | Wacht op iets buiten de code (sleutel, toegang, blokkade) |

"Uitgerold" staat hier bewust niet bij: zie de laatste run van de workflow Deploy NewsZoom.

## 1. Werkwijze en techniek

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| T1 | Alles direct op `main` | Geen andere branches of PR's nodig | ✅ |
| T2 | Deploy alleen handmatig | Een push start geen workflow | ✅ |
| T3 | Eigen server, eigen schema's in de gedeelde database | Andere apps blijven ongemoeid | ✅ |
| T4 | Inloggen met het craftstudio-account | Gegevens per gebruiker gescheiden (RLS en tests) | ✅ |
| T5 | Geheimen alleen op de server | Geen sleutel in repo, app of logs | ✅ |
| T6 | PWA en Android-schil met Capacitor | De app laadt de live site | 🟡 schil en workflow staan er; APK niet gebouwd en niet op een telefoon getest |
| T7 | Nieuws blijft binnenkomen als AI uitvalt | Ophalen staat los van de AI-wachtrij | ✅ |
| T8 | Botbeveiliging niet omzeilen | Geblokkeerde bron staat als storing met reden | ✅ |

## 2. Vandaag en lezen

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| V1 | Startscherm met Nederland, Wereld, Lokaal, Volgen, Technologie, Breaking en eigen secties | Volgorde, tonen, aantal en inklappen instelbaar | ✅ |
| V2 | Sorteren op nieuwste, relevant of belang | Keuze blijft bewaard | ✅ |
| V3 | Meer laden op dezelfde pagina | Standaard vijf, instelbaar | ✅ |
| V4 | Bij elk bericht de categorie | Onderwerp en verhaallabel boven de kop | ✅ |
| V5 | Bericht opent eerst in de app | Korte samenvatting plus link naar het origineel | ✅ |
| V6 | Eén onderwerp niet drie keer | Berichten over hetzelfde gebundeld als "Ook bij" | ✅ |
| V7 | De verwijderde filtertekst en de link Mijn filters daarin komen niet terug | Tekst staat nergens in de app | ✅ |
| V8 | Nieuwe berichten gemarkeerd, leespositie bewaard | Terug komt op dezelfde plek uit | ✅ |
| V9 | Onbevestigde belangrijke claims stil gemarkeerd | Label in het artikel, geen melding | ✅ |
| V10 | Eén afgekeurd shownieuwsbericht raakt niet heel cultuur | Afkeuren geldt voor artikel, verhaal, onderwerp of bron apart | ✅ |
| V11 | Waarom zie ik dit? | Toont de echte factoren uit de score | ✅ |
| V12 | Geleerde voorkeuren bekijken en wijzigen | Mijn filters → Nieuws | ✅ |

## 3. Navigatie en scherm

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| N1 | Terug gaat één niveau omhoog, niet naar het vorige scherm | Volgt het kruimelpad | ✅ |
| N2 | Topbar met hamburger altijd zichtbaar | Ook na scrollen | ✅ |
| N3 | Dun kruimelpad in de topbar | Op elke onderliggende pagina | ✅ |
| N4 | Ontdekken weg, functies elders | Zoeken in de topbar; oude links sturen door | ✅ |
| N5 | Compacte schermen, knoppen van de pagina onderin | Agenda heeft een dock, geavanceerd in panelen | ✅ |
| N6 | Handmatige instellingen met Opslaan en waarschuwing bij weggaan | Geen automatisch opslaan van bewerkingen | ✅ |
| N7 | Licht, donker en op zonstand | Instellingen → Weergave | ✅ |
| N8 | Vaak gebruikte acties komen als knop op de kaart | Hooguit twee, vaste plek, vast te pinnen | ✅ |

## 4. Verhalen, interesses en dossiers

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| D1 | Interesses als tegels in Mijn Nieuws | Tegel opent samenvatting, achtergrond en artikelen | ✅ |
| D2 | Verhalen kiezen in Mijn Nieuws, niet verstopt in Instellingen | Verhalen kiezen staat op de pagina | ✅ |
| D3 | De gele labels zelf beheren | Naam, trefwoorden, onderwerpen wijzigen, verwijderen, herstellen | ✅ |
| D4 | Zelf een verhaal maken, met voorstellen uit het nieuws | Nieuw verhaal toont hoeveel berichten passen | ✅ |
| D5 | Eén opzet voor elk dossier en elke interesse | Aanpassingen bovenaan (bronnen in de uitklap), achtergrond, zichtbare bronnen, één artikellijst | ✅ |
| D6 | Een gevolgd dossier is een interesse | Verschijnt als tegel | ✅ |
| D7 | Het dossier groeit mee | Oudere artikelen blijven onder Eerder; AI vult aan | 🟡 artikelen ✅, AI-aanvulling niet met echte sleutel getest |
| D8 | Volgen in eigen woorden met afbakening en voorbeelden | Volgen start direct, concept blijft bewerkbaar | 🟡 idem |
| D9 | Hoort erbij / hoort er niet bij / meer of minder relevant | Geldt alleen voor dat verhaal | ✅ |
| D10 | Wat verandert dit artikel ten opzichte van het verhaal | Ingeklapt blok met nieuw, veranderd, gelijk en belang | 🟡 idem |
| D11 | Verfijnen op context, gebeurtenis, organisatie, claim of periode | Resultaat met bronnen in het dossier | 🟡 idem |

## 5. Bronnen

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| B1 | Bronnen per doel, met een Toevoegen-knop per onderdeel | Verkeer, Evenementen, Films, Nieuws | ✅ |
| B2 | Toevoegen op naam, website, RSS of API | Koppeling wordt echt getest met voorbeelden | ✅ |
| B3 | Bronnen voorstellen die er nog niet zijn | Alleen niet-gekoppelde bronnen | ✅ uit het register; ⛔ zoeken met AI vraagt een sleutel |
| B4 | Adres, type verbinding en doelen aanpassen | Nieuwe verbinding eerst getest | ✅ |
| B5 | Eén bron naar meerdere plekken, per item gerouteerd | A10-afsluiting in Agenda, bij grote hinder ook op Vandaag | ✅ |
| B6 | Nieuwe uitgevers verborgen tot goedkeuring | Ook in bulk goed- of afkeuren, week uitstellen | ✅ |
| B7 | Vertrouwen bepaalt alleen de bevestigingseis | Bron wordt niet minder getoond | ✅ |
| B8 | Status per bron | Laatst gelukt, poging, aantal, versheid, fout, pauzeren, opnieuw verbinden | ✅ |
| B9 | Melding bij kapotte bronnen | Na drie mislukte pogingen; nieuwsfeeds gebundeld in één melding | ✅ |
| B10 | Rijkswaterstaat/NDW standaard aan, ook voor Vandaag → Nederland | Drie koppelingen, zonder handwerk | ✅ |
| B11 | Minstens vijf evenementbronnen, waaronder I amsterdam | Vijf agenda's van I amsterdam plus RAI | ✅ |

## 6. Agenda: Bereikbaarheid

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| R1 | Afsluitingen, werk, ongevallen: nu, gepland en voorbij | Status altijd berekend op dit moment | ✅ |
| R2 | Elke weg zichtbaar en aan te tikken | Regel opent detail met kaart, periode, hinder en bron | ✅ |
| R3 | Richting per weg | Pijl met richting of rijrichting als de bron die geeft | ✅ |
| R4 | Wegen volgen los van je plek | Chips bovenaan | ✅ |
| R5 | Filter op plek, straal, periode en soort | Ook Heel Nederland | ✅ |
| R6 | Trein, tram, metro en bus | Zonder sleutel via OVapi: GVB en treinen | ✅; ⛔ NS-koppeling vraagt `NS_API_KEY` |
| R7 | Compacte lijst en kleinere kaart | Kaart als aparte weergave | ✅ |
| R8 | Grote hinder in de buurt op Vandaag → Lokaal | Verdwijnt als het is opgelost | ✅ |

## 7. Agenda: Uitgaan en Films

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| U1 | Eerst een categorie kiezen | Tegels met kleur, pictogram en aantal | ✅ |
| U2 | Categorieën los aan en uit | Combineren, en als standaard bewaren | ✅ |
| U3 | Filter op periode, plek, prijs, gezin, binnen/buiten, genre en tekst | Werkt op echte gegevens | ✅ genre en binnen/buiten alleen waar de bron het duidelijk maakt |
| U4 | Per podium zoeken | Hele komende agenda van dat podium | ✅ |
| U5 | Evenement, film of podium volgen of verbergen | Tegel Gevolgd; terug te draaien in Filters → Agenda | ✅ |
| U6 | Meer info per evenement | Beschrijving, prijs, adres, website, Maps, in je agenda | ✅ |
| U7 | Datum met context | Vandaag, morgen, dit weekend, nog x dagen | ✅ |
| U8 | Kaart met evenementen | Naast de lijst | ✅ |
| U9 | Films onder Uitgaan, met echte tijden | Tijden alleen als de bron ze levert | ✅ LAB111 met tijden, Pathé Tuschinski zonder |
| U10 | Landelijke filmreleases | Via TMDB | ⛔ `TMDB_API_KEY` |
| U11 | Concerten van grote zalen | Via Ticketmaster | ⛔ `TICKETMASTER_API_KEY`; getest met een voorbeeldantwoord |
| U12 | Melkweg, Paradiso, Uitkrant, Eventbrite, Meetup | Officiële koppeling | ⛔ blokkade, geen feed of account met voorwaarden |
| U13 | Lege agenda zegt waarom | Geen bron, storing, filters of niets | ✅ |
| U14 | Keuze ook voor volgende edities | Knoppen Ook volgende edities en Alle edities verbergen; werkt op titel zonder jaartal of editienummer | ✅ |

## 8. Finance

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| F1 | Koers boven aan de aandeelpagina | Eerste blok | ✅ |
| F2 | Index → fonds → aandeel, met laatste nieuws | Overal één pagina per aandeel | ✅ |
| F3 | Europese indices | AEX, DAX, CAC 40, Euro Stoxx 50, FTSE 100 | ✅ |
| F4 | Ticker zoeken en toevoegen | Eigen instrumenten bewaard | ✅ |
| F5 | Grafiek werkt goed met aanraken | Aflezen met de vinger, nieuwspunten in de grafiek | ✅ in de browser; niet op een echte telefoon |
| F6 | Nieuws dat echt over het bedrijf gaat | Direct nieuws eerst, sector en economie ingeklapt | ✅ |
| F7 | Koerswijziging per bericht met meetvenster | 1 of 5 handelsdagen; crypto 24 uur of 7 dagen | ✅ op de vaste instrumenten |
| F8 | Financieel nieuws komt uit de bronnen | Rondes om 6, 12 en 18 uur | ✅ |
| F9 | Databricks: functies, bedrijf en dataplatformmarkt | Interesse met vakbronnen | ✅ |
| F10 | Een hele markt volgen, met deelmarkten en spelers, ook zonder beurskoers | Eigen blok in Finance; per deel te filteren | ✅ |

## 9. AI

| Nr | Eis | Klaar als | Status |
| --- | --- | --- | --- |
| A1 | Tien functies apart instelbaar | Model, modus, instructies, limieten, versies, test, herstellen | 🟡 niet met een echte sleutel getest |
| A2 | OpenAI en Anthropic, ook GPT-4.1, mini en nano | Ophalen bij de provider of zelf invoeren; geen prijs betekent niet te kiezen | 🟡 idem |
| A3 | $10 per maand, harde grens | Reservering vooraf, melding bij 80% en 100% | ✅ met nagebootste aanroepen |
| A4 | Tokens en kosten zichtbaar | Per dag, maand, model en functie | ✅ idem |
| A5 | Zoeken op het web alleen op verzoek | Geen geplande scans | ✅ |
| A6 | Eigen instructies per sectie, onderwerp en verhaal | Met versies | ✅ |
| A7 | AI is niet nodig om de app te gebruiken | Zonder sleutel zegt de app wat er niet kan | ✅ |

## Wat de eigenaar moet doen

Alles hieronder kan alleen op de server of bij een aanbieder. Uitleg: [OWNER_SETUP](OWNER_SETUP.md) en [SERVER_SETUP §5.1](SERVER_SETUP.md#51-geheimen).

1. De workflow Deploy NewsZoom starten.
2. `NZ_BEHEERDERS` zetten, als dat nog niet is gedaan.
3. `OPENAI_API_KEY` of `ANTHROPIC_API_KEY` voor alle AI-functies.
4. Naar keuze: `TICKETMASTER_API_KEY`, `TMDB_API_KEY`, `NS_API_KEY`.

## Bijhouden

Een nieuwe wens krijgt hier een regel met een nummer. Zet een eis pas op ✅ als hij werkt met echte gegevens of een test, niet als alleen het scherm er is.
