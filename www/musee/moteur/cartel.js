// Le cartel en HTML, par-dessus la 3D : il écoute « souvenir-reveille », se réveille, puis se rendort tout seul.
// Classes et transitions : celles du cartel du site (/styles.css).

export function texteAnnee(oeuvre) {
  return oeuvre.type === 'futur' ? `Souvenir du futur, vers ${oeuvre.annee}` : String(oeuvre.annee);
}

export function monterCartel(element, { cible = globalThis.window, duree = 8000, minuterie = globalThis } = {}) {
  const titre = element.querySelector('[data-cartel="titre"]');
  const annee = element.querySelector('[data-cartel="annee"]');
  const resume = element.querySelector('[data-cartel="resume"]');
  let delai = null;
  const cacher = () => {
    delete element.dataset.etat;
    delai = null;
  };
  const montrer = (o) => {
    titre.textContent = o.titre;
    annee.textContent = texteAnnee(o);
    resume.textContent = o.resume;
    element.classList.toggle('cartel-futur', o.type === 'futur');
    element.dataset.etat = 'reveille';
    if (delai !== null) minuterie.clearTimeout(delai);
    delai = minuterie.setTimeout(cacher, duree);
  };
  const ecoute = (e) => montrer(e.detail);
  cible.addEventListener('souvenir-reveille', ecoute);
  return { montrer, cacher, detacher: () => cible.removeEventListener('souvenir-reveille', ecoute) };
}

// « 3 / 6 souvenirs réveillés » : le nombre s'allume quand il monte
export function monterCompteur(nombre, libelle, total, { cible = globalThis.window, minuterie = globalThis, duree = 900 } = {}) {
  nombre.textContent = '0';
  libelle.textContent = `/ ${total} souvenirs réveillés`;
  let delai = null;
  const ecoute = (e) => {
    nombre.textContent = String(e.detail.trouvees);
    nombre.dataset.monte = '';
    if (delai !== null) minuterie.clearTimeout(delai);
    delai = minuterie.setTimeout(() => {
      delete nombre.dataset.monte;
      delai = null;
    }, duree);
  };
  cible.addEventListener('souvenir-reveille', ecoute);
  return () => cible.removeEventListener('souvenir-reveille', ecoute);
}
