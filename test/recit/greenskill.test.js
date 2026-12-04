import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  analyserHtml,
  analyserMedia,
  analyserTexte,
  contexteValide,
  detecter,
  enMarkdown,
  estMinifie,
  lireArguments,
  normaliser,
  parcourir,
  principal,
} from '../../greenskill/skills/greenskill-analyser/scripts/detecter.mjs';
import {
  analyserSource,
  appelsDans,
  extraireScripts,
  propagerRendu,
  blocsIndentation,
  contextes,
  langageDe,
  masquer,
  natureBloc,
  nomsRendu,
} from '../../greenskill/skills/greenskill-analyser/scripts/source.mjs';
import { TOUTES_LES_REGLES } from '../../greenskill/skills/greenskill-analyser/scripts/regles.mjs';

// Les exemples de code fautif restent des chaînes : aucun fichier source
// volontairement gourmand n'entre dans le dépôt.
const regles = (code, fichier = 'exemple.js') => analyserTexte(code, fichier).map((p) => p.regle);

describe('source : lecture du code', () => {
  it('reconnaît les langages par extension', () => {
    expect(langageDe('a/b.mjs')).toBe('js');
    expect(langageDe('A.CS')).toBe('cs');
    expect(langageDe('x.py')).toBe('py');
    expect(langageDe('index.html')).toBe('html');
    expect(langageDe('notes.md')).toBeNull();
  });

  it('masque chaînes, commentaires et expressions régulières sans décaler les lignes', () => {
    const code = "const a = 'for (x) {'; // fetch(\n/* while ( */ const r = /a{2}/g;\nconst t = `x${y}`;";
    const masque = masquer(code, 'js');
    expect(masque.split('\n')).toHaveLength(3);
    expect(masque).not.toContain('for');
    expect(masque).not.toContain('fetch');
    expect(masque).not.toContain('while');
    expect(masque).not.toContain('a{2}');
    expect(masque).toContain("const a = '");
    expect(masque.length).toBe(code.length);
  });

  it('distingue division et expression régulière', () => {
    expect(masquer('const x = a / b / c;', 'js')).toBe('const x = a / b / c;');
  });

  it('masque les commentaires et triples guillemets en Python', () => {
    const masque = masquer('x = 1 # for y in z:\ns = """\nfetch(\n"""', 'py');
    expect(masque).not.toContain('for');
    expect(masque).not.toContain('fetch');
    expect(masque.split('\n')).toHaveLength(4);
  });

  it('laisse le HTML intact et gère les fins de fichier inattendues', () => {
    expect(masquer('<p>a</p>', 'html')).toBe('<p>a</p>');
    expect(masquer('const s = "non fermé', 'js')).toHaveLength('const s = "non fermé'.length);
    expect(masquer('/* sans fin', 'cs')).toHaveLength(11);
    expect(masquer('a // fin', 'java')).toBe('a       ');
    expect(masquer("s = '''sans fin", 'py')).toHaveLength(15);
  });

  it('type les blocs selon leur en-tête', () => {
    expect([...natureBloc('for (const x of l) ').types]).toEqual(['boucle', 'boucle-sequentielle']);
    expect(natureBloc('l.map((x) => ').types.has('boucle')).toBe(true);
    expect(natureBloc("app.get('/x', (req, res) => ").types.has('route')).toBe(true);
    expect(natureBloc('requestAnimationFrame(() => ').types.has('rendu')).toBe(true);
    expect(natureBloc('setInterval(() => ').types.has('intervalle')).toBe(true);
    expect(natureBloc('function animer() ').nom).toBe('animer');
    expect(natureBloc('const boucle = () => ').nom).toBe('boucle');
    expect(natureBloc('  tick(delta) ').nom).toBe('tick');
  });

  it('trouve les fonctions appelées à chaque image', () => {
    const noms = nomsRendu('requestAnimationFrame(animer); renderer.setAnimationLoop(this.tick);');
    expect([...noms].sort()).toEqual(['animer', 'tick']);
  });

  it('découpe les blocs Python par indentation', () => {
    const blocs = blocsIndentation('def f(l):\n    for x in l:\n        y = x\n\n    return y\nz = 1');
    expect(blocs.map((b) => b.nom ?? [...b.types][0])).toEqual(['f', 'boucle']);
  });

  it('extrait les scripts intégrés d’une page HTML', () => {
    const html = '<p>for (;;) {}</p>\n<script>\nlet a = 1;\n</script>\n<script src="x.js">fetch()</script><script type="importmap">{}</script>\n<script>b()';
    const js = extraireScripts(html);
    expect(js.split('\n')).toHaveLength(html.split('\n').length);
    expect(js).toContain('let a = 1;');
    expect(js).toContain('b()');
    expect(js).not.toContain('for');
    expect(js).not.toContain('fetch');
    expect(extraireScripts('<script')).toBe('       ');
  });

  it('liste les appels d’un bloc sans les noms trop courants', () => {
    const code = 'function boucle() { ennemi.update(dt); liste.forEach(f); if (x) { tirer(); } }';
    const analyse = analyserSource(code, 'js');
    const bloc = analyse.blocs.find((b) => b.nom === 'boucle');
    expect([...appelsDans(analyse.masque, bloc)].sort()).toEqual(['tirer', 'update']);
  });

  it('propage le contexte « à chaque image » aux fonctions appelées, d’un fichier à l’autre', () => {
    const principal = analyserSource('function animer() {\n  requestAnimationFrame(animer);\n  monde.update();\n}', 'js');
    const monde = analyserSource('class Monde {\n  update() {\n    this.deplacer();\n  }\n  deplacer() {\n    x();\n  }\n  init() {\n    y();\n  }\n}', 'js');
    propagerRendu([principal, monde]);
    const rendus = monde.blocs.filter((b) => b.types.has('rendu')).map((b) => b.nom).sort();
    expect(rendus).toEqual(['deplacer', 'update']);
    expect(contextes(monde, monde.texte.indexOf('y()')).has('rendu')).toBe(false);
  });

  it('ne relie pas entre elles des pages HTML indépendantes', () => {
    const pageA = analyserSource('function animer() {\n  requestAnimationFrame(animer);\n  init();\n}', 'js');
    const pageB = analyserSource('function init() {\n  x();\n}', 'js');
    pageA.page = true;
    pageB.page = true;
    propagerRendu([pageA, pageB]);
    expect(pageB.blocs.some((b) => b.types.has('rendu'))).toBe(false);
  });

  it('donne le contexte d’une position', () => {
    const code = 'function animer() {\n  requestAnimationFrame(animer);\n  x();\n}\ny();';
    const analyse = analyserSource(code, 'js');
    expect(contextes(analyse, code.indexOf('x()')).has('rendu')).toBe(true);
    expect(contextes(analyse, code.indexOf('x()')).has('boucle')).toBe(true);
    expect(contextes(analyse, code.indexOf('y()')).size).toBe(0);
  });
});

