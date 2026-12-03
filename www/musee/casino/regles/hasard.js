// Le hasard du casino : un entier dans [0, n[, tiré par crypto.getRandomValues et sans biais
// (les valeurs qui rendraient le modulo inégal sont rejetées). Sert au navigateur comme au serveur.
const MAX = 2 ** 32;
const tampon = new Uint32Array(1);

export function entierAleatoire(n, source = globalThis.crypto) {
  if (!Number.isInteger(n) || n < 1 || n > MAX) throw new RangeError(`entierAleatoire : ${n} n'est pas un entier entre 1 et 2^32`);
  const limite = MAX - (MAX % n);
  let x;
  do {
    source.getRandomValues(tampon);
    x = tampon[0];
  } while (x >= limite);
  return x % n;
}
