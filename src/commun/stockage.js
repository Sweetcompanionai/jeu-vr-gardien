// Tout reste dans le navigateur du casque (localStorage) : aucun compte,
// aucune donnée envoyée ailleurs. Effacer les données du navigateur efface
// tout : d'où l'export (un fichier ou un texte à copier) et l'import.
//
// Règles de sûreté :
//  - des données abîmées ne sont jamais jetées : on en garde une copie
//    (clé PREFIXE_COPIE + date) avant toute écriture ; si la copie est
//    impossible, on n'écrit plus rien ;
//  - une écriture ne fait jamais disparaître une partie déjà enregistrée ;
//  - l'import ajoute ce qui manque, sans écraser ni créer de doublons.
// Le format enregistré n'a pas changé depuis la première version.

const CLE = 'jeuVRGardien.v1';
const PREFIXE_COPIE = 'jeuVRGardien.copie-abimee.';
const FORMAT_EXPORT = 'jeuVRGardien-export';

const DEFAUT = {
  profils: [
    { id: 'p1', nom: 'Entraîneur' },
    { id: 'p2', nom: 'Gardien' },
  ],
  profilActif: 'p1',
  formes: false,
  parties: {}, // { [idProfil]: [résultats, du plus ancien au plus récent] }
};

let ecritureBloquee = false;
let alerte = null; // message à montrer sur la page, ou null

const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// Remet des données lues en forme. propre = rien n'a dû être corrigé.
function valider(obj) {
  if (!estObjet(obj)) return null;
  let propre = true;
  const d = structuredClone(DEFAUT);

  if (obj.profils !== undefined) {
    const ok = Array.isArray(obj.profils)
      ? obj.profils.filter((p) => estObjet(p) && typeof p.id === 'string' && p.id && typeof p.nom === 'string')
      : [];
    if (!Array.isArray(obj.profils) || ok.length !== obj.profils.length) propre = false;
    if (ok.length) d.profils = ok.map((p) => ({ ...p }));
  }
  if (obj.parties !== undefined) {
    if (!estObjet(obj.parties)) propre = false;
    else {
      for (const [id, liste] of Object.entries(obj.parties)) {
        if (!Array.isArray(liste)) {
          propre = false;
          continue;
        }
        const ok = liste.filter(estObjet);
        if (ok.length !== liste.length) propre = false;
        d.parties[id] = ok;
      }
    }
  }
  // Une partie d'un profil absent de la liste : on recrée le profil, pour
  // qu'elle reste visible (on ne jette rien).
  for (const id of Object.keys(d.parties)) {
    if (d.parties[id].length && !d.profils.some((p) => p.id === id)) {
      d.profils.push({ id, nom: `Profil ${id}` });
      propre = false;
    }
  }
  if (typeof obj.formes === 'boolean') d.formes = obj.formes;
  else if (obj.formes !== undefined) propre = false;
  if (typeof obj.profilActif === 'string' && d.profils.some((p) => p.id === obj.profilActif)) {
    d.profilActif = obj.profilActif;
  } else {
    d.profilActif = d.profils[0].id;
    if (obj.profilActif !== undefined) propre = false;
  }
  // Autres champs (versions futures) : gardés tels quels.
  for (const [k, v] of Object.entries(obj)) if (!(k in d)) d[k] = v;
  return { donnees: d, propre };
}

function copiesAbimees() {
  const copies = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIXE_COPIE)) copies.push({ cle: k, texte: localStorage.getItem(k) });
    }
  } catch (e) {
    console.error('Lecture des copies impossible', e);
  }
  return copies.sort((a, b) => a.cle.localeCompare(b.cle));
}

// Garde le texte abîmé (une seule fois par contenu). true si la copie existe.
function garderCopie(brut) {
  if (copiesAbimees().some((c) => c.texte === brut)) return true;
  try {
    localStorage.setItem(PREFIXE_COPIE + new Date().toISOString(), brut);
    return true;
  } catch (e) {
    console.error('Copie des données abîmées impossible', e);
    return false;
  }
}

// Lit les données enregistrées : { donnees, etat } avec etat = 'vide' |
// 'ok' | 'abime' | 'illisible' (le stockage lui-même ne répond pas).
function lireBrut() {
  let brut;
  try {
    brut = localStorage.getItem(CLE);
  } catch (e) {
    console.error('Stockage illisible', e);
    return { donnees: structuredClone(DEFAUT), etat: 'illisible' };
  }
  if (brut === null) return { donnees: structuredClone(DEFAUT), etat: 'vide' };
  let obj;
  try {
    obj = JSON.parse(brut);
  } catch {
    obj = undefined;
  }
  const v = obj === undefined ? null : valider(obj);
  if (v?.propre) return { donnees: v.donnees, etat: 'ok' };
  return { donnees: v ? v.donnees : structuredClone(DEFAUT), etat: 'abime', brut };
}

export function lire() {
  const { donnees, etat, brut } = lireBrut();
  if (etat === 'illisible') {
    ecritureBloquee = true;
    alerte = 'Le navigateur ne laisse pas lire les résultats enregistrés. Pour ne rien écraser, rien ne sera enregistré.';
  } else if (etat === 'abime') {
    if (garderCopie(brut)) {
      alerte =
        'Des résultats enregistrés étaient abîmés. Une copie est gardée dans ce casque et ' +
        'part dans chaque export : garde un export, on pourra les récupérer.';
    } else {
      ecritureBloquee = true;
      alerte = 'Des résultats enregistrés sont abîmés et la copie de sûreté a échoué : rien ne sera enregistré, pour ne rien écraser.';
    }
  }
  return donnees;
}

