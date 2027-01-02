// Mode But : 9 lumières dans un cadre grandeur réelle (6 × 4 pi), posé au sol
// devant le gardien. Le vrai but (poteaux rouges, filet) est derrière lui,
// comme dans un match. Le cadre de couleur, ce sont les poteaux et la barre du
// cadre devant lui. Maquette validée par Eric : docs/demarrage/maquette-mode-but.png
//
// Même interface que serre.js (voir son en-tête), plus :
//   auSol         le décor est posé au sol (hauteurs réelles), pas sous les yeux
//   carteZones    position de chaque zone sur la carte des résultats (0 à 1)
//   apercu        caméra de l'aperçu sur ordinateur

import {
  THREE, TEINTES, ETEINTE, CADRE_NEUTRE, SOMBRE, FORMES, FORME_DE, plat,
} from '../commun/outils3d.js?v=2d84844';
import { NIVEAUX } from '../commun/niveaux.js?v=2d84844';

const LARGEUR = 1.83; // 6 pi
const HAUTEUR = 1.22; // 4 pi
const EPAISSEUR = 0.035;
const RAYON_LUMIERE = 0.045; // comme le Serré (taille validée par Eric)
const ECHELLE = RAYON_LUMIERE / 0.105;
const RECUL_BUT = 1.2; // ligne du vrai but, derrière le plan des lumières

// x : vers la droite du joueur ; y : hauteur au-dessus du sol (m).
const ZONES = [
  [-0.72, 1.05], // coin haut gauche
  [0.72, 1.05], // coin haut droit
  [-0.8, 0.72], // côté gauche
  [0.8, 0.72], // côté droit
  [-0.32, 0.9], // sous le bras gauche
  [0.32, 0.9], // sous le bras droit
  [0, 0.68], // centre
  [-0.62, 0.42], // bas gauche, hauteur de genoux
  [0.62, 0.42], // bas droit
];

