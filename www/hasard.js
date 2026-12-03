// Le hasard du musée : un nombre dans [0, 1[ tiré par le navigateur (jamais Math.random),
// et un élément pris au hasard dans une liste.
export const alea = (source = globalThis.crypto) => source.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export function auHasard(liste, x = alea()) {
  if (!liste?.length) return null;
  return liste[Math.min(liste.length - 1, Math.floor(x * liste.length))];
}
