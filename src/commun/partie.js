// Déroulement d'une partie, commun à tous les modes. Une cible à la fois (ou
// une vague, niveau.nbBalles : 2 à 5 balles presque ensemble, une seule de
// la bonne couleur, les autres des pièges), à un endroit (zone) au hasard, à un rythme imprévisible. Le temps
// est en secondes depuis le début de la partie.

import { COULEURS, consigneInitiale, changerConsigne, couleurCible, juger, attendu } from './consignes.js?v=2d84844';
import { VIE_PIEGE_LIBRE } from './niveaux.js?v=2d84844';
import { calculerResultats } from './statistiques.js?v=2d84844';

const entre = (hasard, [a, b]) => a + hasard() * (b - a);

export class Partie {
  // niveau : un niveau de niveaux.js ; mode : { id, nom, nbZones }
  constructor(niveau, mode, hasard = Math.random) {
    this.n = niveau;
    this.mode = mode;
    this.hasard = hasard;
    this.couleurs = mode.couleurs; // undefined = toutes
    this.consigne = consigneInitiale(niveau.type, hasard, this.couleurs);
    this.actives = []; // cibles en jeu (une, ou deux pour une paire)
    this.derniereZone = -1;
    this.prochaineCible = entre(hasard, niveau.pause);
    this.prochainChangement = niveau.changement ? entre(hasard, niveau.changement) : Infinity;
    this.journal = []; // une ligne par cible terminée
    this.changements = []; // { t, consigne }
    this.finie = false;
    this.compteur = 0;
  }

  // La première cible en jeu, ou null.
  get cible() {
    return this.actives[0] ?? null;
  }

  // Avance le temps. Renvoie les événements à montrer :
  // allume, eteint, consigne, fin.
  mettreAJour(t) {
    const evts = [];
    if (this.finie) return evts;

    for (const c of [...this.actives]) if (t >= c.fin) evts.push(this._terminer(c, c.fin, null));

    if (t >= this.n.duree) {
      // Au niveau libre, la lumière encore allumée à la fin n'est pas manquée.
      if (this.n.libre) this.actives = [];
      for (const c of [...this.actives]) evts.push(this._terminer(c, t, null));
      this.finie = true;
      evts.push({ type: 'fin' });
      return evts;
    }

    // La consigne ne change que lorsque rien n'est allumé, pour ne pas
    // changer le sens d'une cible déjà en vue.
    if (!this.cible && t >= this.prochainChangement) {
      this.consigne = changerConsigne(this.consigne, this.hasard, this.couleurs);
      this.changements.push({ t, consigne: this.consigne });
      this.prochainChangement = t + entre(this.hasard, this.n.changement);
      evts.push({ type: 'consigne', consigne: this.consigne });
    }

    if (!this.cible && t >= this.prochaineCible) {
      this.actives = this.n.nbBalles ? this._nouvelleVague(t) : [this._nouvelleCible(t)];
      for (const c of this.actives) evts.push({ type: 'allume', cible: c });
    }
    return evts;
  }

  // Une main touche une zone au temps t. Renvoie l'événement, ou null si rien
  // n'est allumé là.
  toucher(zone, main, t) {
    const c = this.actives.find((x) => x.zone === zone);
    if (this.finie || !c || t > c.fin || t < c.debut) return null;
    return this._terminer(c, t, main);
  }

  // Vague (Objets) : nbBalles balles presque ensemble, une seule de la
  // couleur du cercle, les autres des pièges (d'autres couleurs). Endroits
  // différents, éloignés si possible ; la première part tout de suite, les
  // autres un peu après (niveau.ecart).
  _nouvelleVague(t) {
    const nb = this.n.nbBalles;
    const au = (liste) => liste[Math.floor(this.hasard() * liste.length)];
    const bonne = this.consigne.cadre;
    const autres = (this.couleurs ?? COULEURS).filter((c) => c !== bonne);
    const rangBonne = Math.floor(this.hasard() * nb);
    const zones = [];
    const toutes = [...Array(this.mode.nbZones).keys()];
    for (let i = 0; i < nb; i++) {
      const libres = toutes.filter((z) => !zones.includes(z));
      const loin = libres.filter((z) => zones.every((y) => this.mode.assezLoin?.(y, z) ?? true));
      zones.push(au(loin.length ? loin : libres));
    }
    return zones.map((zone, i) => {
      const couleur = i === rangBonne ? bonne : au(autres);
      const debut = i === 0 ? t : t + entre(this.hasard, this.n.ecart ?? [0.1, 0.4]);
      const vie = this.n.libre
        ? couleur === bonne ? Infinity : this.n.viePiege ?? VIE_PIEGE_LIBRE
        : this.n.vie(t, this.n.duree);
      return { id: ++this.compteur, zone, couleur, debut, fin: debut + vie };
    });
  }

  _nouvelleCible(t) {
    const couleur = couleurCible(this.n.type, this.consigne, this.hasard, this.n.probaCible, this.couleurs);
    // Zones possibles : toutes, ou celles de cette couleur si chaque zone a la
    // sienne (Bâtons : bleus à gauche, rouges à droite). Jamais deux fois de suite la même.
    const toutes = [...Array(this.mode.nbZones).keys()];
    const deCouleur = this.mode.couleurDeZone ? toutes.filter((z) => this.mode.couleurDeZone(z) === couleur) : toutes;
    const choix = deCouleur.length > 1 ? deCouleur.filter((z) => z !== this.derniereZone) : deCouleur;
    const zone = choix[Math.floor(this.hasard() * choix.length)];
    this.derniereZone = zone;
    // Niveau libre : la bonne lumière attend le joueur ; un piège s'éteint seul.
    const vie = this.n.libre
      ? attendu(this.n.type, this.consigne, couleur).cible ? Infinity : this.n.viePiege ?? VIE_PIEGE_LIBRE
      : this.n.vie(t, this.n.duree);
    return { id: ++this.compteur, zone, couleur, debut: t, fin: t + vie };
  }

  _terminer(c, t, main) {
    const { cible, resultat } = juger(this.n.type, this.consigne, c.couleur, main);
    const ligne = {
      id: c.id,
      zone: c.zone,
      couleur: c.couleur,
      cible,
      debut: c.debut,
      t,
      main,
      tr: main === null ? null : t - c.debut,
      resultat,
    };
    this.journal.push(ligne);
    this.actives = this.actives.filter((x) => x !== c);
    if (!this.actives.length) this.prochaineCible = t + entre(this.hasard, this.n.pause);
    return { type: 'eteint', ...ligne };
  }

  resultats() {
    return calculerResultats({
      mode: this.mode,
      niveau: this.n,
      journal: this.journal,
      changements: this.changements,
    });
  }
}
