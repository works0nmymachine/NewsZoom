// Leesbare naam per uitgever. data/feeds.json groepeert feeds met een korte sleutel (nos, nu-nl); die sleutel is
// geen naam om te tonen. Alleen een naam die nog gelijk is aan de sleutel wordt vervangen, dus een naam die een
// beheerder zelf heeft aangepast blijft staan.
export const UITGEVER_NAAM = {
  nos: 'NOS', 'nu-nl': 'NU.nl', ad: 'AD', databricks: 'Databricks', snowflake: 'Snowflake', dbt: 'dbt Labs', 'microsoft-fabric': 'Microsoft Fabric',
  'google-cloud': 'Google Cloud', siliconangle: 'SiliconANGLE', techcrunch: 'TechCrunch', infoworld: 'InfoWorld', 'data-engineering-weekly': 'Data Engineering Weekly',
};
export const uitgeverNaam = (sleutel) => UITGEVER_NAAM[sleutel] ?? sleutel;

export async function uitgeverNamenBijwerken(db) {
  const r = await db.query(
    `UPDATE nz_uitgevers u SET naam = x.naam FROM unnest($1::text[], $2::text[]) AS x(sleutel, naam) WHERE u.naam = x.sleutel AND u.naam <> x.naam`,
    [Object.keys(UITGEVER_NAAM), Object.values(UITGEVER_NAAM)],
  );
  return r.rowCount ?? 0;
}
