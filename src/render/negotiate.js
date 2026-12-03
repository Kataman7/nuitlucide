// Reconnaît un client terminal (curl, wget, HTTPie, PowerShell…).
// Un navigateur annonce toujours text/html dans Accept ; curl envoie */*.
const TERMINAL_UA = /\b(curl|wget|httpie|xh|libcurl|powershell|lynx|w3m|links)\b/i;
// Les robots qui fabriquent l'aperçu d'un lien partagé envoient aussi */*, mais il leur faut la
// page : c'est dans son en-tête qu'ils lisent le titre et l'image.
const APERCU_UA = /facebookexternalhit|facebot|twitterbot|linkedinbot|discordbot|slackbot|telegrambot|whatsapp|skypeuripreview|mastodon|redditbot|pinterest|embedly/i;

export function isTerminalClient(req) {
  const fmt = req.query?.format;
  if (fmt === 'text') return true;
  if (fmt === 'html') return false;
  const accept = String(req.headers.accept ?? '');
  const ua = String(req.headers['user-agent'] ?? '');
  if (accept.includes('text/html') || APERCU_UA.test(ua)) return false;
  return TERMINAL_UA.test(ua) || accept === '' || accept === '*/*' || accept.includes('text/plain');
}

/** Envoie du texte (terminal) ou laisse passer (navigateur). */
export function sendText(res, text) {
  res.set('Vary', 'Accept, User-Agent');
  res.type('text/plain; charset=utf-8').send(text);
}
