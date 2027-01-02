// Statistiques communes à tous les modes, calculées à partir du journal
// d'une partie (une ligne par cible : zone, cible ou piège, main, temps de
// réaction, résultat).

const moyenne = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const ms = (s) => (s === null ? null : Math.round(s * 1000));

export function calculerResultats({ mode, niveau, journal, changements = [] }) {
  const compte = (r) => journal.filter((l) => l.resultat === r).length;
  const touchees = journal.filter((l) => l.resultat === 'touchee');
  const cibles = journal.filter((l) => l.cible).length;
  const trs = touchees.map((l) => l.tr);
  const parMain = (m) => ms(moyenne(touchees.filter((l) => l.main === m).map((l) => l.tr)));

  // Temps de réaction moyen par zone (la numérotation dépend du mode).
  const zones = Array.from({ length: mode.nbZones }, (_, z) =>
    ms(moyenne(touchees.filter((l) => l.zone === z).map((l) => l.tr))),
  );
  // Zone la plus lente, parmi celles touchées (la même que la carte montre).
  let zoneLente = null;
  for (let z = 0; z < mode.nbZones; z++) {
    if (zones[z] !== null && (zoneLente === null || zones[z] > zones[zoneLente])) zoneLente = z;
  }

  // Adaptation : après chaque changement de consigne, le temps jusqu'à la
  // première bonne touche, et les erreurs faites d'ici là.
  const adaptations = changements.map((ch, i) => {
    const finFenetre = changements[i + 1]?.t ?? Infinity;
    const apres = journal.filter((l) => l.t >= ch.t && l.t < finFenetre);
    const idx = apres.findIndex((l) => l.resultat === 'touchee');
    if (idx === -1) return null;
    const erreurs = apres
      .slice(0, idx)
      .filter((l) => l.resultat === 'piege' || l.resultat === 'manquee').length;
    return { temps: apres[idx].t - ch.t, erreurs };
  });
  const valides = adaptations.filter(Boolean);

  return {
    mode: mode.id,
    nomMode: mode.nom,
    niveau: niveau.id,
    nomNiveau: niveau.nom,
    exercice: niveau.exercice ?? null,
    vitesse: niveau.vitesse ?? null,
    type: niveau.type,
    date: new Date().toISOString(),
    cibles,
    touchees: touchees.length,
    // Un piège touché fait baisser la réussite (Eric, 28 déc. 2026) : sinon,
    // frapper toutes les balles donnerait 100 %.
    reussite: cibles + compte('piege') ? Math.round((100 * touchees.length) / (cibles + compte('piege'))) : null,
    manquees: compte('manquee'),
    pieges: compte('piege'),
    mauvaiseMain: compte('mauvaiseMain'),
    trMoyen: ms(moyenne(trs)),
    trMeilleur: trs.length ? ms(Math.min(...trs)) : null,
    trGauche: parMain('gauche'),
    trDroite: parMain('droite'),
    zones,
    zoneLente,
    adaptation: changements.length
      ? {
          changements: changements.length,
          tempsMoyen: ms(moyenne(valides.map((a) => a.temps))),
          erreursMoyennes: valides.length
            ? Math.round(10 * moyenne(valides.map((a) => a.erreurs))) / 10
            : null,
        }
      : null,
  };
}
