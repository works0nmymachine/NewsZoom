# Finance

**Stand (december 2026).** Van marktbeeld naar index, van index naar fonds, van fonds naar één pagina per aandeel. Die pagina toont eerst de koers, dan de grafiek met nieuwspunten, dan het nieuws. Berichten die het bedrijf zelf noemen staan bovenaan; sector- en economienieuws staat ingeklapt. Status per eis: [plan van eisen](PLAN_VAN_EISEN.md#8-finance). **Markten en bedrijven** in Finance toont markten en bedrijven zonder koers. Je geeft zelf de deelmarkten en spelers op en filtert daarop; staat een speler ook in Finance, dan zie je de koers erbij. NewsZoom bepaalt de delen niet zelf.

## Marktbeeld

Voor een gekozen periode, bijvoorbeeld vorige week, ziet de gebruiker hoeveel de belangrijkste indices en sectoren bewogen en welke bedrijven het meeste verklaarden van de indexbeweging, voor zover de data dat ondersteunen. Toon koersrendement en bijdrage aan de index apart. Gevolgde aandelen en crypto, zoals Nvidia en Bitcoin, staan in een persoonlijke watchlist.

## Detail van een aandeel of crypto

Koppel een koersgrafiek aan een nieuwstijdlijn. Bij een gekozen periode of beweging toont de app het rendement, een passende benchmark en relevante publicaties. Toon wanneer een bericht verscheen en of dat voor, tijdens of na de beursuren was. Bitcoin handelt doorlopend. Maak bij vergelijkingen duidelijk welke tijdzone en meetperiode gebruikt worden.

## Koerswijziging per nieuwsbericht

Toon per nieuwsbericht hoeveel procent de koers na publicatie is gestegen of gedaald. Vermeld steeds het meetvenster. **Voorstel:** bied bij aandelen de eerste handelsdag en vijf handelsdagen aan, en bij doorlopend verhandelde crypto 24 uur en zeven dagen. Gebruik de laatst beschikbare koers vóór publicatie als referentie en bereken de wijziging als `(eindkoers / referentiekoers − 1) × 100%`.

Bij nieuws buiten beursuren begint het handelsvenster bij de eerstvolgende sessie. De referentie blijft de laatst beschikbare koers vóór publicatie, zodat een openingssprong meetelt. Vermeld bij ontbrekende of nog onvolledige koersdata dat de wijziging nog niet beschikbaar is.

- **Tijdlijn.** Elk bericht toont de publicatietijd, het gekozen meetvenster en de procentuele koerswijziging, bijvoorbeeld **−2,4% na één handelsdag**.
- **Grafiek.** Markeer de publicatie op de tijdas. Bij selectie toont de grafiek hetzelfde percentage en licht het de periode tussen de referentiekoers en eindkoers uit. Selectie in de tijdlijn opent dezelfde markering op de grafiek.

Het percentage beschrijft de gemeten beweging na publicatie. De duiding vermeldt afzonderlijk welke nieuwe informatie en bredere marktbewegingen mogelijk meespeelden.

## Een markt als interesse volgen

Met **Interesse toevoegen** kun je een hele markt volgen, bijvoorbeeld **Datamarkt**. Geef die interesse een eigen overzicht in Finance en toon relevante ontwikkelingen ook in Mijn Nieuws. Databricks kan daarin één van de spelers zijn, naast beursgenoteerde bedrijven zoals Snowflake en andere relevante aanbieders.

**Voorstel:** laat de gebruiker de markt afbakenen met deelonderwerpen, bijvoorbeeld datawarehouses, dataplatformen, data-integratie en datagovernance. Je kunt een deelonderwerp of speler toevoegen, volgen of dempen. De tijdlijn bundelt relevante ontwikkelingen zoals overnames, financieringsrondes, productintroducties en kwartaalcijfers. Leg per update uit wat er nieuw is en voor welk deel van de markt het gevolgen kan hebben.

Toon koersbewegingen van beursgenoteerde spelers afzonderlijk. Als er een passende index of ETF beschikbaar is, label die als vergelijking en geef aan welk deel van de markt die vertegenwoordigt.

## Bedrijven volgen zonder beurskoers

Je kunt een bedrijf zoals Databricks als interesse toevoegen zonder een ticker op te geven. Finance toont relevante ontwikkelingen, zoals financieringsrondes, waarderingen met bron en datum, productnieuws en eventuele beursplannen. Een gemelde waardering is geen koerspunt. De koersgrafiek en procentuele koerswijziging worden beschikbaar zodra er betrouwbare koersdata voor het bedrijf zijn.

## Wat wist de markt al?

1. **Eerder bekend.** Link naar de eerste publicatie en vermeld wat toen bekend was.
2. **Nieuw in deze periode.** Benoem het concrete nieuwe feit, de bevestiging of de reactie. Koppel herhaalde berichtgeving aan dezelfde ontwikkeling.
3. **Mogelijke invloed.** Leg uit waarom het nieuwe feit verwachtingen kan veranderen en noem relevante markt- of sectorbewegingen.
4. **Onzekerheid.** Maak duidelijk welke verklaring door bronnen wordt ondersteund en wanneer er geen duidelijke aanleiding te vinden is.

### Fictief voorbeeld

Een gerucht over een leverancier circuleert al twee weken. Deze week bevestigt een grote klant dat orders worden gepauzeerd. Het nieuwe feit is de bevestigde pauze. Die kan de omzetverwachting drukken. Als de hele sector tegelijk daalt, kan een deel van de koersbeweging samenhangen met bredere verkoopdruk.
