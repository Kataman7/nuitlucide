import * as THREE from 'three';

// Un Veilleur comme l'atelier l'exporte : des nœuds nommés, chacun à son articulation, et deux matériaux.
export function veilleurFactice() {
  const teinte = new THREE.MeshStandardMaterial({ name: 'teinte' });
  const fixe = new THREE.MeshStandardMaterial({ name: 'fixe' });
  const flamme = new THREE.MeshStandardMaterial({ name: 'flamme', emissive: 0xffffff });
  const boite = () => new THREE.BoxGeometry(0.2, 0.6, 0.2).translate(0, -0.3, 0);
  const racine = new THREE.Group();
  const corps = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, 0.25), teinte);
  corps.name = 'corps';
  corps.position.set(0, 1.15, 0);
  const tete = new THREE.Group();
  tete.name = 'tete';
  tete.position.set(0, 1.5, 0);
  tete.add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), fixe));
  racine.add(corps, tete);
  for (const [nom, x, y] of [['bras-gauche', -0.25, 1.45], ['bras-droit', 0.25, 1.45], ['jambe-gauche', -0.1, 0.8], ['jambe-droite', 0.1, 0.8]]) {
    const membre = new THREE.Group();
    membre.name = nom;
    membre.position.set(x, y, 0);
    membre.add(new THREE.Mesh(boite(), nom.startsWith('bras') ? teinte : fixe));
    racine.add(membre);
  }
  // la lanterne, tenue par le bras droit : elle balance avec lui
  const lanterne = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.15, 0.1), fixe);
  lanterne.name = 'lanterne';
  lanterne.position.set(0, -0.6, -0.05);
  racine.getObjectByName('bras-droit').add(lanterne);
  // le verre émissif, et le foyer (nœud vide) au centre de la flamme
  const verre = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.06), flamme);
  verre.position.set(0, -0.05, 0);
  const foyer = new THREE.Object3D();
  foyer.name = 'foyer';
  foyer.position.set(0, -0.05, 0);
  lanterne.add(verre, foyer);
  return racine;
}