// Identifiant d'une partie, pour reconnaître la même partie deux fois.
function cleDePartie(r) {
  return r.date ? `${r.date}|${r.mode}|${r.niveau}` : JSON.stringify(r);
}

// Ajoute à liste les parties de ajouts qu'elle n'a pas encore. Renvoie le nombre ajouté.
function ajouterParties(liste, ajouts) {
  const vues = new Set(liste.map(cleDePartie));
  let n = 0;
  for (const r of ajouts) {
    const k = cleDePartie(r);
    if (vues.has(k)) continue;
    vues.add(k);
    liste.push(structuredClone(r));
    n++;
  }
  // Du plus ancien au plus récent (les parties sans date restent à leur place relative).
  if (n) liste.sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0));
  return n;
}

export function ecrire(donnees) {
  if (ecritureBloquee) {
    console.error('Écriture refusée : les données enregistrées n’ont pas pu être protégées.');
    return false;
  }
  // Jamais de partie perdue : celles déjà enregistrées et absentes de
  // `donnees` (deux onglets ouverts, par exemple) sont remises.
  const avant = lireBrut();
  if (avant.etat === 'ok') {
    for (const [id, liste] of Object.entries(avant.donnees.parties)) {
      ajouterParties((donnees.parties[id] ??= []), liste);
      if (!donnees.profils.some((p) => p.id === id)) {
        donnees.profils.push(avant.donnees.profils.find((p) => p.id === id) ?? { id, nom: `Profil ${id}` });
      }
    }
  }
  try {
    localStorage.setItem(CLE, JSON.stringify(donnees));
    return true;
  } catch (e) {
    console.error('Enregistrement impossible', e);
    alerte = 'Le dernier résultat n’a pas pu être enregistré (stockage plein ou refusé).';
    return false;
  }
}

export function modifier(fn) {
  const d = lire();
  fn(d);
  ecrire(d);
  return d;
}

export function profilActif(d = lire()) {
  return d.profils.find((p) => p.id === d.profilActif) ?? d.profils[0];
}

export function enregistrerPartie(resultats) {
  return modifier((d) => {
    const id = profilActif(d).id;
    (d.parties[id] ??= []).push(resultats);
  });
}

// Parties du profil actif dans un mode (et un niveau, si donné).
export function partiesDe(mode, niveau = null, d = lire()) {
  return (d.parties[profilActif(d).id] ?? []).filter(
    (r) => r.mode === mode && (niveau === null || r.niveau === niveau),
  );
}

// Dernière partie du même mode et niveau avant celle qu'on vient de jouer.
export function partiePrecedente(mode, niveau, d = lire()) {
  const liste = partiesDe(mode, niveau, d);
  return liste.length >= 2 ? liste[liste.length - 2] : null;
}

// Message à montrer sur la page (données abîmées, écriture refusée), ou null.
export const alerteStockage = () => alerte;

// Demande au navigateur de ne pas effacer les données de lui-même quand il
// manque d'espace. Renvoie true, false, ou null si le navigateur ne le permet pas.
export async function demanderPersistance() {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch (e) {
    console.error('Demande de stockage persistant impossible', e);
    return null;
  }
}

// ---------- Export et import ----------

// Tout ce qu'il faut pour tout récupérer ailleurs : profils, résultats, et
// les copies de données abîmées s'il y en a.
export function exporter() {
  const copies = copiesAbimees();
  return {
    format: FORMAT_EXPORT,
    version: 1,
    exporteLe: new Date().toISOString(),
    donnees: lire(),
    ...(copies.length && { copiesAbimees: copies }),
  };
}

// Lit un export (ou des données brutes du jeu). Renvoie les données, ou lance une erreur claire.
function lireExport(texte) {
  let obj;
  try {
    obj = typeof texte === 'string' ? JSON.parse(texte) : texte;
  } catch {
    throw new Error('Ce n’est pas un export du jeu (le texte est incomplet ou abîmé).');
  }
  const brut = estObjet(obj) && obj.format === FORMAT_EXPORT ? obj.donnees : obj;
  const v = valider(brut);
  if (!v || !estObjet(brut) || (!brut.profils && !brut.parties)) throw new Error('Ce n’est pas un export du jeu.');
  return v.donnees;
}

const normaliserNom = (n) => n.trim().toLocaleLowerCase('fr');

// Ajoute un export aux données existantes : les profils de même nom sont
// réunis, les autres ajoutés ; une partie déjà présente n'est pas recopiée.
// Rien n'est effacé ni remplacé (profil choisi, option des formes, noms).
export function importer(texte) {
  const entrant = lireExport(texte);
  const bilan = { partiesAjoutees: 0, partiesDejaLa: 0, profilsAjoutes: [] };
  modifier((d) => {
    for (const p of entrant.profils) {
      const sesParties = entrant.parties[p.id] ?? [];
      let cible = d.profils.find((q) => normaliserNom(q.nom) === normaliserNom(p.nom));
      if (!cible) {
        let n = d.profils.length + 1;
        while (d.profils.some((q) => q.id === `p${n}`) || d.parties[`p${n}`]?.length) n++;
        cible = { id: `p${n}`, nom: p.nom };
        d.profils.push(cible);
        bilan.profilsAjoutes.push(p.nom);
      }
      const ajoutees = ajouterParties((d.parties[cible.id] ??= []), sesParties);
      bilan.partiesAjoutees += ajoutees;
      bilan.partiesDejaLa += sesParties.length - ajoutees;
    }
  });
  if (ecritureBloquee) throw new Error('Import impossible : les données de ce casque n’ont pas pu être protégées.');
  return bilan;
}
