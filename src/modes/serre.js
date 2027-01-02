// Mode Serré : 9 lumières en grille serrée (20 cm entre deux lumières), à
// hauteur de poitrine. Eric l'a trouvée trop grosse à 1 pi (27 déc. 2026).
// Le cadre de couleur est le contour du panneau.
//
// Un mode fournit au moteur (voir commun/moteur.js) :
//   id, nom, niveaux, nomsZones, nbZones, distance, sousLesYeux, rayonTouche,
//   construire() → décor : {
//     groupe            THREE.Group placé devant le joueur
//     centreZone(z, v)  met dans v la position (monde) de la zone z
//     allumer(z, couleur, formes), eteindre(z), toutEteindre()
//     afficherConsigne(consigne | null, formes)   null = cadre neutre
//     cliquables        objets à viser à la souris (userData.zone)
//     hautDuDecor       hauteur locale où poser le chrono
//   }

import {
  THREE, TEINTES, ETEINTE, CADRE_NEUTRE, SOMBRE, FORMES, FORME_DE, plat, rectArrondi,
} from '../commun/outils3d.js?v=2d84844';
import { NIVEAUX } from '../commun/niveaux.js?v=2d84844';

const PAS = 0.2; // 20 cm entre deux lumières
const RAYON_LUMIERE = 0.045; // lumière de 9 cm
const ECHELLE = RAYON_LUMIERE / 0.105; // pour l'anneau, le cœur et la forme
const COTE_PANNEAU = PAS * 3.2;
const COTE_CADRE = PAS * 3.6;
const EPAISSEUR_CADRE = 0.04;

function construire() {
  const groupe = new THREE.Group();

  groupe.add(new THREE.Mesh(rectArrondi(COTE_PANNEAU, COTE_PANNEAU, 0.04), plat(0x2f3570)));

  // Cadre : six morceaux, pour pouvoir le couper en deux (gauche / droite).
  const matG = plat(CADRE_NEUTRE);
  const matD = plat(CADRE_NEUTRE);
  {
    const L = COTE_CADRE;
    const e = EPAISSEUR_CADRE;
    const demi = L / 2 - e;
    const morceaux = [
      [matG, e, L, -(L - e) / 2, 0],
      [matD, e, L, (L - e) / 2, 0],
      [matG, demi, e, -demi / 2, (L - e) / 2],
      [matD, demi, e, demi / 2, (L - e) / 2],
      [matG, demi, e, -demi / 2, -(L - e) / 2],
      [matD, demi, e, demi / 2, -(L - e) / 2],
    ];
    for (const [mat, w, h, x, y] of morceaux) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), mat);
      m.position.set(x, y, 0.01);
      groupe.add(m);
    }
  }

  // Pastilles de forme sur le cadre (option daltonisme).
  function creerPastille() {
    const g = new THREE.Group();
    const disque = new THREE.Mesh(new THREE.CircleGeometry(0.045, 32), plat(0xffffff));
    const forme = new THREE.Mesh(FORMES.cercle, plat(SOMBRE));
    forme.scale.setScalar(0.8);
    forme.position.z = 0.001;
    g.add(disque, forme);
    g.userData = { disque, forme };
    g.position.set(0, COTE_CADRE / 2 + 0.03, 0.03);
    g.visible = false;
    groupe.add(g);
    return g;
  }
  const pastilleG = creerPastille();
  const pastilleD = creerPastille();

  // Zone z : rangée Math.floor(z / 3) (0 = haut), colonne z % 3 (0 = gauche du joueur).
  const lumieres = [];
  for (let z = 0; z < 9; z++) {
    const g = new THREE.Group();
    g.position.set(((z % 3) - 1) * PAS, (1 - Math.floor(z / 3)) * PAS, 0.01);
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
    lumieres.push(g);
  }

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
      majPastille(pastilleG, g, -COTE_CADRE / 4, formes);
      majPastille(pastilleD, d, COTE_CADRE / 4, formes);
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
    hautDuDecor: COTE_CADRE / 2,
  };
}

export const serre = {
  id: 'serre',
  nom: 'Mode Serré',
  niveaux: NIVEAUX,
  nbZones: 9,
  nomsZones: [
    'haut gauche', 'haut centre', 'haut droite',
    'milieu gauche', 'centre', 'milieu droite',
    'bas gauche', 'bas centre', 'bas droite',
  ],
  // Carte des zones sur l'écran de résultats : 3 colonnes.
  colonnesZones: 3,
  distance: 0.5, // panneau à 50 cm devant les yeux
  // Centre du panneau 11 cm sous les yeux. Eric l'a fait monter deux fois
  // (27 déc. 2026) : de 35 cm à 19 cm, puis à 11 cm.
  sousLesYeux: 0.11,
  rayonTouche: 0.06, // distance main–centre de la lumière pour compter un contact
  construire,
};