describe('règles JavaScript et 3D', () => {
  const boucleRendu = (corps) => `function animer() {\n  requestAnimationFrame(animer);\n  ${corps}\n  renderer.render(scene, camera);\n}\nnew IntersectionObserver(() => {});`;

  it('repère les allocations et ressources GPU créées à chaque image', () => {
    expect(regles(boucleRendu('const v = new THREE.Vector3();'))).toContain('alloc-rendu');
    expect(regles(boucleRendu('const c = p.clone();'))).toContain('alloc-rendu');
    expect(regles(boucleRendu('const g = new THREE.BoxGeometry(1, 1, 1);'))).toContain('ressource-gpu-rendu');
    expect(regles('const v = new THREE.Vector3();')).toEqual([]);
  });

  it('repère setPixelRatio répété et la densité non plafonnée', () => {
    expect(regles(boucleRendu('renderer.setPixelRatio(2);'))).toContain('taille-rendu');
    expect(regles('renderer.setPixelRatio(window.devicePixelRatio);')).toEqual(['pixel-ratio-non-plafonne']);
    expect(regles('renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));')).toEqual([]);
  });

  it('repère relectures GPU, mise en page forcée et journaux à chaque image', () => {
    expect(regles(boucleRendu('gl.readPixels(0, 0, 1, 1, f, t, p);'))).toContain('relecture-gpu');
    expect(regles(boucleRendu('const h = el.offsetHeight;'))).toContain('mise-en-page-rendu');
    expect(regles(boucleRendu("console.log('image');"))).toContain('console-rendu');
  });

  it('repère une propriété CSS personnalisée réécrite à chaque image', () => {
    expect(regles(boucleRendu("main.style.setProperty('--lx', `${x}px`);"))).toContain('variable-css-animee');
    expect(regles(boucleRendu("el.style.setProperty('opacity', '1');"))).not.toContain('variable-css-animee');
    expect(regles("main.style.setProperty('--lx', '0px');")).toEqual([]);
  });

  it('repère la compilation des shaders interrogée à chaque image et laissée vérifiée', () => {
    expect(regles(boucleRendu('if (renderer.isReady(scene, camera)) pret();'))).toContain('etat-shader-rendu');
    expect(regles('const renderer = new THREE.WebGLRenderer();')).toEqual(['verification-shaders']);
    expect(regles('const r = new WebGLRenderer();\nr.debug.checkShaderErrors = false;')).toEqual([]);
  });

  it('repère une boucle de rendu inline passée à setAnimationLoop', () => {
    const code = 'renderer.setAnimationLoop(() => {\n  const q = new Quaternion();\n  renderer.render(s, c);\n});';
    expect(regles(code)).toEqual(expect.arrayContaining(['alloc-rendu', 'rendu-hors-ecran']));
  });

  it('ne signale pas une boucle de rendu qui se met en pause', () => {
    const code = "function animer() { requestAnimationFrame(animer); renderer.render(s, c); }\ndocument.addEventListener('visibilitychange', pause);";
    expect(regles(code)).not.toContain('rendu-hors-ecran');
  });

  it('repère les lumières dynamiques en trop', () => {
    const lumieres = Array.from({ length: 4 }, () => 'scene.add(new THREE.PointLight(0xffffff));').join('\n');
    expect(regles(lumieres)).toEqual(['lumieres-nombreuses']);
    expect(regles('for (const p of points) { scene.add(new PointLight()); }')).toContain('lumiere-boucle');
  });

  it('repère requêtes, attentes et accès disque dans les boucles et les routes', () => {
    const code = 'async function f(ids) {\n  for (const id of ids) {\n    const r = await fetch(id);\n    await db.findOne({ id });\n  }\n}';
    expect(regles(code)).toEqual(expect.arrayContaining(['requete-boucle', 'await-boucle', 'requete-base-boucle']));
    expect(regles("app.get('/x', (req, res) => {\n  res.send(readFileSync('a'));\n});")).toEqual(['fichier-synchrone']);
    expect(regles("const conf = readFileSync('a');")).toEqual([]);
  });

  it('ne compte pas une attente dans un map comme séquentielle', () => {
    expect(regles('ids.map(async (id) => { await fetch(id); });')).toEqual(['requete-boucle']);
  });

  it('repère concaténation, innerHTML, DOM, regex et écouteurs dans les boucles', () => {
    const code = "for (let i = 0; i < n; i++) {\n  html += '<li>';\n  liste.innerHTML += '<li>';\n  document.querySelector('#a');\n  const r = new RegExp(m);\n  b.addEventListener('click', f);\n  if (l.includes(x)) k++;\n  JSON.stringify(o);\n}";
    expect(regles(code).sort()).toEqual([
      'concat-boucle', 'dom-boucle', 'ecouteur-boucle', 'innerhtml-boucle', 'json-boucle', 'recherche-lineaire-boucle', 'regex-boucle',
    ]);
  });

  it('repère une page en no-cache qui ne peut pas répondre 304', () => {
    const worker = "return new Response(html, { headers: { 'Cache-Control': 'no-cache' } });";
    expect(regles(worker)).toEqual(['revalidation-sans-empreinte']);
    expect(regles("app.set('etag', false);\nres.set('Cache-Control', 'no-cache').send(page);")).toEqual(['revalidation-sans-empreinte']);
    // l'ETag est gardé, ou Express garde le sien : rien à signaler
    expect(regles("return new Response(html, { headers: { 'Cache-Control': 'no-cache', ETag: e } });")).toEqual([]);
    expect(regles("res.set('Cache-Control', 'no-cache').send(page);")).toEqual([]);
  });

  it('repère copie JSON, interrogation périodique et minuterie sans arrêt', () => {
    expect(regles('const b = JSON.parse(JSON.stringify(a));')).toContain('json-clone');
    const polling = "setInterval(() => {\n  fetch('/etat');\n}, 1000);";
    expect(regles(polling)).toEqual(expect.arrayContaining(['polling', 'minuterie-sans-arret']));
    expect(regles('const t = setInterval(f, 1000);\nclearInterval(t);')).toEqual([]);
  });

  it('repère une bibliothèque importée en entier', () => {
    expect(regles("import _ from 'lodash';")).toEqual(['import-complet']);
    expect(regles("import debounce from 'lodash-es/debounce';")).toEqual([]);
  });

  it('ignore le contenu des chaînes et les lignes marquées', () => {
    expect(regles('for (;;) { const s = "fetch(x)"; }')).toEqual([]);
    expect(regles('for (;;) {\n  // greenskill-ignore : un seul passage au démarrage\n  fetch(x);\n}')).toEqual([]);
    expect(regles('for (;;) { fetch(x); } // greenskill-ignore')).toEqual([]);
  });
});

