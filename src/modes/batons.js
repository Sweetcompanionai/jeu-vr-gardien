// Mode Bâtons : une barre en arc au-dessus de la tête, 10 bâtons suspendus
// (5 bleus à gauche, 5 rouges à droite). Un bâton se décroche et tombe : on
// l'attrape en serrant la gâchette, la main autour du bâton (passer la main
// dessus ne suffit pas). Maquette : docs/demarrage/maquette-mode-batons.png
//
// Choix d'Eric (27 déc. 2026) : le bas des bâtons plus haut que la tête ;
// gâchette obligatoire ; deux exercices (une couleur par main, couleur de la
// barre), 10 vitesses de chute, déblocage à 80 %.
//
// Même interface que serre.js, plus :
//   saisie          on attrape à la gâchette (pas de contact simple)
//   autourDuJoueur  le décor est centré sur la tête du joueur
//   couleurs        couleurs possibles du cadre (bleu, rouge)
//   couleurDeZone   la couleur de chaque bâton est fixe
// et le décor fournit animer(t, cible, niveau) et saisit(point, zone).

import { THREE, TEINTES, CADRE_NEUTRE, SOMBRE, FORMES, FORME_DE, plat } from '../commun/outils3d.js?v=2d84844';
import { NB_VITESSES } from '../commun/niveaux.js?v=2d84844';

const NB = 10;
// Eric (27 déc. 2026) : bâtons deux fois plus courts, plus minces, plus espacés.
// Eric : le rack était trop courbé (bâtons des bouts difficiles à voir).
// L'arc a maintenant un grand rayon, centré derrière le joueur : le bâton du
// milieu reste à 60 cm devant lui, les bouts sont moins sur les côtés.
// Même longueur d'arc qu'avant : ~16 cm entre deux bâtons.
const DEVANT = 0.6; // tête → bâtons du milieu
const RAYON = 1.2; // rayon de l'arc
const CENTRE_Z = RAYON - DEVANT; // centre de l'arc, derrière la tête
const ARC = (0.6 * (150 * Math.PI)) / 180 / RAYON; // ≈ 75°
const LONG = 0.225;
const RAYON_BATON = 0.009;
const BAS_BATONS = 0.17; // bas des bâtons, au-dessus des yeux
const HAUT_BARRE = BAS_BATONS + LONG + 0.02;
const CHUTE_NOMINALE = 1.8; // m, du rack au sol pour un adulte

// Gravité de la vitesse 1 à la vitesse 10 (vraie chute). Eric (28 déc.
// 2026) : la vitesse 1 est l'ancienne vitesse 4 (le départ était trop lent) ;
// la vitesse 10 n'a pas changé.
const G_LENT = 1.32;
const G_REEL = 9.81;
const gravite = (v) => G_LENT * (G_REEL / G_LENT) ** ((v - 1) / (NB_VITESSES - 1));

const EXERCICES = [
  {
    id: 'mains',
    nom: 'Une couleur par main',
    consigne: 'Main gauche pour les bleus, main droite pour les rouges.',
    type: 'mains',
  },
  {
    id: 'barre',
    nom: 'Couleur de la barre',
    consigne: 'Attrape seulement la couleur de la barre. Elle change sans prévenir.',
    type: 'cadre',
    changement: [8, 18],
    probaCible: 0.5,
    sonChangement: true,
  },
];

const NIVEAUX = EXERCICES.flatMap((ex) =>
  Array.from({ length: NB_VITESSES }, (_, i) => {
    const v = i + 1;
    const g = gravite(v);
    const vie = Math.sqrt((2 * CHUTE_NOMINALE) / g); // jusqu'au sol
    return {
      ...ex,
      id: `${ex.id}-${v}`,
      exercice: ex.id,
      nomExercice: ex.nom,
      vitesse: v,
      nom: `${ex.nom} · vitesse ${v}`,
      duree: 60,
      gravite: g,
      vie: () => vie,
      // Eric : seule la vitesse de chute change ; le départ, lui, reste
      // imprévisible, de 1 à 3 s après le bâton précédent, à toutes les vitesses.
      pause: [1, 3],
    };
  }),
);

const angleDe = (i) => -ARC / 2 + ((i + 0.5) * ARC) / NB;
const couleurDeZone = (z) => (z < NB / 2 ? 'bleu' : 'rouge');

