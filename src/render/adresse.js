// L'adresse du site sans ses barres finales, lue depuis la fin : une expression régulière ancrée
// sur « $ » repartirait de chaque barre d'une longue suite.
export function sansBarreFinale(adresse) {
  const texte = String(adresse);
  let fin = texte.length;
  while (fin > 0 && texte[fin - 1] === '/') fin -= 1;
  return texte.slice(0, fin);
}
