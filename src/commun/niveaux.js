// Niveaux communs : des exercices, chacun avec 10 vitesses (choix d'Eric,
// 27 déc. 2026). Un mode peut reprendre cette liste telle quelle, ou en
// ajuster les vitesses.
//
// Champs d'un niveau :
//   id ('jaune-4'), exercice, nomExercice, vitesse (1 à 10), nom, consigne, duree (s)
//   type        : 'tout' | 'mains' | 'cadre' (voir consignes.js)
//   vie(t, d)   : combien de secondes une cible reste allumée, au temps t
//   pause       : [min, max] secondes entre deux cibles (rythme imprévisible)
//   changement  : [min, max] secondes entre deux changements de cadre (type 'cadre')
//   probaCible  : chance qu'une cible soit de la bonne couleur (type 'cadre')
//   sonChangement : un petit son avertit quand le cadre change
//   libre       : la lumière à toucher reste allumée jusqu'au contact, et la
//                 suivante s'allume aussitôt (vitesse 0, avant la vitesse 1).
//                 Un piège (mauvaise couleur) s'éteint seul après VIE_PIEGE_LIBRE.

export const NB_VITESSES = 10;
const VIE_LENTE = 2.0; // vitesse 1
const VIE_RAPIDE = 0.5; // vitesse 10
const PAUSE_LENTE = [0.5, 1.5];
const PAUSE_RAPIDE = [0.2, 0.6];
export const VIE_PIEGE_LIBRE = 2.0;
// Réussite (%) qu'il faut à une vitesse pour débloquer la suivante (Eric,
// 27 déc. 2026). « Libre » et la vitesse 1 sont toujours ouverts.
export const SEUIL_DEBLOCAGE = 80;

export const EXERCICES = [
  {
    id: 'jaune',
    nom: 'Lumières jaunes',
    consigne: 'Touche chaque lumière qui s’allume.',
    type: 'tout',
  },
  {
    id: 'cadre',
    nom: 'Couleur du cadre',
    consigne: 'Touche seulement la couleur du cadre. Elle change sans prévenir.',
    type: 'cadre',
    changement: [8, 18],
    probaCible: 0.5,
    sonChangement: true,
  },
  {
    id: 'mains',
    nom: 'Une couleur par main',
    consigne: 'Main bleue sur le bleu, main rouge sur le rouge.',
    type: 'mains',
  },
];

const entre = (a, b, f) => a + (b - a) * f;

// Secondes pendant lesquelles une lumière reste allumée à cette vitesse.
export function vieDeVitesse(v) {
  return entre(VIE_LENTE, VIE_RAPIDE, (v - 1) / (NB_VITESSES - 1));
}

function creerNiveau(ex, v) {
  const f = (v - 1) / (NB_VITESSES - 1);
  const vie = vieDeVitesse(v);
  return {
    ...ex,
    id: `${ex.id}-${v}`,
    exercice: ex.id,
    nomExercice: ex.nom,
    vitesse: v,
    nom: `${ex.nom} · vitesse ${v}`,
    duree: 60,
    vie: () => vie,
    pause: [entre(PAUSE_LENTE[0], PAUSE_RAPIDE[0], f), entre(PAUSE_LENTE[1], PAUSE_RAPIDE[1], f)],
  };
}

function creerNiveauLibre(ex) {
  return {
    ...ex,
    id: `${ex.id}-libre`,
    exercice: ex.id,
    nomExercice: ex.nom,
    vitesse: 0,
    libre: true,
    nom: `${ex.nom} · libre`,
    duree: 60,
    vie: () => Infinity,
    pause: [0, 0],
  };
}

export const NIVEAUX = EXERCICES.flatMap((ex) => [
  creerNiveauLibre(ex),
  ...Array.from({ length: NB_VITESSES }, (_, i) => creerNiveau(ex, i + 1)),
]);

export function trouverNiveau(niveaux, id) {
  const n = niveaux.find((x) => x.id === id);
  if (!n) throw new Error(`Niveau inconnu : ${id}`);
  return n;
}

// Vitesse la plus haute ouverte dans un exercice, d'après les parties du
// profil (résultats enregistrés). Ce qui est débloqué le reste.
export function vitesseMaxOuverte(exercice, parties) {
  let max = 1;
  for (const r of parties) {
    if (r.exercice === exercice && r.vitesse && (r.reussite ?? 0) >= SEUIL_DEBLOCAGE) {
      max = Math.max(max, Math.min(NB_VITESSES, r.vitesse + 1));
    }
  }
  return max;
}

export function estOuvert(niveau, parties) {
  return niveau.libre || niveau.vitesse <= vitesseMaxOuverte(niveau.exercice, parties);
}

// Le niveau suivant dans le même exercice, ou null à la vitesse 10.
export function niveauSuivant(niveaux, id) {
  const n = trouverNiveau(niveaux, id);
  return niveaux.find((x) => x.exercice === n.exercice && x.vitesse === n.vitesse + 1) ?? null;
}
