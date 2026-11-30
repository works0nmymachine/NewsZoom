import 'server-only';
import { inhoudMetFeeds } from './feeds';
import { naamVoor, profielVan } from './profiel';
import { regelsVan } from './regels';
import { vereisGebruiker } from './sessie';

/** Wat bijna elke pagina nodig heeft: ingelogde gebruiker, regels, inhoud en het persoonlijke profiel. */
export async function paginaContext(zoekterm = '') {
  const gebruiker = await vereisGebruiker();
  const [regels, inhoud] = await Promise.all([regelsVan(gebruiker.id), inhoudMetFeeds(zoekterm)]);
  const profiel = await profielVan(gebruiker.id, inhoud);
  const opties = { profiel, naam: naamVoor(inhoud), vertrouwen: inhoud.vertrouwen };
  return { gebruiker, regels, inhoud, profiel, opties };
}
