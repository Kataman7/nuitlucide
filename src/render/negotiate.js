// Reconnaît un client terminal (curl, wget, HTTPie, PowerShell…).
// Un navigateur annonce toujours text/html dans Accept ; curl envoie */*.
const TERMINAL_UA = /\b(curl|wget|httpie|xh|libcurl|powershell|lynx|w3m|links)\b/i;

export function isTerminalClient(req) {
  const fmt = req.query?.format;
  if (fmt === 'text') return true;
  if (fmt === 'html') return false;
  const accept = String(req.headers.accept ?? '');
  if (accept.includes('text/html')) return false;
  const ua = String(req.headers['user-agent'] ?? '');
  return TERMINAL_UA.test(ua) || accept === '' || accept === '*/*' || accept.includes('text/plain');
}

/** Envoie du texte (terminal) ou laisse passer (navigateur). */
export function sendText(res, text) {
  res.set('Vary', 'Accept, User-Agent');
  res.type('text/plain; charset=utf-8').send(text);
}
