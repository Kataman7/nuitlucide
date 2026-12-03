// Le cartel en HTML, par-dessus la 3D : il écoute « souvenir-reveille » et s'efface tout seul.

export function texteAnnee(oeuvre) {
  return oeuvre.type === 'futur' ? `Souvenir du futur · ${oeuvre.annee}` : String(oeuvre.annee);
}

export function monterCartel(element, { cible = globalThis.window, duree = 7000, minuterie = globalThis } = {}) {
  const titre = element.querySelector('[data-cartel="titre"]');
  const annee = element.querySelector('[data-cartel="annee"]');
  const resume = element.querySelector('[data-cartel="resume"]');
  let delai = null;
  const cacher = () => {
    element.classList.remove('visible');
    delai = null;
  };
  const montrer = (o) => {
    titre.textContent = o.titre;
    annee.textContent = texteAnnee(o);
    resume.textContent = o.resume;
    element.dataset.type = o.type;
    element.classList.add('visible');
    if (delai) minuterie.clearTimeout(delai);
    delai = minuterie.setTimeout(cacher, duree);
  };
  const ecoute = (e) => montrer(e.detail);
  cible.addEventListener('souvenir-reveille', ecoute);
  return { montrer, cacher, detacher: () => cible.removeEventListener('souvenir-reveille', ecoute) };
}

export function monterCompteur(element, total, { cible = globalThis.window } = {}) {
  const ecrire = (n) => {
    element.textContent = `${n} / ${total} souvenirs réveillés`;
  };
  ecrire(0);
  const ecoute = (e) => ecrire(e.detail.trouvees);
  cible.addEventListener('souvenir-reveille', ecoute);
  return () => cible.removeEventListener('souvenir-reveille', ecoute);
}
