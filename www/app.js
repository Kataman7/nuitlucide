// Front sans framework ni étape de build : léger en mémoire (défi Red Bull),
// lisible, et chaque brique se retire sans casser le reste.

// 1) Remontée des erreurs navigateur vers le journal admin.
const report = (payload) =>
  navigator.sendBeacon?.('/api/logs/client', new Blob([JSON.stringify(payload)], { type: 'application/json' }));
window.addEventListener('error', (e) =>
  report({ message: e.message, source: e.filename, ligne: e.lineno, page: location.pathname, pile: e.error?.stack }));
window.addEventListener('unhandledrejection', (e) =>
  report({ message: String(e.reason?.message ?? e.reason), page: location.pathname, pile: e.reason?.stack }));

// 2) Langue FR/EN (défi Getlink : « contrôle britannique » = passage en anglais).
const DICT = {
  fr: { skip: 'Aller au contenu', offline: 'Connexion perdue : vous restez sur la version enregistrée.', theme: 'Mode sombre', title: 'Titre du sujet national', search: 'Rechercher', share: 'Partager', legal: 'Mentions légales', privacy: 'Confidentialité', stats: 'Audience (sans cookie)', switch: 'English' },
  en: { skip: 'Skip to content', offline: 'Connection lost: you are using the saved version.', theme: 'Dark mode', title: 'National topic title', search: 'Search', share: 'Share', legal: 'Legal notice', privacy: 'Privacy', stats: 'Audience (cookie-free)', switch: 'Français' },
};
export function setLang(lang) {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = DICT[lang][el.dataset.i18n] ?? el.textContent; });
  const b = document.getElementById('langue');
  b.textContent = DICT[lang].switch;
  b.lang = lang === 'fr' ? 'en' : 'fr';
  localStorage.setItem('lang', lang); // préférence technique : exemptée de consentement
}
document.getElementById('langue').addEventListener('click', () => setLang(document.documentElement.lang === 'fr' ? 'en' : 'fr'));

// 3) Thème sombre (défi Getlink : « passage dans le tunnel »).
export function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.getElementById('theme').setAttribute('aria-pressed', String(dark));
  localStorage.setItem('theme', dark ? 'dark' : 'light');
}
document.getElementById('theme').addEventListener('click', () => setTheme(document.documentElement.dataset.theme !== 'dark'));

// 4) Hors ligne : bannière + service worker (cache des pages et des données).
const banner = document.getElementById('hors-ligne');
const syncOnline = () => { banner.hidden = navigator.onLine; };
addEventListener('online', syncOnline);
addEventListener('offline', syncOnline);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// 5) Données : toujours depuis l'API (la même que curl et MCP).
const list = document.getElementById('elements');
async function load(q = '') {
  const res = await fetch(`/api/items?q=${encodeURIComponent(q)}`);
  const items = await res.json();
  list.replaceChildren(...items.map((it) => {
    const li = document.createElement('li');
    li.id = `element-${it.id}`;
    const h = document.createElement('h3');
    h.textContent = it.titre;
    const p = document.createElement('p');
    p.textContent = it.description ?? '';
    li.append(h, p);
    return li;
  }));
}
document.getElementById('recherche').addEventListener('input', (e) => load(e.target.value));

// 6) Partage sans script tiers.
fetch(`/api/partage?url=${encodeURIComponent(location.origin)}`).then((r) => r.json()).then((links) => {
  document.getElementById('partage').replaceChildren(...links.map((l) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = l.url;
    a.textContent = l.reseau;
    a.rel = 'noopener';
    a.target = '_blank';
    li.append(a);
    return li;
  }));
});

setLang(localStorage.getItem('lang') ?? 'fr');
setTheme((localStorage.getItem('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark');
syncOnline();
load();