describe('règles C#, Java et Python', () => {
  it('repère la concaténation en boucle au lieu d’un StringBuilder', () => {
    const cs = 'foreach (var l in lignes) {\n  texte += $"{l};";\n}';
    expect(regles(cs, 'Rapport.cs')).toEqual(['concat-boucle']);
    const java = 'for (String l : lignes) {\n  s += "x";\n}';
    expect(regles(java, 'Rapport.java')).toEqual(['concat-boucle']);
    expect(regles('var sb = new StringBuilder();\nforeach (var l in lignes) { sb.Append(l); }', 'Ok.cs')).toEqual([]);
  });

  it('repère client HTTP, regex et fichiers dans les boucles en C# et Java', () => {
    const cs = 'for (int i = 0; i < n; i++) {\n  var c = new HttpClient();\n  var r = new Regex(m);\n  File.ReadAllText(p);\n}\nif (l.Count() > 0) {}';
    expect(regles(cs, 'A.cs').sort()).toEqual(['fichier-boucle', 'httpclient-boucle', 'linq-count', 'regex-boucle']);
    expect(regles('while (ok) { Pattern p = Pattern.compile(x); }', 'B.java')).toEqual(['regex-boucle']);
  });

  it('repère les motifs gourmands en Python', () => {
    const py = 'for u in urls:\n    r = requests.get(u)\n    s += "x"\n    p = re.compile(m)\n    f = open(u)\nfor i, l in df.iterrows():\n    pass';
    expect(regles(py, 'script.py').sort()).toEqual(['concat-boucle', 'fichier-boucle', 'iterrows', 'regex-boucle', 'requete-boucle']);
    expect(regles('r = requests.get(u)', 'ok.py')).toEqual([]);
  });
});

