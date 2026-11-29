import { describe, expect, it } from 'vitest';
import { detailsUitHtml } from '../../scripts/nieuws/paginadetails.mjs';

describe('details van een evenementpagina', () => {
  it('schema.org Event gaat voor', () => {
    const html = `<script type="application/ld+json">{"@type":"MusicEvent","description":"Een avond &amp; jazz.","offers":{"price":"25.50","priceCurrency":"EUR"},"location":{"address":{"streetAddress":"Lijnbaansgracht 234A","postalCode":"1017 PH","addressLocality":"Amsterdam"}}}</script><meta property="og:description" content="Iets anders">`;
    expect(detailsUitHtml(html)).toMatchObject({ beschrijving: 'Een avond & jazz.', prijs: '€ 25,50', adres: 'Lijnbaansgracht 234A, 1017 PH, Amsterdam' });
  });
  it('anders og:description en een prijs uit ingebedde gegevens', () => {
    const html = `<meta property="og:description" content="Elmiene’s stem is onmiskenbaar."><script id="__NEXT_DATA__">{"price":"€ 33,35"}</script>`;
    expect(detailsUitHtml(html)).toMatchObject({ beschrijving: 'Elmiene’s stem is onmiskenbaar.', prijs: '€ 33,35', adres: null });
  });
  it('niets bruikbaars: leeg, geen fout', () => {
    expect(detailsUitHtml('<html></html>')).toMatchObject({ beschrijving: null, prijs: null });
  });
});
