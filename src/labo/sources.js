// Le labo relit les sources des racines : pour chaque réussite réelle citée par le musée, on ouvre
// la page citée et on y cherche les noms, lieux ou dates que le cartel avance. Le relevé est daté,
// gardé dans releve-sources.json (commande : node src/labo/relever.js) et montré tel quel.

// Ce que la page citée doit porter, source par source. Les pages sont souvent en anglais.
export const PREUVES = {
  'https://www.nobelprize.org/prizes/chemistry/2020/press-release/': ['Charpentier', 'Doudna', 'genetic scissors'],
  'https://en.wikipedia.org/wiki/RVSV-ZEBOV_vaccine': ['National Microbiology Laboratory', 'Guinea', '2019'],
  'https://www.nobelprize.org/prizes/medicine/2023/press-release/': ['Karikó', 'Weissman', 'mRNA'],
  'https://www.nobelprize.org/prizes/chemistry/2024/press-release/': ['Hassabis', 'Jumper', 'AlphaFold2'],
  'https://www.who.int/news/item/06-10-2021-who-recommends-groundbreaking-malaria-vaccine-for-children-at-risk': ['Ghana', 'Kenya', 'Malawi'],
  'https://unfccc.int/process-and-meetings/the-paris-agreement': ['Paris Agreement', '196', '2015'],
  'https://www.nobelprize.org/prizes/chemistry/2019/press-release/': ['Goodenough', 'Whittingham', 'Yoshino'],
  'https://www.iea.org/reports/world-energy-outlook-2020': ['solar', 'electricity', '2020'],
  'https://www.energy.gov/articles/doe-national-laboratory-makes-history-achieving-fusion-ignition': ['National Ignition Facility', 'Lawrence Livermore', 'ignition'],
  'https://wmo.int/news/media-centre/ozone-layer-recovery-track-helping-avoid-global-warming-05degc': ['ozone', 'Montreal Protocol', 'recovery'],
  'https://www.ligo.caltech.edu/news/ligo20160211': ['gravitational waves', 'LIGO', 'Virgo'],
  'https://www.eso.org/public/news/eso1907/': ['Event Horizon Telescope', 'black hole', '2019'],
  'https://science.nasa.gov/mission/mars-2020-perseverance/ingenuity-mars-helicopter/': ['Ingenuity', 'Mars', '2021'],
  'https://science.nasa.gov/mission/webb/': ['James Webb', 'NASA/ESA/CSA', '2021'],
  'https://www.nasa.gov/news-release/nasa-confirms-dart-mission-impact-changed-asteroids-motion-in-space/': ['DART', 'asteroid', 'Johns Hopkins'],
  'https://www.w3.org/TR/WCAG20/': ['Web Content Accessibility Guidelines', 'W3C', '2008'],
  'https://en.wikipedia.org/wiki/Wikidata': ['Wikidata', 'Wikimedia Deutschland', '2012'],
  'https://en.wikipedia.org/wiki/Raspberry_Pi': ['Raspberry Pi Foundation', 'Eben Upton', '2012'],
  'https://letsencrypt.org/2015/12/03/entering-public-beta.html': ['public beta', 'Internet Security Research Group', '2015'],
  'https://www.softwareheritage.org/faq/': ['Software Heritage', 'Inria', 'Unesco'],
  'https://en.wikipedia.org/wiki/2010_Copiap%C3%B3_mining_accident': ['33', 'San José', 'NASA'],
  'https://aroundtheworld.solarimpulse.com/adventure': ['Piccard', 'Borschberg', 'Solar Impulse'],
  'https://en.wikipedia.org/wiki/Tham_Luang_cave_rescue': ['Chiang Rai', 'divers', '2018'],
  'https://fr.wikipedia.org/wiki/R%C3%A9ouverture_de_Notre-Dame_de_Paris': ['Notre-Dame', 'réouverture', '2024'],
};

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ocirc: 'ô', icirc: 'î' };
const decoder = (t) =>
  t.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (tout, nom) => {
    if (nom[0] !== '#') return ENTITES[nom.toLowerCase()] ?? tout;
    const code = nom[1].toLowerCase() === 'x' ? Number.parseInt(nom.slice(2), 16) : Number.parseInt(nom.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : tout;
  });

// Comparaison sans casse ni accents, espaces réduits.
const aplatir = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ');

// Ce qui s'écrit entre ces balises n'est pas du texte de la page.
const MUETTES = new Set(['script', 'style', 'noscript']);

// La page est lue morceau par morceau, une balise à la fois : le temps reste proportionnel à sa taille.
export function texteDePage(html) {
  const [debut, ...morceaux] = String(html ?? '').split('<');
  const textes = [debut];
  let muette = null;
  for (const morceau of morceaux) {
    const nom = /^\/?[a-z0-9]+/i.exec(morceau)?.[0].toLowerCase() ?? '';
    if (muette && nom !== `/${muette}`) continue;
    muette = MUETTES.has(nom) ? nom : null;
    const fin = morceau.indexOf('>');
    if (!muette && fin >= 0) textes.push(morceau.slice(fin + 1));
  }
  return decoder(textes.join(' ')).replace(/\s+/g, ' ').trim();
}