function construire() {
  const groupe = new THREE.Group();

  // Barre en arc (le cadre de couleur), coupée en deux : gauche / droite.
  const matG = plat(CADRE_NEUTRE);
  const matD = plat(CADRE_NEUTRE);
  for (const [mat, debut] of [[matG, -Math.PI / 2 - ARC / 2], [matD, -Math.PI / 2]]) {
    const demi = new THREE.Mesh(new THREE.TorusGeometry(RAYON, 0.014, 12, 48, ARC / 2), mat);
    demi.rotation.x = Math.PI / 2;
    demi.rotation.z = debut;
    demi.position.set(0, HAUT_BARRE, CENTRE_Z);
    groupe.add(demi);
  }
  // Pastille de forme au milieu de la barre (option daltonisme).
  const pastilles = [0, 1].map(() => {
    const g = new THREE.Group();
    const disque = new THREE.Mesh(new THREE.CircleGeometry(0.04, 32), plat(0xffffff));
    const forme = new THREE.Mesh(FORMES.cercle, plat(SOMBRE));
    forme.scale.setScalar(0.7);
    forme.position.z = 0.001;
    g.add(disque, forme);
    g.userData = { disque, forme };
    g.visible = false;
    groupe.add(g);
    return g;
  });
  function poserPastille(p, angle) {
    p.position.set(Math.sin(angle) * (RAYON - 0.01), HAUT_BARRE + 0.06, CENTRE_Z - Math.cos(angle) * (RAYON - 0.01));
    p.lookAt(0, p.position.y, 0);
  }

  const batons = [];
  for (let i = 0; i < NB; i++) {
    const a = angleDe(i);
    const couleur = couleurDeZone(i);
    const mat = new THREE.MeshLambertMaterial({ color: TEINTES[couleur] });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(RAYON_BATON, RAYON_BATON, LONG, 16), mat);
    const y0 = BAS_BATONS + LONG / 2;
    m.position.set(Math.sin(a) * RAYON, y0, CENTRE_Z - Math.cos(a) * RAYON);
    m.userData = { zone: i, y0, couleur, mat };
    groupe.add(m);
    batons.push(m);
  }
  const remettre = (b) => {
    b.position.copy(b.userData.rack);
    b.visible = true;
    b.userData.retour = 0;
  };
  batons.forEach((b) => (b.userData.rack = b.position.clone()));

  let tombe = null; // zone du bâton qui tombe
  // Bâtons attrapés : ils restent dans la main tant que la gâchette est
  // serrée, puis disparaissent quand on lâche (Eric, 27 déc. 2026).
  let tenus = {}; // { gauche: zone, droite: zone }
  function lacher(main) {
    const z = tenus[main];
    if (z === undefined) return;
    delete tenus[main];
    const b = batons[z];
    b.visible = false;
    b.userData.retour = performance.now() + 1000; // revient au rack 1 s plus tard
  }

  return {
    groupe,
    centreZone: (z, v) => batons[z].getWorldPosition(v),
    // Un bâton se décroche.
    allumer(z) {
      for (const main of Object.keys(tenus)) if (tenus[main] === z) delete tenus[main];
      remettre(batons[z]);
      tombe = z;
    },
    eteindre(z, e) {
      if (tombe === z) tombe = null;
      if (e?.main) {
        lacher(e.main); // un autre bâton déjà dans cette main disparaît
        tenus[e.main] = z; // attrapé (bien ou mal) : il suit la main
      } else remettre(batons[z]);
    },
    lacher,
    toutEteindre() {
      tombe = null;
      tenus = {};
      batons.forEach(remettre);
    },
    // Chaque image : le bâton tombe, les bâtons tenus suivent la main,
    // les bâtons lâchés reviennent au rack. pointMain(main) : position de la
    // main (monde), ou null (aperçu sur ordinateur : on lâche tout de suite).
    animer(t, cible, niveau, pointMain = () => null) {
      const maintenant = performance.now();
      for (const b of batons) if (b.userData.retour && maintenant > b.userData.retour) remettre(b);
      for (const [main, z] of Object.entries(tenus)) {
        const p = pointMain(main);
        if (!p) lacher(main);
        else batons[z].position.copy(groupe.worldToLocal(p));
      }
      if (!cible || tombe !== cible.zone) return;
      const dt = Math.max(0, t - cible.debut);
      const b = batons[cible.zone];
      b.position.y = b.userData.y0 - 0.5 * niveau.gravite * dt * dt;
      // Sous le plancher : on le cache (le groupe est à la hauteur des yeux).
      const basMonde = groupe.position.y + b.position.y - LONG / 2;
      b.visible = basMonde > 0;
    },
    // La main (point en coordonnées monde) est-elle autour du bâton z ?
    saisit(point, z) {
      const b = batons[z];
      const p = groupe.worldToLocal(point.clone());
      const dx = p.x - b.position.x;
      const dz = p.z - b.position.z;
      return Math.hypot(dx, dz) < 0.08 && Math.abs(p.y - b.position.y) < LONG / 2 + 0.05;
    },
    afficherConsigne(consigne, formes) {
      if (!consigne) {
        matG.color.setHex(CADRE_NEUTRE);
        matD.color.setHex(CADRE_NEUTRE);
        pastilles.forEach((p) => (p.visible = false));
        return;
      }
      const g = consigne.cadre ?? consigne.gauche;
      const d = consigne.cadre ?? consigne.droite;
      matG.color.setHex(TEINTES[g]);
      matD.color.setHex(TEINTES[d]);
      const montrer = (p, couleur, angle) => {
        p.visible = formes;
        p.userData.disque.material.color.setHex(TEINTES[couleur]);
        p.userData.forme.geometry = FORMES[FORME_DE[couleur]];
        poserPastille(p, angle);
      };
      if (consigne.cadre) {
        montrer(pastilles[0], consigne.cadre, 0);
        pastilles[1].visible = false;
      } else {
        montrer(pastilles[0], g, -ARC / 4);
        montrer(pastilles[1], d, ARC / 4);
      }
    },
    cliquables: batons,
    hautDuDecor: HAUT_BARRE,
    // Le groupe est centré sur la tête : chrono et compte devant, pas au centre.
    posChrono: [0, HAUT_BARRE + 0.08, -DEVANT],
    posCompte: [0, -0.05, -0.45],
  };
}

export const batons = {
  id: 'batons',
  nom: 'Mode Bâtons',
  niveaux: NIVEAUX,
  nbZones: NB,
  nomsZones: Array.from({ length: NB }, (_, i) =>
    i < 5 ? `bâton bleu ${i + 1}` : `bâton rouge ${i - 4}`,
  ),
  colonnesZones: NB,
  coteCarte: 0.042,
  couleurs: ['bleu', 'rouge'],
  couleurDeZone,
  saisie: true,
  autourDuJoueur: true,
  distance: 0,
  sousLesYeux: 0,
  rayonTouche: 0.08, // (le Bâtons se joue à la gâchette, voir saisit)
  legendeVitesses: ['lent', 'vraie chute'],
  apercu: { position: [0, 1.5, 1.2], cible: [0, 1.62, -0.5], champ: 60 },
  construire,
};
