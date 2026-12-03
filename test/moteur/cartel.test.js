// @vitest-environment happy-dom
// Tests de www/musee/moteur/cartel.js : le cartel HTML qui se réveille avec une œuvre puis se rendort,
// et le compteur de souvenirs réveillés dont le nombre s'allume quand il monte.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { monterCartel, monterCompteur, texteAnnee } from '../../www/musee/moteur/cartel.js';

const MINITEL = { id: 'minitel', titre: 'Le Minitel', annee: 1982, type: 'passe', resume: 'Un terminal dans chaque foyer.' };
const FUTUR = { id: 'ville', titre: 'La ville sobre', annee: 2042, type: 'futur', resume: 'Des serveurs qui chauffent les immeubles.' };

function creerCartel() {
  document.body.innerHTML = `
    <aside id="cartel" class="cartel">
      <h2 data-cartel="titre"></h2>
      <p data-cartel="annee"></p>
      <p data-cartel="resume"></p>
    </aside>`;
  const element = document.querySelector('#cartel');
  const champ = (nom) => element.querySelector(`[data-cartel="${nom}"]`).textContent;
  return { element, champ };
}

function creerCompteur() {
  document.body.innerHTML = '<p><strong id="nombre"></strong> <span id="libelle"></span></p>';
  return { nombre: document.querySelector('#nombre'), libelle: document.querySelector('#libelle') };
}

// une minuterie qui note ce qu'on lui demande, sans attendre
function fausseMinuterie() {
  let suivant = 1;
  return {
    setTimeout: vi.fn(() => suivant++),
    clearTimeout: vi.fn(),
  };
}

const reveil = (detail) => new CustomEvent('souvenir-reveille', { detail });
const eveille = (element) => element.dataset.etat === 'reveille';

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('année du cartel', () => {
  it('écrit l’année seule pour un souvenir du passé ou du présent', () => {
    expect(texteAnnee(MINITEL)).toBe('1982');
    expect(texteAnnee({ type: 'present', annee: 2026 })).toBe('2026');
  });

  it('annonce un souvenir du futur', () => {
    expect(texteAnnee(FUTUR)).toBe('Souvenir du futur, vers 2042');
  });
});

