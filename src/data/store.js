// Couche données : la SEULE source de vérité. Navigateur, terminal (curl),
// IA (MCP) et contrôles qualité lisent tous ici. Ne jamais mettre de données
// en dur dans le HTML : c'est ce qui rend les défis « curl », « MCP » et
// « Data Detective » faisables en quelques heures.
import { readFileSync } from 'node:fs';

const normalize = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export function createStore(initial = []) {
  const items = initial.map((it) => ({ ...it }));
  let nextId = items.reduce((m, it) => Math.max(m, Number(it.id) || 0), 0) + 1;

  return {
    all() {
      return items.map((it) => ({ ...it }));
    },
    get(id) {
      const it = items.find((x) => String(x.id) === String(id));
      return it ? { ...it } : null;
    },
    search(query = '', { limit = 20 } = {}) {
      const q = normalize(query).trim();
      const hits = q
        ? items.filter((it) =>
            Object.values(it).some((v) => normalize(v).includes(q)),
          )
        : items;
      return hits.slice(0, limit).map((it) => ({ ...it }));
    },
    add(data) {
      if (!data || typeof data !== 'object') throw new TypeError('objet attendu');
      if (!data.titre) throw new TypeError('champ « titre » obligatoire');
      const it = { ...data, id: nextId++ };
      items.push(it);
      return { ...it };
    },
    count() {
      return items.length;
    },
  };
}

export function loadStore(file) {
  return createStore(JSON.parse(readFileSync(file, 'utf8')));
}
