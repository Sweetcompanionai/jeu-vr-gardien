// Mode Objets : un tunnel à 4 m devant le gardien. Des balles de couleur en
// sortent, une à la fois (ou deux presque ensemble : exercice « Deux
// balles »), à des moments imprévisibles, et passent à portée de
// main autour du corps (des côtés de la tête jusqu'aux genoux), jamais droit
// au visage. Le cercle autour du tunnel donne la consigne : on touche la
// bonne, on laisse passer les autres. Maquette acceptée par Eric (28 déc.
// 2026) : docs/demarrage/maquette-mode-objets.png
//
// Même interface que serre.js, plus :
//   autourDuJoueur  le décor est centré sur la tête (passages adaptés à la taille)
//   carteZones      position de chaque zone sur la carte des résultats
// et le décor fournit :
//   allumer(z, couleur, formes, cible, niveau)  une balle sort du tunnel
//   centreA(t, v, id)  position (monde) de la balle id au temps t : le moteur
//                   teste le contact par rapport à la balle qui bouge
//   animer(t)       les balles avancent
//   mainEntiere     toute la main compte, pas seulement le centre de la paume

import { THREE, TEINTES, CADRE_NEUTRE, SOMBRE, FORMES, FORME_DE, plat } from '../commun/outils3d.js?v=2d84844';
import { EXERCICES, NB_VITESSES } from '../commun/niveaux.js?v=2d84844';

// Repère du décor : origine aux yeux du joueur, x à droite, y en haut, -z devant.
const DIST_TUNNEL = 4; // ouverture du tunnel, devant le joueur
const Y_TUNNEL = -0.4; // centre de l'ouverture, sous les yeux (hauteur de poitrine)
const R_TUNNEL = 0.75;
const PROF_TUNNEL = 3;
const DEPART_Z = -DIST_TUNNEL - 0.5; // la balle part un peu dans le tunnel
const PASSAGE_Z = -0.4; // plan où la balle passe à portée de main
const R_BALLE = 0.045; // comme les lumières du Serré
const ECHELLE = R_BALLE / 0.105; // pour la forme (option daltonisme)
const APRES = 0.08; // la balle continue 8 % de son trajet après le passage, puis disparaît

// Points de passage (x, y sous les yeux), dans le plan PASSAGE_Z.
// Rien devant le visage : les deux plus hauts sont à 40 cm sur le côté.
const ZONES = [
  [-0.4, -0.05], // côté de la tête, gauche
  [0.4, -0.05], // côté de la tête, droite
  [-0.55, -0.4], // côté gauche
  [0.55, -0.4], // côté droit
  [-0.3, -0.62], // sous le bras gauche
  [0.3, -0.62], // sous le bras droit
  [0, -0.5], // poitrine
  [-0.45, -1.0], // bas gauche, vers les genoux
  [0.45, -1.0], // bas droit
];

// Temps de trajet, du tunnel au passage : 1,65 s (vitesse 1) → 0,5 s (vitesse 10).
// Eric (28 déc. 2026) : la vitesse 1 est l'ancienne vitesse 4 (le départ à
// 3 s était trop lent) ; la vitesse 10 n'a pas changé.
const TRAJET_LENT = 1.65;
const TRAJET_RAPIDE = 0.5;
const trajetDeVitesse = (v) => TRAJET_LENT * (TRAJET_RAPIDE / TRAJET_LENT) ** ((v - 1) / (NB_VITESSES - 1));
// Libre : la bonne balle arrive lentement et attend au point de passage
// jusqu'au contact ; un piège passe son chemin.
const TRAJET_LIBRE = 2.5;

const LENT = [0.6, 2.0];
const RAPIDE = [0.3, 1.0];
const entre = (a, b, f) => a + (b - a) * f;

// Mêmes exercices que le Serré, avec les mots de ce mode.
const TEXTES = {
  jaune: { nom: 'Balles jaunes', consigne: 'Touche chaque balle qui sort du tunnel.' },
  cadre: { nom: 'Couleur du cercle', consigne: 'Touche seulement la couleur du cercle. Elle change sans prévenir.' },
};

// Eric (28 déc. 2026) : des balles de couleurs différentes partent presque
// en même temps ; le cercle donne la couleur de la bonne (une seule), les
// autres sont des pièges. 2 balles, puis 3 dès la vitesse 3, 4 dès la 6,
// 5 dès la 9.
const DEUX_BALLES = {
  id: 'deux',
  nom: 'Deux balles',
  consigne: 'Plusieurs balles presque ensemble : touche celle de la couleur du cercle.',
  type: 'cadre',
  changement: [8, 18],
  sonChangement: true,
  ecart: [0.1, 0.4], // les autres partent de 0,1 à 0,4 s après la première
};
export const nbBallesDeVitesse = (v) => (v >= 9 ? 5 : v >= 6 ? 4 : v >= 3 ? 3 : 2);
const MAX_BALLES = 5;

