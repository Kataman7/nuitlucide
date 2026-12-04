// Le final de 16 h 39 : les vingt lucioles retrouvées, l'horloge du hall marque 16:39 et tout le musée s'allume
// (la lumière « révélée » partout, salles cuites comprises), puis la plaque des fondateurs, et le retour :
// l'année redescend de 2046 à 2026, quelques minutes avant la 20e édition. ?final=1 le joue tout de suite.

export const HEURE_FINALE = { h: 16, m: 39 };
export const TEXTES_FINAL = {
  titre: 'Les vingt Nuits sont retrouvées',
  plaque:
    'Il est 16 h 39, tout le musée s’allume. Merci à Pierre-Alain Muller, Sébastien Mosser et Mireille Blay-Fornarino, qui ont lancé la Nuit de l’Info, et à toutes celles et ceux qui l’ont tenue éveillée depuis 2007.',
  retour:
    'L’horloge a sauté vingt ans en arrière. Nous sommes le 3 décembre 2026, quelques minutes avant la 20e édition. Tu sais maintenant ce que 2046 garde en mémoire : il ne reste plus qu’à le construire.',
};
const DUREE_ALLUMAGE = 3;
const DUREE_ANNEES = 3.2;

// l'année affichée pendant le retour : 2046, puis elle redescend jusqu'à 2026 (plus vite au début)
export function anneeRetour(t, duree = DUREE_ANNEES) {
  const k = Math.min(1, Math.max(0, t / duree));
  return Math.round(2046 - 20 * (1 - (1 - k) ** 3));
}

// niveau de l'allumage général (0 → 1 en 3 s, sans à-coup)
export function niveauAllumage(t, duree = DUREE_ALLUMAGE) {
  const k = Math.min(1, Math.max(0, t / duree));
  return k * k * (3 - 2 * k);
}

export function monterPanneauFinal(doc = globalThis.document) {
  const el = doc.createElement('section');
  el.className = 'fin-1639';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', 'fin-1639-titre');
  el.hidden = true;
  el.innerHTML = `<p class="fin-1639-heure" aria-hidden="true">16:39</p>
    <h2 id="fin-1639-titre" class="fin-1639-titre"></h2>
    <p class="fin-1639-texte"></p>
    <p class="fin-1639-actions"><button type="button" class="bouton fin-1639-suite">Revenir en 2026</button></p>`;
  doc.body?.append(el);
  return el;
}

// torche : la lampe et ses uniformes partagés ; zero : l'éveil commun des matières qui ne sont pas des œuvres
export function creerFinal({ element, torche, calme = false, doc = globalThis.document }) {
  const st = { actif: false, t: 0, etape: null, tAnnees: 0, ambiance: null };
  const titre = element?.querySelector('.fin-1639-titre');
  const texte = element?.querySelector('.fin-1639-texte');
  const heure = element?.querySelector('.fin-1639-heure');
  const suite = element?.querySelector('.fin-1639-suite');
  const chaud = torche.uniforms.uAmbiance.value.clone().setRGB(1, 0.86, 0.68);

  const afficherPlaque = () => {
    st.etape = 'plaque';
    if (!element) return;
    element.hidden = false;
    element.dataset.etape = 'plaque';
    titre.textContent = TEXTES_FINAL.titre;
    texte.textContent = TEXTES_FINAL.plaque;
    heure.textContent = '16:39';
    suite.textContent = 'Revenir en 2026';
    suite.hidden = false;
  };

  const final = {
    get actif() {
      return st.actif;
    },
    get etape() {
      return st.etape;
    },
    // la part d'allumage (0 à 1) : les œuvres et les salles se révèlent avec elle
    get niveau() {
      return st.actif ? (calme ? 1 : niveauAllumage(st.t)) : 0;
    },
    lancer() {
      if (st.actif) return false;
      st.actif = true;
      st.t = 0;
      st.ambiance = torche.uniforms.uAmbiance.value.clone();
      afficherPlaque();
      doc?.dispatchEvent?.(new globalThis.CustomEvent('final-1639', { bubbles: true }));
      return true;
    },
    // la plaque, puis le retour : l'année qui redescend, et le dernier carton
    suivant() {
      if (st.etape === 'plaque') {
        st.etape = 'retour';
        st.tAnnees = 0;
        if (element) {
          element.dataset.etape = 'retour';
          titre.textContent = calme ? '2026' : '2046';
          texte.textContent = TEXTES_FINAL.retour;
          heure.textContent = '16:39';
          suite.textContent = 'Rester dans le musée';
        }
        return true;
      }
      if (st.etape === 'retour') {
        st.etape = 'fini';
        if (element) element.hidden = true;
        return true;
      }
      return false;
    },
    maj(dt) {
      if (!st.actif) return false;
      st.t += dt;
      const k = final.niveau;
      torche.zero.value = k;
      torche.uniforms.uAmbiance.value.copy(st.ambiance).lerp(chaud, k * 0.85);
      if (st.etape === 'retour') {
        st.tAnnees += dt;
        if (titre && !calme) titre.textContent = String(anneeRetour(st.tAnnees));
      }
      return k < 1 || st.etape === 'retour';
    },
  };
  suite?.addEventListener('click', () => final.suivant());
  return final;
}
