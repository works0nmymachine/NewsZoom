// Deterministisch bronnenoverzicht zonder taalmodel. Geen nieuwe feiten of conclusies verzinnen.
// Elk fragment blijft expliciet gekoppeld aan de uitgever die het publiceerde.
const schoon = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function bronnenoverzicht(artikelen, naamVan, max = 3) {
  const gezien = new Set();
  const uit = [];
  for (const artikel of artikelen) {
    const bron = naamVan(artikel);
    // Alleen daadwerkelijk beschikbare feedtekst; titels zijn al zichtbaar in de bronnenlijst.
    const tekst = schoon(artikel.samenvatting).slice(0, 360);
    if (!tekst || tekst.length < 25) continue;
    const eerste = tekst.split(/(?<=[.!?])\s+/u)[0].slice(0, 220).trim();
    const sleutel = eerste.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (gezien.has(sleutel) || eerste.length < 20) continue;
    gezien.add(sleutel);
    uit.push({ bron, tekst: eerste });
    if (uit.length === max) break;
  }
  return uit;
}