const NIVEAUX = [...EXERCICES, DEUX_BALLES].flatMap((ex) => {
  const base = { ...ex, ...TEXTES[ex.id], exercice: ex.id, duree: 60 };
  const nomEx = base.nom;
  base.nomExercice = nomEx;
  const libre = {
    ...base,
    id: `${ex.id}-libre`,
    vitesse: 0,
    libre: true,
    nom: `${nomEx} · libre`,
    trajet: TRAJET_LIBRE,
    vie: () => Infinity,
    viePiege: TRAJET_LIBRE * (1 + APRES),
    pause: [0.3, 0.8],
    ...(ex.id === 'deux' && { nbBalles: 2 }),
  };
  const vitesses = Array.from({ length: NB_VITESSES }, (_, i) => {
    const v = i + 1;
    const f = i / (NB_VITESSES - 1);
    const trajet = trajetDeVitesse(v);
    return {
      ...base,
      id: `${ex.id}-${v}`,
      vitesse: v,
      nom: `${nomEx} · vitesse ${v}`,
      trajet,
      vie: () => trajet * (1 + APRES),
      pause: [entre(LENT[0], RAPIDE[0], f), entre(LENT[1], RAPIDE[1], f)],
      ...(ex.id === 'deux' && { nbBalles: nbBallesDeVitesse(v) }),
    };
  });
  return [libre, ...vitesses];
});

const DEPART = new THREE.Vector3(0, Y_TUNNEL, DEPART_Z);
const PASSAGES = ZONES.map(([x, y]) => new THREE.Vector3(x, y, PASSAGE_Z));