function construire() {
  const groupe = new THREE.Group();

  // Cadre de couleur : poteau et demi-barre de chaque côté (gauche / droite).
  const matG = plat(CADRE_NEUTRE);
  const matD = plat(CADRE_NEUTRE);
  for (const [mat, cote] of [[matG, -1], [matD, 1]]) {
    const poteau = new THREE.Mesh(new THREE.BoxGeometry(EPAISSEUR, HAUTEUR, EPAISSEUR), mat);
    poteau.position.set((cote * LARGEUR) / 2, HAUTEUR / 2, 0);
    const barre = new THREE.Mesh(new THREE.BoxGeometry(LARGEUR / 2 + EPAISSEUR / 2, EPAISSEUR, EPAISSEUR), mat);
    barre.position.set((cote * LARGEUR) / 4 + (cote * EPAISSEUR) / 4, HAUTEUR, 0);
    groupe.add(poteau, barre);
  }

  // Le vrai but, derrière le joueur : poteaux rouges, barre, filet.
  {
    const but = new THREE.Group();
    const rouge = new THREE.MeshLambertMaterial({ color: 0xd8342c });
    for (const x of [-LARGEUR / 2, LARGEUR / 2]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, HAUTEUR, 16), rouge);
      p.position.set(x, HAUTEUR / 2, 0);
      but.add(p);
    }
    const barre = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, LARGEUR, 16), rouge);
    barre.rotation.z = Math.PI / 2;
    barre.position.y = HAUTEUR;
    but.add(barre);
    const filet = new THREE.Mesh(
      new THREE.BoxGeometry(LARGEUR, HAUTEUR, 0.9),
      new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }),
    );
    filet.position.set(0, HAUTEUR / 2, 0.45);
    but.add(filet);
    const ligne = new THREE.Mesh(new THREE.PlaneGeometry(LARGEUR + 1.5, 0.05), plat(0xd33a3a));
    ligne.rotation.x = -Math.PI / 2;
    ligne.position.y = 0.003;
    but.add(ligne);
    but.position.z = RECUL_BUT;
    groupe.add(but);
  }

  // Pastilles de forme sur la barre (option daltonisme).
  function creerPastille() {
    const g = new THREE.Group();
    const disque = new THREE.Mesh(new THREE.CircleGeometry(0.045, 32), plat(0xffffff));
    const forme = new THREE.Mesh(FORMES.cercle, plat(SOMBRE));
    forme.scale.setScalar(0.8);
    forme.position.z = 0.001;
    g.add(disque, forme);
    g.userData = { disque, forme };
    g.position.set(0, HAUTEUR + 0.07, 0.02);
    g.visible = false;
    groupe.add(g);
    return g;
  }
  const pastilleG = creerPastille();
  const pastilleD = creerPastille();

  const lumieres = ZONES.map(([x, y], z) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    const anneau = new THREE.Mesh(new THREE.CircleGeometry(0.125 * ECHELLE, 48), plat(SOMBRE));
    const disque = new THREE.Mesh(
      new THREE.CylinderGeometry(RAYON_LUMIERE, RAYON_LUMIERE, 0.02, 48),
      plat(ETEINTE),
    );
    disque.rotation.x = Math.PI / 2;
    disque.position.z = 0.011;
    disque.userData.zone = z;
    const coeur = new THREE.Mesh(new THREE.CircleGeometry(0.045 * ECHELLE, 32), plat(0xffffff));
    coeur.position.z = 0.0215;
    coeur.visible = false;
    const forme = new THREE.Mesh(FORMES.cercle, plat(SOMBRE));
    forme.scale.setScalar(ECHELLE);
    forme.position.z = 0.023;
    forme.visible = false;
    g.add(anneau, disque, coeur, forme);
    g.userData = { disque, coeur, forme };
    groupe.add(g);
    return g;
  });

  const blanc = new THREE.Color(0xffffff);
  function allumer(z, couleur, formes) {
    const { disque, coeur, forme } = lumieres[z].userData;
    disque.material.color.setHex(TEINTES[couleur]);
    coeur.material.color.setHex(TEINTES[couleur]).lerp(blanc, 0.6);
    coeur.visible = !formes;
    forme.geometry = FORMES[FORME_DE[couleur]];
    forme.visible = formes;
  }
  function eteindre(z) {
    const { disque, coeur, forme } = lumieres[z].userData;
    disque.material.color.setHex(ETEINTE);
    coeur.visible = false;
    forme.visible = false;
  }

  function majPastille(p, couleur, x, formes) {
    p.visible = formes && !!couleur;
    if (!couleur) return;
    p.position.x = x;
    p.userData.disque.material.color.setHex(TEINTES[couleur]);
    p.userData.forme.geometry = FORMES[FORME_DE[couleur]];
  }

  function afficherConsigne(consigne, formes) {
    if (!consigne) {
      matG.color.setHex(CADRE_NEUTRE);
      matD.color.setHex(CADRE_NEUTRE);
      pastilleG.visible = pastilleD.visible = false;
      return;
    }
    const g = consigne.cadre ?? consigne.gauche;
    const d = consigne.cadre ?? consigne.droite;
    matG.color.setHex(TEINTES[g]);
    matD.color.setHex(TEINTES[d]);
    if (consigne.cadre) {
      majPastille(pastilleG, consigne.cadre, 0, formes);
      pastilleD.visible = false;
    } else {
      majPastille(pastilleG, g, -LARGEUR / 4, formes);
      majPastille(pastilleD, d, LARGEUR / 4, formes);
    }
  }

  return {
    groupe,
    centreZone: (z, v) => lumieres[z].getWorldPosition(v),
    allumer,
    eteindre,
    toutEteindre: () => lumieres.forEach((_, z) => eteindre(z)),
    afficherConsigne,
    cliquables: lumieres.map((l) => l.userData.disque),
    hautDuDecor: HAUTEUR,
    centreY: 0.75, // où montrer le compte à rebours
  };
}

export const but = {
  id: 'but',
  nom: 'Mode But',
  niveaux: NIVEAUX,
  nbZones: ZONES.length,
  nomsZones: [
    'coin haut gauche', 'coin haut droit',
    'côté gauche', 'côté droit',
    'sous le bras gauche', 'sous le bras droit',
    'centre',
    'bas gauche', 'bas droit',
  ],
  carteZones: ZONES.map(([x, y]) => [(x + LARGEUR / 2) / LARGEUR, 1 - y / HAUTEUR]),
  distance: 0.55, // plan des lumières à 55 cm devant le gardien
  auSol: true,
  rayonTouche: 0.06, // comme le Serré
  apercu: { position: [0, 1.3, 0.6], cible: [0, 1.15, -0.5], champ: 72 }, // devant le vrai but
  construire,
};