export function titreDePage(html) {
  const page = String(html ?? '');
  const bas = page.toLowerCase();
  const ouvre = bas.indexOf('<title');
  const debut = ouvre < 0 ? -1 : bas.indexOf('>', ouvre) + 1;
  const fin = debut > 0 ? bas.indexOf('</title', debut) : -1;
  return fin < 0 ? '' : decoder(page.slice(debut, fin)).replace(/\s+/g, ' ').trim().slice(0, 160);
}

// La preuve doit être un mot entier : « 33 » ne se trouve pas dans « 1933 ».
function motEntier(texte, preuve) {
  const mot = aplatir(preuve).replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  return new RegExp(String.raw`(?<![\p{L}\p{N}])${mot}(?![\p{L}\p{N}])`, 'u').test(texte);
}

// Un pare-feu qui barre la route aux robots répond parfois « 200 » : ce n'est pas la page citée.
const MUR = /incapsula incident|access denied|just a moment|enable javascript and cookies|request unsuccessful/i;

// Verdict d'une page lue : toutes les preuves, une partie, aucune, ou page non lue.
export function juger({ statut, html, preuves = [] }) {
  const brut = statut >= 200 && statut < 300 ? texteDePage(html) : '';
  const lue = brut !== '' && !(brut.length < 2000 && MUR.test(brut));
  const texte = lue ? aplatir(brut) : '';
  const trouvees = preuves.map((p) => ({ texte: p, trouvee: lue && motEntier(texte, p) }));
  const n = trouvees.filter((p) => p.trouvee).length;
  let verdict = 'a-revoir';
  if (!lue) verdict = 'non-lue';
  else if (preuves.length && n === preuves.length) verdict = 'confirmee';
  else if (n) verdict = 'partielle';
  return { statut: statut ?? 0, titrePage: lue ? titreDePage(html) : '', preuves: trouvees, verdict };
}

export const racinesDe = (oeuvres) => oeuvres.filter((o) => o.racine?.source);

const TAILLE_MAX = 3_000_000;

export async function lirePage(url, chercher = fetch, delai = 20_000) {
  try {
    const r = await chercher(url, { redirect: 'follow', headers: { 'User-Agent': 'verificateur-de-sources/1.0', Accept: 'text/html' }, signal: AbortSignal.timeout(delai) });
    const html = (await r.text()).slice(0, TAILLE_MAX);
    return { statut: r.status, html };
  } catch {
    return { statut: 0, html: '' };
  }
}

export const VERDICTS = { confirmee: 'confirmée', partielle: 'en partie retrouvée', 'non-lue': 'page refusée au robot, à lire à la main', 'a-revoir': 'à relire' };

// Le relevé confronté aux cartels d'aujourd'hui : une source changée depuis la lecture est à relire.
// Une page fermée au robot garde, à part, la trace de sa relecture au navigateur.
export function bilanSources(oeuvres, releve, relectures = []) {
  const lus = new Map((releve?.resultats ?? []).map((r) => [r.id, r]));
  const relues = new Map((Array.isArray(relectures) ? relectures : []).map((r) => [r.id, r]));
  const racines = racinesDe(oeuvres).map((o) => {
    const r = lus.get(o.id);
    const lu = r?.source === o.racine.source ? r : { verdict: 'a-revoir', statut: 0, preuves: [] };
    const vue = relues.get(o.id);
    const relecture = lu.verdict === 'non-lue' && vue?.source === o.racine.source ? { le: vue.le, verdict: vue.verdict, preuves: vue.preuves ?? [], note: vue.note ?? '' } : undefined;
    return { id: o.id, oeuvre: o.titre, racine: o.racine.titre, annee: o.racine.annee, source: o.racine.source, sourceNom: o.racine.sourceNom, verdict: lu.verdict, statut: lu.statut, preuves: lu.preuves, ...(relecture ? { relecture } : {}) };
  });
  const compte = (v) => racines.filter((r) => r.verdict === v).length;
  const bilan = { releveLe: releve?.releveLe ?? null, total: racines.length, confirmees: compte('confirmee'), partielles: compte('partielle'), nonLues: compte('non-lue'), aRevoir: compte('a-revoir') };
  const vues = racines.filter((r) => r.relecture);
  const n = vues.filter((r) => r.relecture.verdict === 'confirmee').length;
  const suite = vues.length ? ` Pages fermées au robot et relues au navigateur : ${vues.length}, dont ${n} confirmée${n > 1 ? 's' : ''}.` : '';
  return { ...bilan, relues: vues.length, phrase: `${bilan.confirmees} racines sur ${bilan.total} confirmées par la page citée.${suite}`, racines };
}

export async function relever({ oeuvres, chercher = fetch, maintenant = Date.now, preuves = PREUVES } = {}) {
  const resultats = [];
  for (const o of racinesDe(oeuvres)) {
    const source = o.racine.source;
    resultats.push({ id: o.id, source, ...juger({ ...(await lirePage(source, chercher)), preuves: preuves[source] }) });
  }
  return { releveLe: new Date(maintenant()).toISOString(), resultats };
}