function construire() {
  const groupe = new THREE.Group();

  // Tunnel : un tube qui s'enfonce derrière l'ouverture, avec des anneaux
  // lumineux pour la profondeur et un fond sombre.
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(R_TUNNEL, R_TUNNEL, PROF_TUNNEL, 48, 1, true),
    new THREE.MeshLambertMaterial({ color: 0x2c3366, side: THREE.DoubleSide }),
  );
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, Y_TUNNEL, -DIST_TUNNEL - PROF_TUNNEL / 2);
  groupe.add(tube);
  for (let k = 1; k <= 4; k++) {
    const a = new THREE.Mesh(
      new THREE.TorusGeometry(R_TUNNEL - 0.02, 0.01, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x6f78c8, transparent: true, opacity: 0.6 - k * 0.1 }),
    );
    a.position.set(0, Y_TUNNEL, -DIST_TUNNEL - k * 0.7);
    groupe.add(a);
  }
  const fond = new THREE.Mesh(new THREE.CircleGeometry(R_TUNNEL, 48), plat(0x0b0d20));
  fond.position.set(0, Y_TUNNEL, -DIST_TUNNEL - PROF_TUNNEL);
  groupe.add(fond);
  // Pied : il descend jusque sous le plancher, quelle que soit la taille du joueur.
  const pied = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3, 0.4), new THREE.MeshLambertMaterial({ color: 0x262c58 }));
  pied.position.set(0, Y_TUNNEL - R_TUNNEL - 1.5, -DIST_TUNNEL - 0.3);
  groupe.add(pied);

  // Cercle de consigne autour de l'ouverture, en deux moitiés (gauche / droite).
  const matG = plat(CADRE_NEUTRE);
  const matD = plat(CADRE_NEUTRE);
  for (const [mat, rot] of [[matG, Math.PI / 2], [matD, -Math.PI / 2]]) {
    const demi = new THREE.Mesh(new THREE.TorusGeometry(R_TUNNEL + 0.04, 0.05, 16, 48, Math.PI), mat);
    demi.rotation.z = rot;
    demi.position.set(0, Y_TUNNEL, -DIST_TUNNEL);
    groupe.add(demi);
  }

  // Pastilles de forme au-dessus du cercle (option daltonisme).
  function creerPastille() {
    const g = new THREE.Group();
    const disque = new THREE.Mesh(new THREE.CircleGeometry(0.1, 32), plat(0xffffff));
    const forme = new THREE.Mesh(FORMES.cercle, plat(SOMBRE));
    forme.scale.setScalar(0.9);
    forme.position.z = 0.002;
    g.add(disque, forme);
    g.userData = { disque, forme };
    g.position.set(0, Y_TUNNEL + R_TUNNEL + 0.25, -DIST_TUNNEL);
    g.visible = false;
    groupe.add(g);
    return g;
  }
  const pastilleG = creerPastille();
  const pastilleD = creerPastille();
  function majPastille(p, couleur, x, formes) {
    p.visible = formes && !!couleur;
    if (!couleur) return;
    p.position.x = x;
    p.userData.disque.material.color.setHex(TEINTES[couleur]);
    p.userData.forme.geometry = FORMES[FORME_DE[couleur]];
  }

  // Jusqu'à 5 balles à la fois (exercice « Deux balles »), avec leur forme
  // tournée vers le joueur (option daltonisme).
  const balles = Array.from({ length: MAX_BALLES }, () => {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(R_BALLE, 24, 16), mat);
    const forme = new THREE.Mesh(FORMES.cercle, plat(SOMBRE));
    forme.scale.setScalar(ECHELLE * 0.8);
    forme.position.z = R_BALLE + 0.001;
    b.add(forme);
    b.visible = false;
    b.userData = { zone: -1, mat, forme, vol: null }; // vol : { id, zone, debut, trajet, attend }
    groupe.add(b);
    return b;
  });
  const enVol = () => balles.filter((b) => b.userData.vol);
  const deCible = (id) => (id === undefined ? enVol()[0] : balles.find((b) => b.userData.vol?.id === id));

  // Position (repère du décor) d'une balle au temps t.
  function positionLocale(vol, t, v) {
    const u = Math.max(0, (t - vol.debut) / vol.trajet);
    const fin = vol.attend ? Math.min(u, 1) : Math.min(u, 1 + APRES);
    return v.copy(DEPART).lerp(PASSAGES[vol.zone], fin);
  }
  function ranger(b) {
    b.userData.vol = null;
    b.userData.zone = -1;
    b.visible = false;
  }

  return {
    groupe,
    centreZone(z, v) {
      const b = enVol().find((x) => x.userData.vol.zone === z);
      if (b) return b.getWorldPosition(v);
      return groupe.localToWorld(v.copy(PASSAGES[z]));
    },
    centreA(t, v, id) {
      const b = deCible(id);
      if (!b) return null;
      return groupe.localToWorld(positionLocale(b.userData.vol, t, v));
    },
    allumer(z, couleur, formes, cible, niveau) {
      const b = balles.find((x) => !x.userData.vol) ?? balles[0];
      const { mat, forme } = b.userData;
      b.userData.vol = {
        id: cible?.id,
        zone: z,
        debut: cible?.debut ?? 0,
        trajet: niveau?.trajet ?? TRAJET_LENT,
        attend: !!niveau?.libre && cible?.fin === Infinity, // libre : la bonne balle attend
      };
      mat.color.setHex(TEINTES[couleur]);
      mat.emissive.setHex(TEINTES[couleur]);
      forme.geometry = FORMES[FORME_DE[couleur]];
      forme.visible = formes;
      b.userData.zone = z;
      b.position.copy(DEPART);
      b.visible = false; // elle apparaît à son départ (animer)
    },
    eteindre(z, e) {
      const b = e?.id !== undefined ? deCible(e.id) : enVol().find((x) => x.userData.vol.zone === z);
      if (b) ranger(b);
    },
    toutEteindre() {
      balles.forEach(ranger);
    },
    animer(t) {
      for (const b of enVol()) {
        b.visible = t >= b.userData.vol.debut;
        positionLocale(b.userData.vol, t, b.position);
      }
    },
    afficherConsigne(consigne, formes) {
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
        majPastille(pastilleG, g, -0.3, formes);
        majPastille(pastilleD, d, 0.3, formes);
      }
    },
    cliquables: balles,
    hautDuDecor: 0,
    // Le groupe est centré sur la tête : chrono un peu au-dessus des yeux,
    // à 1,2 m (au-dessus du tunnel, il était trop loin pour être lu).
    posChrono: [0, 0.18, -1.2],
    posCompte: [0, -0.15, -0.6],
  };
}

export const objets = {
  id: 'objets',
  nom: 'Mode Objets',
  niveaux: NIVEAUX,
  nbZones: ZONES.length,
  nomsZones: [
    'côté de la tête gauche', 'côté de la tête droit',
    'côté gauche', 'côté droit',
    'sous le bras gauche', 'sous le bras droit',
    'poitrine',
    'bas gauche', 'bas droit',
  ],
  // Les balles d'une vague passent à au moins 40 cm l'une de l'autre, si possible.
  assezLoin: (a, b) => Math.hypot(ZONES[a][0] - ZONES[b][0], ZONES[a][1] - ZONES[b][1]) >= 0.4,
  carteZones: ZONES.map(([x, y]) => [(x + 0.7) / 1.4, (0.15 - y) / 1.3]),
  autourDuJoueur: true,
  distance: 0,
  sousLesYeux: 0,
  // Toute la main compte (Eric, 28 déc. : des balles semblaient traverser la
  // main) : distance entre le centre de la balle et l'axe de la main
  // (paume → doigts) = demi-largeur de la main (3,5 cm) + rayon de la balle.
  mainEntiere: true,
  rayonTouche: 0.08,
  legendeVitesses: ['lent (1,65 s)', 'rapide (0,5 s)'],
  apercu: { position: [0, 1.6, 0.3], cible: [0, 1.2, -3], champ: 70 },
  construire,
};