describe('cartel', () => {
  it('remplit et réveille le cartel, puis programme son sommeil', () => {
    const { element, champ } = creerCartel();
    const minuterie = fausseMinuterie();
    const cartel = monterCartel(element, { cible: new EventTarget(), minuterie });
    cartel.montrer(FUTUR);
    expect(champ('titre')).toBe('La ville sobre');
    expect(champ('annee')).toBe('Souvenir du futur, vers 2042');
    expect(champ('resume')).toBe('Des serveurs qui chauffent les immeubles.');
    expect(element.classList.contains('cartel-futur')).toBe(true);
    expect(eveille(element)).toBe(true);
    expect(minuterie.setTimeout).toHaveBeenCalledWith(cartel.cacher, 8000);
    expect(minuterie.clearTimeout).not.toHaveBeenCalled();
  });

  it('retire la marque du futur pour une œuvre du passé', () => {
    const { element } = creerCartel();
    const cartel = monterCartel(element, { cible: new EventTarget(), minuterie: fausseMinuterie() });
    cartel.montrer(FUTUR);
    cartel.montrer(MINITEL);
    expect(element.classList.contains('cartel-futur')).toBe(false);
    expect(element.classList.contains('cartel')).toBe(true);
  });

  it('relance le délai quand une autre œuvre se réveille avant le sommeil', () => {
    const { element, champ } = creerCartel();
    const minuterie = fausseMinuterie();
    const cartel = monterCartel(element, { cible: new EventTarget(), minuterie, duree: 3000 });
    cartel.montrer(MINITEL);
    cartel.montrer(FUTUR);
    expect(minuterie.clearTimeout).toHaveBeenCalledWith(1);
    expect(minuterie.setTimeout).toHaveBeenLastCalledWith(cartel.cacher, 3000);
    expect(champ('titre')).toBe('La ville sobre');
  });

  it('ne nettoie aucun délai après s’être rendormi', () => {
    const { element } = creerCartel();
    const minuterie = fausseMinuterie();
    const cartel = monterCartel(element, { cible: new EventTarget(), minuterie });
    cartel.montrer(MINITEL);
    cartel.cacher();
    expect(element.dataset.etat).toBeUndefined();
    cartel.montrer(MINITEL);
    expect(minuterie.clearTimeout).not.toHaveBeenCalled();
    expect(eveille(element)).toBe(true);
  });

  it('écoute « souvenir-reveille » et cesse d’écouter une fois détaché', () => {
    const { element, champ } = creerCartel();
    const cible = new EventTarget();
    const cartel = monterCartel(element, { cible, minuterie: fausseMinuterie() });
    cible.dispatchEvent(reveil(MINITEL));
    expect(champ('titre')).toBe('Le Minitel');
    expect(champ('annee')).toBe('1982');
    cartel.detacher();
    cible.dispatchEvent(reveil(FUTUR));
    expect(champ('titre')).toBe('Le Minitel');
  });

  it('se rendort tout seul après 8 s, sur la fenêtre et les minuteries par défaut', () => {
    vi.useFakeTimers();
    const { element } = creerCartel();
    const cartel = monterCartel(element);
    window.dispatchEvent(reveil(MINITEL));
    expect(eveille(element)).toBe(true);
    vi.advanceTimersByTime(7999);
    expect(eveille(element)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(element.dataset.etat).toBeUndefined();
    cartel.detacher();
  });

  it('reste éveillé 8 s après le dernier réveil', () => {
    vi.useFakeTimers();
    const { element } = creerCartel();
    const cartel = monterCartel(element);
    cartel.montrer(MINITEL);
    vi.advanceTimersByTime(6000);
    cartel.montrer(FUTUR);
    vi.advanceTimersByTime(6000);
    expect(eveille(element)).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(eveille(element)).toBe(false);
    cartel.detacher();
  });
});

describe('compteur de souvenirs', () => {
  it('part de zéro sur le total', () => {
    const { nombre, libelle } = creerCompteur();
    monterCompteur(nombre, libelle, 12, { cible: new EventTarget(), minuterie: fausseMinuterie() });
    expect(nombre.textContent).toBe('0');
    expect(libelle.textContent).toBe('/ 12 souvenirs réveillés');
    expect(nombre.dataset.monte).toBeUndefined();
  });

  it('suit le nombre porté par l’événement et l’allume le temps de l’animation', () => {
    const { nombre, libelle } = creerCompteur();
    const cible = new EventTarget();
    const minuterie = fausseMinuterie();
    monterCompteur(nombre, libelle, 12, { cible, minuterie, duree: 500 });
    cible.dispatchEvent(reveil({ ...MINITEL, trouvees: 3 }));
    expect(nombre.textContent).toBe('3');
    expect(libelle.textContent).toBe('/ 12 souvenirs réveillés');
    expect(nombre.dataset.monte).toBe('');
    expect(minuterie.setTimeout).toHaveBeenCalledWith(expect.any(Function), 500);
    // la minuterie éteint le nombre
    minuterie.setTimeout.mock.calls[0][0]();
    expect(nombre.dataset.monte).toBeUndefined();
  });

  it('se détache', () => {
    const { nombre, libelle } = creerCompteur();
    const cible = new EventTarget();
    const detacher = monterCompteur(nombre, libelle, 12, { cible, minuterie: fausseMinuterie() });
    cible.dispatchEvent(reveil({ ...MINITEL, trouvees: 3 }));
    detacher();
    cible.dispatchEvent(reveil({ ...FUTUR, trouvees: 4 }));
    expect(nombre.textContent).toBe('3');
  });

  it('écoute la fenêtre et s’éteint après 0,9 s par défaut', () => {
    vi.useFakeTimers();
    const { nombre, libelle } = creerCompteur();
    const detacher = monterCompteur(nombre, libelle, 5);
    window.dispatchEvent(reveil({ ...MINITEL, trouvees: 5 }));
    expect(nombre.textContent).toBe('5');
    expect(nombre.dataset.monte).toBe('');
    vi.advanceTimersByTime(899);
    expect(nombre.dataset.monte).toBe('');
    vi.advanceTimersByTime(1);
    expect(nombre.dataset.monte).toBeUndefined();
    detacher();
  });
});
