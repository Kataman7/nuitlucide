// Rendu « terminal » : du texte mis en page sur 80 colonnes, sans HTML.
// Sert le défi « curl-moi ça » (Othila) et toute vue texte (logs admin…).
export const WIDTH = 80;

const WIDE = /\p{Extended_Pictographic}|[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u;

/** Largeur affichée d'une chaîne (emoji et CJK = 2 colonnes). */
export function displayWidth(str) {
  let w = 0;
  for (const ch of String(str)) {
    if (/\p{Mn}|️|‍/u.test(ch)) continue;
    w += WIDE.test(ch) ? 2 : 1;
  }
  return w;
}

export function padEnd(str, width) {
  const s = String(str);
  return s + ' '.repeat(Math.max(0, width - displayWidth(s)));
}

// En français, « : ; ! ? » restent avec le mot qui précède, et les guillemets avec leur contenu.
const LIEN = /\s(?=[:;!?»](?:\s|$))|(?<=«)\s/g; // une seule espace, sans retour arrière
const COLLE = '\u0001';

/** Coupe un texte en lignes de `width` colonnes maximum, sans couper les mots. */
export function wrap(text, width = WIDTH) {
  const out = [];
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (const word of para.replace(LIEN, COLLE).split(/\s+/).filter(Boolean)) {
      let w = word.replaceAll(COLLE, ' ');
      while (displayWidth(w) > width) {
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, width));
        w = w.slice(width);
      }
      if (!line) line = w;
      else if (displayWidth(line) + 1 + displayWidth(w) <= width) line += ' ' + w;
      else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}

export function rule(char = '─', width = WIDTH) {
  return char.repeat(width);
}

/** Cadre avec titre : ┌─ Titre ─┐ … └──┘ (largeur totale = width). */
export function box(title, lines, width = WIDTH) {
  const inner = width - 4;
  const head = title ? `─ ${title} ` : '';
  const top = '┌' + head + '─'.repeat(Math.max(0, width - 2 - displayWidth(head))) + '┐';
  const body = lines.flatMap((l) => wrap(l, inner)).map((l) => '│ ' + padEnd(l, inner) + ' │');
  return [top, ...body, '└' + '─'.repeat(width - 2) + '┘'];
}

/** Tableau à colonnes ajustées pour tenir dans `width`. */
export function table(rows, columns, width = WIDTH) {
  const n = columns.length;
  const natural = columns.map((c) =>
    Math.max(displayWidth(c.label), ...rows.map((r) => displayWidth(r[c.key] ?? ''))),
  );
  const budget = width - (n - 1) * 3;
  const widths = [...natural];
  while (widths.reduce((a, b) => a + b, 0) > budget) {
    const i = widths.indexOf(Math.max(...widths));
    widths[i] -= 1;
  }
  const cell = (v, w) => {
    let s = String(v ?? '');
    while (displayWidth(s) > w) s = s.slice(0, -2) + '…';
    return padEnd(s, w);
  };
  const line = (vals) => vals.map((v, i) => cell(v, widths[i])).join(' │ ').trimEnd();
  return [
    line(columns.map((c) => c.label)),
    widths.map((w) => '─'.repeat(w)).join('─┼─'),
    ...rows.map((r) => line(columns.map((c) => r[c.key]))),
  ];
}

/**
 * Page complète. sections : [{ titre, texte? , liste?: string[], tableau?: {rows, columns} }]
 * liens : [{ label, url }] affichés en notes [1] [2]… en bas de page.
 */
export function renderPage({ titre, sousTitre = '', sections = [], liens = [] }, width = WIDTH) {
  const out = [rule('═', width)];
  out.push(...wrap(titre.toUpperCase(), width));
  if (sousTitre) out.push(...wrap(sousTitre, width));
  out.push(rule('═', width), '');
  for (const s of sections) {
    if (s.titre) out.push(`▌ ${s.titre}`, rule('─', width));
    if (s.texte) out.push(...wrap(s.texte, width));
    if (s.liste) for (const item of s.liste) out.push(...wrap(item, width - 4).map((l, i) => (i ? '    ' : '  • ') + l));
    if (s.tableau) out.push(...table(s.tableau.rows, s.tableau.columns, width));
    if (s.cadre) out.push(...box(s.cadre.titre, s.cadre.lignes, width));
    if (s.brut) out.push(...s.brut); // lignes déjà mises en forme (QR, dessin) : ni coupées ni recollées
    out.push('');
  }
  if (liens.length) {
    out.push(rule('─', width));
    liens.forEach((l, i) => out.push(...wrap(`[${i + 1}] ${l.label} : ${l.url}`, width)));
  }
  out.push(rule('═', width));
  return out.map((l) => l.trimEnd()).join('\n') + '\n';
}
