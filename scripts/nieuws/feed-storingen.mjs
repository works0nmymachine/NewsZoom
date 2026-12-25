// Melding voor beheerders als nieuwsfeeds niet meer werken: één gebundelde melding per ronde, pas na drie
// mislukte pogingen, en niet opnieuw voor dezelfde feed. Agendabronnen melden zich in scripts/bronnen/sync.mjs.

export async function feedStoringen(db, gestart) {
  const { rows } = await db.query(
    `SELECT id, naam, laatste_fout FROM nz_feedbronnen
     WHERE connector = 'rss' AND actief AND NOT gepauzeerd AND rss_fouten = 3 AND laatste_controle >= $1 ORDER BY naam`, [gestart]);
  if (!rows.length) return 0;
  const een = rows.length === 1;
  await db.query(
    `INSERT INTO nz_meldingen (gebruiker, soort, titel, tekst, link, groep_sleutel, aantal)
     SELECT id, 'bron-fout', $1, $2, $3, 'bron-fout:rss', $4 FROM nz_gebruikers WHERE rol = 'beheerder'
     ON CONFLICT (gebruiker, groep_sleutel) WHERE gelezen_at IS NULL AND groep_sleutel IS NOT NULL
     DO UPDATE SET titel = EXCLUDED.titel, tekst = EXCLUDED.tekst, link = EXCLUDED.link, aantal = EXCLUDED.aantal, bijgewerkt_at = now()`,
    [een ? `Bron ${rows[0].naam} werkt niet` : `${rows.length} nieuwsbronnen werken niet`,
      `Drie keer op rij mislukt: ${rows.map((r) => `${r.naam} (${r.laatste_fout})`).join(', ')}`.slice(0, 900),
      een ? `/bronnen/${encodeURIComponent(rows[0].id)}` : '/bronnen', rows.length],
  );
  return rows.length;
}
