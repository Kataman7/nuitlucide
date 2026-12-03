// « Ouvert de 16 h 39 » : taper un code de chiffres n'importe où déclenche une action.
export function ecouterCode(cible, code, action) {
  let tampon = '';
  const surTouche = (e) => {
    if (!/^\d$/.test(e.key)) return;
    tampon = (tampon + e.key).slice(-code.length);
    if (tampon === code) {
      tampon = '';
      action();
    }
  };
  cible.addEventListener('keydown', surTouche);
  return () => cible.removeEventListener('keydown', surTouche);
}
