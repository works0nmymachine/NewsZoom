// Zonsopkomst en zonsondergang op basis van coördinaten, zonder API of AI.
// NOAA-formules (benadering, nauwkeurig genoeg voor themakeuze; geen astronomische toepassing).
const rad = Math.PI / 180;
const deg = 180 / Math.PI;
const datumVanPlaats = (nu, tijdzone) => {
  const delen = new Intl.DateTimeFormat('en-GB', { timeZone: tijdzone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(nu);
  const p = Object.fromEntries(delen.map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day);
};

export function zonTijden(nu, lat, lon, tijdzone = 'Europe/Amsterdam') {
  if (![lat, lon].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const dag = datumVanPlaats(nu, tijdzone);
  const jaar = new Date(dag).getUTCFullYear();
  const dagNr = (dag - Date.UTC(jaar, 0, 1)) / 86400000 + 1;
  const aantal = ((2 * Math.PI) / 365) * (dagNr - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(aantal) - 0.032077 * Math.sin(aantal)
    - 0.014615 * Math.cos(2 * aantal) - 0.040849 * Math.sin(2 * aantal));
  const decl = 0.006918 - 0.399912 * Math.cos(aantal) + 0.070257 * Math.sin(aantal)
    - 0.006758 * Math.cos(2 * aantal) + 0.000907 * Math.sin(2 * aantal)
    - 0.002697 * Math.cos(3 * aantal) + 0.00148 * Math.sin(3 * aantal);
  const cosUur = (Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl))) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosUur > 1 || cosUur < -1) return null; // pooldag/-nacht: systeemvoorkeur gebruiken
  const uur = Math.acos(cosUur) * deg;
  return { opkomst: new Date(dag + (720 - 4 * (lon + uur) - eq) * 60000),
    ondergang: new Date(dag + (720 - 4 * (lon - uur) - eq) * 60000) };
}

export function zonIsDonker(nu, lat, lon, tijdzone = 'Europe/Amsterdam') {
  const tijden = zonTijden(nu, lat, lon, tijdzone);
  return tijden ? nu < tijden.opkomst || nu >= tijden.ondergang : null;
}
