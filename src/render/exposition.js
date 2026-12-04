// Le mur de la nuit hors de la 3D : « /exposition » dans un navigateur, « curl -sL nuitlucide.fr/exposition »
// au terminal. Les mêmes cartels qu'à la borne de la baie, composés à partir des choix des visiteurs.
import { esc, typo } from '../musee/visite.js';
import { page } from './page.js';
import { renderPage } from './terminal.js';

const MENTION = 'Des souvenirs imaginés pour le musée, composés à partir de choix de visiteurs.';

const rapportes = (n) => (n > 0 ? `${n} souvenir${n > 1 ? 's' : ''} rapporté${n > 1 ? 's' : ''} par les visiteurs.` : 'Le mur attend son premier visiteur : voici les cartels d’ouverture.');
const vers = (s) => `Souvenir du futur, vers ${s.annee}`;

export function pageMur({ titre, intro }, { souvenirs, depots }, site = 'https://nuitlucide.fr') {
  const cartels = souvenirs.map((s) => `<li><article class="cartel cartel-futur" data-etat="reveille" aria-labelledby="mur-${esc(s.id)}">
<h3 id="mur-${esc(s.id)}" class="cartel-titre">${typo(s.titre)}</h3>
<p class="cartel-qui">${typo(s.qui)}</p>
<p class="cartel-date">${typo(vers(s))}</p>
<p class="cartel-texte">${typo(s.texte)}</p>
<p class="cartel-mentions">${esc(s.numero)}</p>
</article></li>`).join('\n');
  return page(titre, `<h1>${typo(titre)}</h1>
<p class="chapeau">${typo(intro)}</p>
<p>${typo(`${MENTION} ${rapportes(depots)}`)}</p>
<p><a class="bouton" href="/musee/">Accrocher le tien à la borne de la baie</a></p>
<h2>Le mur de la nuit</h2>
<ol class="visite-oeuvres">
${cartels}
</ol>`, { url: `${site}/exposition`, description: `${MENTION} ${rapportes(depots)}` });
}

export function texteMur({ titre }, { souvenirs, depots }, site) {
  return renderPage({
    titre,
    sousTitre: `${MENTION} ${rapportes(depots)}`,
    sections: souvenirs.map((s) => ({ titre: s.titre, texte: `${s.qui} · ${vers(s)} · ${s.numero}\n\n${s.texte}` })),
    liens: [
      { label: 'Accrocher le tien à la borne', url: `${site}/musee/` },
      { label: 'Le mur dans un navigateur', url: `${site}/exposition` },
      { label: 'Tout le musée au terminal', url: site },
    ],
  });
}