describe('règles HTML et médias', () => {
  it('repère images, scripts, vidéos et ressources tierces coûteux', () => {
    const html = `<img src="a.png">
<img src="b.png" loading="lazy" width="10" height="10">
<script src="app.js"></script>
<script type="module" src="m.js"></script>
<script>inline()</script>
<video autoplay src="v.mp4"></video>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=X">`;
    const trouves = analyserHtml(html, 'index.html').map((p) => `${p.regle}:${p.ligne}`);
    expect(trouves.sort()).toEqual(['image-sans-dimensions:1', 'image-sans-lazy:1', 'ressource-tierce:7', 'script-bloquant:3', 'video-autoplay:6']);
    expect(regles('<img src="a.png">', 'page.htm')).toContain('image-sans-lazy');
  });

  it('analyse aussi le JavaScript écrit dans la page', () => {
    const html = '<canvas></canvas>\n<script type="module">\nfunction animer() {\n  requestAnimationFrame(animer);\n  const v = new Vector3();\n  renderer.render(s, c);\n}\n</script>';
    const trouves = analyserTexte(html, 'jeu.html').map((p) => `${p.regle}:${p.ligne}`);
    expect(trouves).toEqual(['alloc-rendu:5', 'rendu-hors-ecran:4']);
  });

  it('contrôle le poids des médias', () => {
    expect(analyserMedia('a.png', 100 * 1024)).toBeNull();
    expect(analyserMedia('notes.txt', 9e9)).toBeNull();
    const lourd = analyserMedia('photo.JPG', 900 * 1024);
    expect(lourd).toMatchObject({ regle: 'media-lourd', ligne: 0, octets: 900 * 1024 });
    expect(lourd.extrait).toBe('900 Ko (seuil 200 Ko)');
    expect(analyserMedia('anim.gif', 150 * 1024).regle).toBe('media-lourd');
  });

  it('ignore un fichier qui n’est ni code ni HTML', () => {
    expect(analyserTexte('fetch(x)', 'notes.md')).toEqual([]);
  });
});

