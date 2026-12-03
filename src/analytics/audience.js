// Mesure d'audience SANS traceur (défi « Conforme by design »).
// Compté côté serveur, agrégé par jour et par page : aucun cookie, aucun
// stockage sur le terminal, pas d'IP ni d'user-agent conservés, aucun
// croisement. Rien n'est lu ni écrit sur l'appareil de l'utilisateur, donc
// l'article 82 de la loi Informatique et Libertés ne s'applique pas :
// pas de bandeau de consentement nécessaire. Les compteurs sont purgés après
// `retentionDays` jours (à documenter dans la politique de confidentialité).
const BOT = /bot|crawl|spider|slurp|preview|monitor|uptime/i;

export function createAudience({ retentionDays = 395, now = () => new Date() } = {}) {
  const days = new Map(); // 'AAAA-MM-JJ' -> Map(path -> count)

  const dayKey = (d) => d.toISOString().slice(0, 10);

  function purge() {
    const limit = new Date(now().getTime() - retentionDays * 86400000);
    for (const k of days.keys()) if (k < dayKey(limit)) days.delete(k);
  }

  function hit(path) {
    const k = dayKey(now());
    const m = days.get(k) ?? new Map();
    m.set(path, (m.get(path) ?? 0) + 1);
    days.set(k, m);
  }

  function report() {
    purge();
    const parJour = [...days.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([jour, m]) => ({ jour, vues: [...m.values()].reduce((a, b) => a + b, 0) }));
    const parPage = new Map();
    for (const m of days.values()) for (const [p, n] of m) parPage.set(p, (parPage.get(p) ?? 0) + n);
    return {
      total: parJour.reduce((a, d) => a + d.vues, 0),
      parJour,
      parPage: [...parPage.entries()].map(([page, vues]) => ({ page, vues })).sort((a, b) => b.vues - a.vues),
    };
  }

  /** Middleware : compte les pages HTML vues par des humains. */
  function middleware() {
    return (req, res, next) => {
      const html = req.method === 'GET' && String(req.headers.accept ?? '').includes('text/html');
      if (html && !BOT.test(String(req.headers['user-agent'] ?? '')) && req.headers.dnt !== '1') hit(req.path);
      next();
    };
  }

  return { hit, report, middleware };
}

/** Liens de partage simples : aucun script tiers chargé, donc aucun traceur. */
export function shareLinks(url, text = '') {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return [
    { reseau: 'LinkedIn', url: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { reseau: 'Bluesky', url: `https://bsky.app/intent/compose?text=${t}%20${u}` },
    { reseau: 'Mastodon', url: `https://mastodonshare.com/?text=${t}&url=${u}` },
    { reseau: 'X', url: `https://twitter.com/intent/tweet?text=${t}&url=${u}` },
    { reseau: 'E-mail', url: `mailto:?subject=${t}&body=${u}` },
  ];
}
