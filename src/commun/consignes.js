// Consignes communes à tous les modes. Le cadre de couleur les montre :
// le contour du panneau (Serré), les poteaux et la barre (But), la barre
// des bâtons (Bâtons), les anneaux du tunnel (Objets).
//
// Une consigne est l'un ou l'autre :
//   { cadre: 'bleu' }                    tout le cadre d'une couleur
//   { gauche: 'bleu', droite: 'rouge' }  cadre coupé en deux, une couleur par main
//
// Types de consigne (champ `type` d'un niveau) :
//   'tout'  : tout ce qui s'allume est à toucher (cadre jaune, cibles jaunes)
//   'mains' : bleu avec la main gauche, rouge avec la main droite
//   'cadre' : seulement la couleur du cadre ; les autres sont des pièges,
//             et la couleur change à un moment imprévisible

export const COULEURS = ['bleu', 'jaune', 'rouge', 'blanc'];

const auHasard = (liste, hasard) => liste[Math.floor(hasard() * liste.length)];

// couleurs : celles que le mode utilise (le Bâtons n'a que bleu et rouge).
export function consigneInitiale(type, hasard = Math.random, couleurs = COULEURS) {
  if (type === 'tout') return { cadre: 'jaune' };
  if (type === 'mains') return { gauche: 'bleu', droite: 'rouge' };
  if (type === 'cadre') return { cadre: auHasard(couleurs, hasard) };
  throw new Error(`Type de consigne inconnu : ${type}`);
}

// Nouvelle couleur de cadre, différente de l'actuelle.
export function changerConsigne(consigne, hasard = Math.random, couleurs = COULEURS) {
  return { cadre: auHasard(couleurs.filter((c) => c !== consigne.cadre), hasard) };
}

// Couleur d'une nouvelle cible. probaCible : chance qu'elle soit à toucher (type 'cadre').
export function couleurCible(type, consigne, hasard = Math.random, probaCible = 0.5, couleurs = COULEURS) {
  if (type === 'tout') return 'jaune';
  if (type === 'mains') return hasard() < 0.5 ? 'bleu' : 'rouge';
  if (hasard() < probaCible) return consigne.cadre;
  return auHasard(couleurs.filter((c) => c !== consigne.cadre), hasard);
}

// Faut-il toucher cette couleur, et avec quelle main (null = n'importe laquelle) ?
export function attendu(type, consigne, couleur) {
  if (type === 'tout') return { cible: true, main: null };
  if (type === 'mains') {
    if (couleur === consigne.gauche) return { cible: true, main: 'gauche' };
    if (couleur === consigne.droite) return { cible: true, main: 'droite' };
    return { cible: false, main: null };
  }
  return { cible: couleur === consigne.cadre, main: null };
}

// Résultat d'une cible terminée. main = null si personne ne l'a touchée.
//   touchee | manquee | piege | mauvaiseMain | evitee (piège laissé de côté)
export function juger(type, consigne, couleur, main) {
  const { cible, main: mainAttendue } = attendu(type, consigne, couleur);
  if (main === null) return { cible, resultat: cible ? 'manquee' : 'evitee' };
  if (!cible) return { cible, resultat: 'piege' };
  if (mainAttendue && main !== mainAttendue) return { cible, resultat: 'mauvaiseMain' };
  return { cible, resultat: 'touchee' };
}
