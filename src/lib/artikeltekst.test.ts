import { describe, expect, it } from 'vitest';
import { haalArtikelTekst, tekstUitHtml } from '../../scripts/nieuws/artikeltekst.mjs';

const lang = 'Databricks kondigde vandaag een nieuwe versie aan van zijn lakehouse-platform met snellere query’s.';
const html = `<html><head><script>var x = "<p>geen tekst</p>";</script></head><body>
  <nav><p>Menu-item dat lang genoeg is om als alinea te tellen maar weg moet.</p></nav>
  <article><h1>Kop</h1><p>${lang}</p><p>${lang} Het bedrijf zegt dat klanten &amp; partners er direct mee kunnen werken.</p><p>${lang} Analisten zien het als antwoord op Snowflake.</p><p>kort</p></article>
  <footer><p>Copyright en andere tekst die we niet willen zien in de samenvatting.</p></footer></body></html>`;

describe('artikeltekst', () => {
  it('haalt alleen de alinea’s uit het artikel, zonder menu, scripts en voettekst', () => {
    const t = tekstUitHtml(html)!;
    expect(t).toContain('klanten & partners');
    expect(t).not.toMatch(/Menu-item|Copyright|geen tekst|kort$/);
    expect(t.split('\n')).toHaveLength(3);
  });
  it('te weinig tekst (betaalmuur): null', () => {
    expect(tekstUitHtml('<article><p>Log in om dit artikel te lezen, het is alleen voor abonnees.</p></article>')).toBeNull();
  });
  it('fout of geen HTML: null, nooit een uitzondering', async () => {
    expect(await haalArtikelTekst('https://x.test/a', async () => ({ status: 403, headers: {}, body: '' }))).toBeNull();
    expect(await haalArtikelTekst('https://x.test/a', async () => { throw new Error('netwerk'); })).toBeNull();
    expect(await haalArtikelTekst('https://x.test/a', async () => ({ status: 200, headers: { 'content-type': 'text/html' }, body: html }))).toContain('lakehouse');
  });
});