describe('catalogue', () => {
  it('chaque règle a un identifiant unique, une ressource, une gravité et un correctif', () => {
    const ids = TOUTES_LES_REGLES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of TOUTES_LES_REGLES) {
      expect(r.titre.length).toBeGreaterThan(5);
      expect(['mémoire', 'CPU', 'GPU', 'réseau', 'E/S disque', 'E/S base']).toContain(r.ressource);
      expect(['haute', 'moyenne', 'basse']).toContain(r.gravite);
      expect(r.correctif.length).toBeGreaterThan(20);
    }
  });

  it('chaque règle est documentée dans regles.md', () => {
    const doc = readFileSync(new URL('../../greenskill/skills/greenskill-analyser/regles.md', import.meta.url), 'utf8');
    for (const r of TOUTES_LES_REGLES) expect(doc).toContain(`\`${r.id}\``);
  });

  it('valide les contextes attendus', () => {
    expect(contexteValide(null, new Set())).toBe(true);
    expect(contexteValide('route-ou-boucle', new Set(['route']))).toBe(true);
    expect(contexteValide('route-ou-boucle', new Set())).toBe(false);
    expect(contexteValide('rendu', new Set(['boucle']))).toBe(false);
  });
});

describe('parcours, rapport et ligne de commande', () => {
  let dossier;
  beforeAll(() => {
    dossier = mkdtempSync(path.join(tmpdir(), 'greenskill-'));
    mkdirSync(path.join(dossier, 'src'));
    mkdirSync(path.join(dossier, 'node_modules', 'lib'), { recursive: true });
    writeFileSync(path.join(dossier, 'src', 'page.js'), "for (const u of urls) {\n  fetch(u);\n  html += '|x|';\n}\n");
    writeFileSync(path.join(dossier, 'src', 'ok.js'), 'export const a = 1;\n');
    writeFileSync(path.join(dossier, 'src', 'lib.min.js'), `${'x'.repeat(3000)};`);
    writeFileSync(path.join(dossier, 'photo.png'), Buffer.alloc(300 * 1024));
    writeFileSync(path.join(dossier, 'node_modules', 'lib', 'index.js'), 'for (;;) { fetch(x); }\n');
    writeFileSync(path.join(dossier, 'LISEZMOI.md'), 'for (;;) { fetch(x); }\n');
  });
  afterAll(() => rmSync(dossier, { recursive: true, force: true }));

  it('parcourt les dossiers en ignorant les dépendances', () => {
    const fichiers = parcourir(dossier).map((f) => path.relative(dossier, f).split(path.sep).join('/'));
    expect(fichiers.sort()).toEqual(['LISEZMOI.md', 'photo.png', 'src/lib.min.js', 'src/ok.js', 'src/page.js']);
    expect(parcourir(path.join(dossier, 'src', 'ok.js'))).toHaveLength(1);
  });

  it('reconnaît un fichier minifié', () => {
    expect(estMinifie('x'.repeat(3000))).toBe(true);
    expect(estMinifie('const a = 1;\n'.repeat(400))).toBe(false);
  });

  it('produit un rapport trié et résumé', () => {
    const rapport = detecter([dossier], { base: dossier });
    expect(rapport.fichiersAnalyses).toBe(2);
    expect(rapport.problemes.map((p) => `${p.regle}@${p.fichier}`)).toEqual([
      'requete-boucle@src/page.js', 'media-lourd@photo.png', 'concat-boucle@src/page.js',
    ]);
    expect(rapport.parGravite).toEqual({ haute: 1, moyenne: 2 });
    expect(rapport.parRessource['réseau']).toBe(2);
    const graves = detecter([dossier], { base: dossier, minGravite: 'haute' });
    expect(graves.total).toBe(1);
  });

  it('écrit un rapport Markdown lisible', () => {
    const md = enMarkdown(detecter([dossier], { base: dossier }));
    expect(md).toContain('# Rapport GreenSkill');
    expect(md).toContain('## Gravité haute');
    expect(md).toContain('\\|x\\|');
    expect(md).toContain('## Correctifs types');
    expect(enMarkdown({ fichiersAnalyses: 0, total: 0, parGravite: {}, problemes: [] })).toContain('0 problème(s)');
  });

  it('garde le contexte de tout le dossier mais ne rapporte que la portion demandée', () => {
    mkdirSync(path.join(dossier, 'portee'));
    writeFileSync(path.join(dossier, 'portee', 'boucle.js'), 'function animer() {\n  requestAnimationFrame(animer);\n  monde.update();\n}\n');
    writeFileSync(path.join(dossier, 'portee', 'monde.js'), 'export const monde = {\n  update() {\n    const v = new Vector3();\n  },\n};\n');
    const seul = detecter([path.join(dossier, 'portee', 'monde.js')], { base: dossier });
    expect(seul.problemes.map((p) => p.regle)).not.toContain('alloc-rendu');
    const portee = detecter([dossier], { base: dossier, seulement: ['portee/monde.js'] });
    expect(portee.problemes.map((p) => `${p.regle}@${p.fichier}`)).toEqual(['alloc-rendu@portee/monde.js']);
    expect(detecter([dossier], { base: dossier, seulement: ['portee'] }).problemes.every((p) => p.fichier.startsWith('portee/'))).toBe(true);
    expect(normaliser('.\\src\\monde.js')).toBe('src/monde.js');
    expect(lireArguments(['.', '--seulement', './www/lampe.js']).seulement).toEqual(['www/lampe.js']);
  });

  it('lit les arguments et refuse une gravité inconnue', () => {
    expect(lireArguments([])).toMatchObject({ chemins: ['.'], minGravite: 'basse', strict: false });
    expect(lireArguments(['a', '--json', 'r.json', '--md', 'r.md', '--min-gravite', 'haute', '--strict'])).toEqual({
      chemins: ['a'], json: 'r.json', md: 'r.md', minGravite: 'haute', strict: true, seulement: [],
    });
    expect(() => lireArguments(['--min-gravite', 'extreme'])).toThrow(/Gravité inconnue/);
  });

  it('écrit les rapports et rend le code de sortie', () => {
    const json = path.join(dossier, 'r.json');
    const md = path.join(dossier, 'r.md');
    let sortie = '';
    const code = principal([path.join(dossier, 'src'), '--json', json, '--md', md, '--strict'], (t) => { sortie += t; });
    expect(code).toBe(1);
    expect(JSON.parse(readFileSync(json, 'utf8')).total).toBe(2);
    expect(readFileSync(md, 'utf8')).toContain('requete-boucle');
    expect(sortie).toMatch(/problème\(s\)/);
    let complet = '';
    expect(principal([path.join(dossier, 'src', 'ok.js')], (t) => { complet += t; })).toBe(0);
    expect(complet).toContain('# Rapport GreenSkill');
  });
});
