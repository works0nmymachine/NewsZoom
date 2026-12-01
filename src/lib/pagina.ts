import 'server-only';
import { inhoudMetFeeds } from './feeds';
import { naamVoor, profielVan } from './profiel';
import { regelsVan } from './regels';
import { vereisGebruiker } from './sessie';

/** Wat bijna elke pagina nodig heeft: ingelogde gebruiker, regels, inhoud en het persoonlijke profiel. */
export async function paginaContext(zoekterm = '') {
  const begin=performance.now();
  const gebruiker = await vereisGebruiker();
  const sessie=performance.now();
  const [regels, inhoud] = await Promise.all([regelsVan(gebruiker.id), inhoudMetFeeds(zoekterm)]);
  const geladen=performance.now();
  const profiel = await profielVan(gebruiker.id, inhoud);
  const klaar=performance.now();
  if(klaar-begin>500)console.info('[nz-perf] paginaContext',JSON.stringify({sessie_ms:Math.round(sessie-begin),inhoud_ms:Math.round(geladen-sessie),profiel_ms:Math.round(klaar-geladen),items:inhoud.items.length}));
  const opties = { profiel, naam: naamVoor(inhoud), vertrouwen: inhoud.vertrouwen };
  return { gebruiker, regels, inhoud, profiel, opties };
}
