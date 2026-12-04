// Page du labo de vérification : tout vient de GET /api/labo, les décisions partent en POST.
// Tout texte est posé avec textContent : un motif écrit par un visiteur ne devient jamais du HTML.

const nombre = new Intl.NumberFormat('fr-FR');
const ecrire = (v) => (v == null ? '—' : nombre.format(v));
const quand = (iso) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso));

function creer(doc, balise, attributs = {}, ...enfants) {
  const e = doc.createElement(balise);
  for (const [cle, valeur] of Object.entries(attributs)) {
    if (valeur === false || valeur == null) continue;
    e.setAttribute(cle, valeur === true ? '' : valeur);
  }
  e.append(...enfants.filter((x) => x != null));
  return e;
}

const lienSource = (doc, url, texte) => creer(doc, 'a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, texte);
const nomSource = (url) => url.replace(/^https:\/\/www\./, '');

function barres(doc, liste, editions, resultat) {
  const maximum = Math.max(...editions.map((e) => e.participants ?? 0), 1);
  const calcul = [resultat.multiplication.depart.annee, resultat.multiplication.arrivee.annee];
  liste.replaceChildren(
    ...editions.map((e) => {
      const etat = !e.close ? 'en-cours' : e.cas ? 'signalee' : calcul.includes(e.annee) ? 'calcul' : 'autre';
      const li = creer(doc, 'li', { 'data-etat': etat, title: `${e.annee} : ${ecrire(e.participants)} participants` }, creer(doc, 'span', { class: 'labo-barre' }), creer(doc, 'span', { class: 'labo-annee' }, String(e.annee).slice(2)));
      li.style.setProperty('--part', String((e.participants ?? 0) / maximum));
      return li;
    }),
  );
}

function lignes(doc, corps, editions) {
  corps.replaceChildren(
    ...editions.map((e) =>
      creer(
        doc,
        'tr',
        {},
        creer(doc, 'th', { scope: 'row' }, lienSource(doc, e.source, String(e.annee))),
        ...[e.participants, e.equipes, e.sites, e.defis].map((v) => creer(doc, 'td', {}, ecrire(v))),
        creer(doc, 'td', {}, e.cas ? creer(doc, 'a', { href: `#cas-${e.cas}` }, e.notes.join(', ') || 'cas à rejouer') : e.notes.join(', ') || 'rien à signaler'),
      ),
    ),
  );
}

function comparaison(doc, c) {
  return creer(
    doc,
    'div',
    { class: 'tableau' },
    creer(
      doc,
      'table',
      { class: 'credits labo-comparaison' },
      creer(doc, 'caption', { class: 'labo-legende' }, `${c.titre} : avant et après correction`),
      creer(doc, 'thead', {}, creer(doc, 'tr', {}, ...['Mesure', 'Résultat initial', 'Après correction'].map((t) => creer(doc, 'th', { scope: 'col' }, t)))),
      creer(
        doc,
        'tbody',
        {},
        ...c.mesures.map((m) =>
          creer(
            doc,
            'tr',
            { 'data-change': m.avant !== m.apres },
            creer(doc, 'th', { scope: 'row' }, m.libelle),
            creer(doc, 'td', {}, creer(doc, 'strong', {}, m.avant), m.calculAvant ? creer(doc, 'small', {}, m.calculAvant) : null),
            creer(doc, 'td', {}, creer(doc, 'strong', {}, m.apres), m.calculApres ? creer(doc, 'small', {}, m.calculApres) : null),
          ),
        ),
      ),
    ),
  );
}

const VERDICTS = { confirmee: 'Confirmée', partielle: 'En partie', 'non-lue': 'Page refusée au robot : à lire à la main', 'a-revoir': 'À relire' };

const jourDe = (date) => new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const verdictLisible = (v) => VERDICTS[v] ?? VERDICTS['a-revoir'];
const preuvesLisibles = (preuves) => (preuves.length ? preuves.map((p) => `${p.texte} ${p.trouvee ? '✓' : '✗'}`).join(' · ') : '—');

// Une page fermée au robot et relue au navigateur montre ce que la relecture a vu, et le dit.
function celluleVerdict(doc, r) {
  const vue = r.relecture;
  if (!vue) return creer(doc, 'td', {}, verdictLisible(r.verdict));
  return creer(doc, 'td', {}, `Fermée au robot, relue au navigateur le ${jourDe(vue.le)} : ${verdictLisible(vue.verdict).toLowerCase()}`, creer(doc, 'small', {}, vue.note));
}

function racines(doc, corps, liste) {
  corps.replaceChildren(
    ...liste.map((r) =>
      creer(
        doc,
        'tr',
        { 'data-verdict': r.relecture?.verdict ?? r.verdict },
        creer(doc, 'th', { scope: 'row' }, creer(doc, 'a', { href: `/visite#oeuvre-${encodeURIComponent(r.id)}` }, r.racine), creer(doc, 'small', {}, String(r.annee ?? ''))),
        creer(doc, 'td', {}, preuvesLisibles(r.relecture?.preuves ?? r.preuves)),
        celluleVerdict(doc, r),
        creer(doc, 'td', {}, lienSource(doc, r.source, r.sourceNom ?? nomSource(r.source))),
      ),
    ),
  );
}

function decisionLisible(d) {
  return `n° ${d.numero}, ${quand(d.quand)} : ${d.libelle.toLowerCase()}. Motif : « ${d.motif} ». Retenu : ${d.retenu}.`;
}

const REPERES_BAS = ['#registre', '#sources']; // les parties placées sous les cas

// Le cas visé par l'adresse : « #cas-chute-2020 », lien direct comme lien du tableau.
const casVise = (doc) => /^#cas-([\w-]+)$/.exec(doc.defaultView?.location.hash ?? '')?.[1] ?? null;

export function monterLabo(doc, { fetchImpl = globalThis.fetch?.bind(globalThis), ouvrir = new URLSearchParams(doc.defaultView?.location.search ?? '').get('cas') } = {}) {
  const place = (nom) => doc.querySelector(`[data-labo="${nom}"]`);
  const dernieres = new Map();
  const bascules = new Map();

  // Les cartes arrivent après la page : le navigateur ne peut pas s'y rendre seul.
  function viser(id) {
    const basculer = bascules.get(id);
    if (!basculer) return;
    basculer(true);
    doc.getElementById(`cas-${id}`).scrollIntoView?.();
  }

  async function lire(url, options) {
    const r = await fetchImpl(url, options);
    const corps = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(corps.erreur ?? 'Le labo ne répond pas.');
    return corps;
  }

  function montrerRegistre(decisions) {
    const registre = place('registre');
    registre.replaceChildren(
      ...(decisions.length
        ? decisions.map((d) => creer(doc, 'li', {}, creer(doc, 'strong', {}, d.titre), ` ${decisionLisible(d)}`))
        : [creer(doc, 'li', { class: 'etat-vide' }, 'Aucune décision pour le moment. La première ligne est pour toi.')]),
    );
    dernieres.clear();
    for (const d of decisions) if (!dernieres.has(d.cas)) dernieres.set(d.cas, d);
    for (const e of doc.querySelectorAll('[data-decision-de]')) {
      const d = dernieres.get(e.getAttribute('data-decision-de'));
      e.textContent = d ? `Dernière décision, ${decisionLisible(d)}` : 'Aucune décision sur ce cas.';
    }
  }

  function formulaire(c) {
    const retour = creer(doc, 'p', { id: `retour-${c.id}`, class: 'etat', role: 'status', hidden: true });
    const radio = (valeur, texte) => creer(doc, 'label', { class: 'labo-choix' }, creer(doc, 'input', { type: 'radio', name: `choix-${c.id}`, value: valeur, required: true }), ` ${texte}`);
    const motif = creer(doc, 'textarea', { id: `motif-${c.id}`, rows: '3', minlength: '3', maxlength: '280', required: true });
    const bouton = creer(doc, 'button', { type: 'submit', class: 'bouton' }, 'Enregistrer ma décision');
    const f = creer(
      doc,
      'form',
      { class: 'labo-decision' },
      creer(doc, 'fieldset', {}, creer(doc, 'legend', {}, 'Ta décision'), radio('accepter', 'Accepter la correction'), radio('verifier', 'Laisser l’anomalie à vérifier')),
      creer(doc, 'label', { for: `motif-${c.id}` }, 'Ton motif (il sera public : ni nom, ni adresse)'),
      motif,
      bouton,
      retour,
    );
    const dire = (texte, classe) => {
      retour.className = `etat ${classe}`;
      retour.textContent = texte;
      retour.hidden = false;
    };
    const apaiser = () => {
      motif.removeAttribute('aria-invalid');
      motif.removeAttribute('aria-describedby');
    };
    // Une saisie incomplète : le champ à remplir reçoit la main, le motif porte l'erreur.
    const reclamer = (champ) => {
      dire('Choisis une réponse et écris ton motif.', 'etat-erreur');
      if (champ === motif) {
        motif.setAttribute('aria-invalid', 'true');
        motif.setAttribute('aria-describedby', retour.id);
      }
      champ.focus();
    };
    motif.addEventListener('input', apaiser);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const choix = f.querySelector('input:checked')?.value;
      if (!choix) return reclamer(f.querySelector('input[type="radio"]'));
      if (motif.value.trim().length < 3) return reclamer(motif);
      apaiser();
      bouton.disabled = true;
      try {
        const { decision } = await lire('/api/labo/decisions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cas: c.id, choix, motif: motif.value }) });
        dire(`Décision n° ${decision.numero} enregistrée. Résultat retenu : ${decision.retenu}. `, 'etat-succes');
        retour.append(creer(doc, 'a', { href: '#registre' }, 'Voir dans le registre'));
        motif.value = '';
        montrerRegistre((await lire('/api/labo/decisions')).decisions);
      } catch (erreur) {
        dire(erreur.message, 'etat-erreur');
      } finally {
        bouton.disabled = false;
      }
      return undefined;
    });
    return f;
  }

  function carte(c) {
    const rejeu = creer(
      doc,
      'div',
      { id: `rejeu-${c.id}`, class: 'labo-rejeu', hidden: true },
      comparaison(doc, c),
      creer(doc, 'p', {}, creer(doc, 'strong', {}, 'Correction proposée : '), c.correction),
      creer(doc, 'p', { class: 'labo-avis' }, `Avis du gardien : ${c.conseil.choix === 'accepter' ? 'accepter' : 'laisser à vérifier'}. ${c.conseil.raison}`),
      formulaire(c),
    );
    // Les quatre boutons disent la même chose : le titre du cas les distingue à l'écoute.
    const bouton = creer(doc, 'button', { type: 'button', class: 'bouton-second', 'aria-expanded': 'false', 'aria-controls': rejeu.id, 'aria-describedby': `titre-${c.id}` }, 'Rejouer le cas');
    const basculer = (ouvert) => {
      rejeu.hidden = !ouvert;
      bouton.setAttribute('aria-expanded', String(ouvert));
      bouton.textContent = ouvert ? 'Refermer le cas' : 'Rejouer le cas';
    };
    bouton.addEventListener('click', () => basculer(rejeu.hidden));
    bascules.set(c.id, basculer);
    return creer(
      doc,
      'article',
      { class: 'labo-cas', id: `cas-${c.id}`, 'aria-labelledby': `titre-${c.id}` },
      creer(doc, 'h3', { id: `titre-${c.id}` }, c.titre),
      creer(doc, 'p', { class: 'labo-nature' }, c.nature),
      creer(doc, 'p', {}, c.constat),
      creer(doc, 'ul', { class: 'inline' }, ...[...new Set(c.sources)].map((url) => creer(doc, 'li', {}, lienSource(doc, url, `Source : ${nomSource(url)}`)))),
      creer(doc, 'p', { class: 'labo-derniere', 'data-decision-de': c.id }),
      bouton,
      rejeu,
    );
  }

  async function charger() {
    try {
      const bilan = await lire('/api/labo');
      const r = bilan.resultat;
      if (!r) throw new Error('Les registres des éditions sont vides pour le moment.');
      place('facteur').textContent = r.multiplication.texte;
      place('phrase').textContent = r.phrase;
      place('regle').textContent = r.regle;
      place('calcul').textContent = `${r.multiplication.calcul} = ${r.multiplication.texte}`;
      place('sources').replaceChildren(...r.sources.map((s) => creer(doc, 'li', {}, lienSource(doc, s.url, `Archive ${s.annee}`))));
      barres(doc, place('barres'), bilan.editions, r);
      lignes(doc, place('lignes'), bilan.editions);
      place('cas').replaceChildren(...bilan.cas.map(carte));
      montrerRegistre(bilan.decisions);
      const vise = casVise(doc) ?? ouvrir;
      if (vise) viser(vise);
    } catch (erreur) {
      place('phrase').textContent = erreur.message;
      place('facteur').textContent = '—';
    }
  }

  // Le relevé des sources se charge à part : son échec ne gêne pas le contrôle du chiffre.
  async function chargerSources() {
    const resume = place('sources-resume');
    if (!resume) return;
    try {
      const b = await lire('/api/labo/sources');
      const jour = b.releveLe ? ` Relevé du ${quand(b.releveLe)}.` : '';
      resume.textContent = `${b.phrase}${jour}`;
      racines(doc, place('racines'), b.racines);
    } catch {
      resume.textContent = 'Le relevé des sources ne répond pas pour le moment.';
    }
  }

  doc.defaultView?.addEventListener('hashchange', () => viser(casVise(doc)));
  // Le registre et le relevé sont sous des contenus venus du serveur : on y retourne une fois la page complète.
  function rejoindreRepere() {
    const repere = doc.defaultView?.location.hash;
    if (!REPERES_BAS.includes(repere)) return;
    const partie = doc.querySelector(repere);
    if (repere === '#sources') partie.querySelector('details')?.setAttribute('open', ''); // le lien direct montre la preuve
    partie.scrollIntoView?.();
  }
  return { pret: Promise.all([charger(), chargerSources()]).then(rejoindreRepere) };
}

if (globalThis.document?.body?.classList.contains('page-labo')) monterLabo(globalThis.document);
