// Moteur commun à tous les modes : scène, mains, détection des contacts,
// boutons, menu, compte à rebours, résultats et sauvegarde. Le décor et ses
// cibles viennent du mode (voir modes/serre.js pour ce qu'un mode fournit).
// Plusieurs modes peuvent être donnés : un bouton du menu passe de l'un à l'autre.
//
// Dans le casque, on joue avec les mains. Sur ordinateur (aperçu), on clique :
// clic gauche = main gauche, clic droit = main droite.

import {
  THREE, TEINTE_MAIN, FOND, POLICE, plat, rectArrondi, panneauTexte, lignes,
} from './outils3d.js?v=2d84844';
import { Partie } from './partie.js?v=2d84844';
import { trouverNiveau, niveauSuivant, estOuvert, vitesseMaxOuverte, SEUIL_DEBLOCAGE } from './niveaux.js?v=2d84844';
import * as sons from './sons.js?v=2d84844';
import * as stockage from './stockage.js?v=2d84844';

const DUREE_COMPTE = 3;
// La main suit l'axe de pointage de la manette (-Z vers l'avant, +Y vers le
// haut quand on vise devant soi), pas la poignée, qui est inclinée : ainsi la
// main reste debout, paume vers l'avant, quand on tend le bras.
// Centre de la paume dans ce repère : c'est le point qui touche.
const POINT_CONTACT = new THREE.Vector3(0, 0.03, -0.02);
// Inclinaison de la main vers l'avant (radians). Sans elle, le bout des
// doigts penchait un peu vers le joueur (Eric, 27 déc. 2026). La main tourne
// autour du point de contact : la détection ne change pas.
const INCLINAISON_MAIN = -0.35; // environ 20°
// Main entière (Mode Objets) : la balle compte si elle touche la main qu'on
// voit, pas seulement le centre de la paume. Axe de la main, du bas de la
// paume au milieu des doigts, dans le repère de la manette.
const AXE_MAIN = [new THREE.Vector3(0, -0.03, 0), new THREE.Vector3(0, 0.075, 0)].map((v) =>
  v.applyAxisAngle(new THREE.Vector3(1, 0, 0), INCLINAISON_MAIN).add(POINT_CONTACT),
);
const SOUS_PAS = 8; // vérifications entre deux images, pour les balles rapides
// Menu et résultats : là où Eric a réglé le panneau du Serré.
const PLACE_MENU = { distance: 0.5, sousLesYeux: 0.11 };
const APERCU_DEFAUT = { position: [0, 1.45, 1.05], cible: [0, 1.27, -0.5] };

export function creerJeu(canvas, modes, { surPartieTerminee = () => {}, surSortieVR = () => {} } = {}) {
  // ---------- Moteur et décor ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOND);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404070, 2.2));
  const soleil = new THREE.DirectionalLight(0xffffff, 1.4);
  soleil.position.set(1, 3, 2);
  scene.add(soleil);

  const sol = new THREE.Mesh(new THREE.CircleGeometry(8, 64), plat(0x20264a));
  sol.rotation.x = -Math.PI / 2;
  scene.add(sol);

  // Caméra de l'aperçu sur ordinateur : un peu en retrait pour tout voir.
  // Dans le casque, c'est la tête du joueur qui la remplace.
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.01, 50);
  function reglerApercu() {
    const a = mode.apercu ?? APERCU_DEFAUT;
    camera.position.set(...a.position);
    camera.lookAt(...a.cible);
    camera.fov = a.champ ?? 50;
    camera.updateProjectionMatrix();
  }

  const listeModes = Array.isArray(modes) ? modes : [modes];
  let mode = listeModes[0];
  const decors = listeModes.map((m) => {
    const d = m.construire();
    d.groupe.visible = false;
    scene.add(d.groupe);
    return d;
  });
  let decor = decors[0];
  reglerApercu();

  // ---------- Boutons qu'on touche avec la main ----------
  const boutons = [];
  function creerBouton(w, h, action) {
    const g = new THREE.Group();
    const fond = new THREE.Mesh(rectArrondi(w, h, 0.025), plat(0x3a4180));
    fond.userData.bouton = g;
    g.add(fond);
    const texte = panneauTexte(w, h);
    texte.mesh.position.z = 0.002;
    g.add(texte.mesh);
    g.userData = { action, w, h, fond, texte };
    boutons.push(g);
    return g;
  }
  function ecrireBouton(b, titre, sousTitre = '') {
    const { ctx, w, h, px, maj } = b.userData.texte;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${px(0.04)}px ${POLICE}`;
    // Texte trop large pour un petit bouton : on le rapetisse.
    const large = ctx.measureText(titre).width;
    if (large > w - px(0.012)) ctx.font = `700 ${(px(0.04) * (w - px(0.012))) / large}px ${POLICE}`;
    if (!sousTitre) {
      ctx.fillText(titre, w / 2, h / 2);
    } else {
      ctx.fillText(titre, w / 2, px(0.055));
      ctx.font = `400 ${px(0.022)}px ${POLICE}`;
      ctx.fillStyle = '#c9cdf2';
      lignes(ctx, sousTitre, w - px(0.04)).forEach((l, i) =>
        ctx.fillText(l, w / 2, px(0.105) + i * px(0.03)),
      );
    }
    maj();
  }

  // ---------- Chrono et compte à rebours, posés sur le décor ----------
  const chrono = panneauTexte(0.3, 0.08);
  function ecrireChrono(texte) {
    const { ctx, w, h, px, maj } = chrono;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#c9cdf2';
    ctx.font = `600 ${px(0.05)}px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texte, w / 2, h / 2);
    maj();
  }

  const compte = panneauTexte(0.3, 0.3);
  // Le chrono et le compte à rebours suivent le décor du mode choisi.
  function accrocherAuDecor() {
    chrono.mesh.position.set(...(decor.posChrono ?? [0, decor.hautDuDecor + 0.1, 0.01]));
    compte.mesh.position.set(...(decor.posCompte ?? [0, decor.centreY ?? 0, 0.06]));
    decor.groupe.add(chrono.mesh, compte.mesh);
  }
  accrocherAuDecor();
  function ecrireCompte(texte) {
    const { ctx, w, h, px, maj } = compte;
    ctx.clearRect(0, 0, w, h);
    if (texte) {
      ctx.fillStyle = 'rgba(23,27,54,0.85)';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${px(0.16)}px ${POLICE}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(texte, w / 2, h / 2 + px(0.01));
    }
    maj();
  }

  // ---------- Menu ----------
  const menu = new THREE.Group();
  scene.add(menu);
  const titreMenu = panneauTexte(0.95, 0.16);
  titreMenu.mesh.position.set(0, 0.29, 0);
  menu.add(titreMenu.mesh);

  const boutonProfil = creerBouton(0.46, 0.07, 'profil');
  menu.add(boutonProfil);
  const boutonMode = creerBouton(0.46, 0.07, 'mode');
  if (listeModes.length > 1) {
    boutonMode.position.set(-0.25, 0.17, 0);
    boutonProfil.position.set(0.25, 0.17, 0);
    menu.add(boutonMode);
  } else boutonProfil.position.set(0, 0.17, 0);

  // Une rangée par exercice : son nom à gauche, puis « Libre » et les vitesses 1 à 10.
  const LARGEUR_NOM = 0.33;
  const PAS_VITESSE = 0.064;
  const LARGE_LIBRE = 0.1;
  const HAUT_RANGEE = 0.15;
  const gaucheMenu = -(LARGEUR_NOM + 0.02 + LARGE_LIBRE + PAS_VITESSE * 10) / 2;
  const debutVitesses = gaucheMenu + LARGEUR_NOM + 0.02 + LARGE_LIBRE; // bord gauche de la vitesse 1
  // Chaque mode a ses rangées (ses exercices) ; on montre celles du mode choisi.
  function construireRangees(m) {
    const groupe = new THREE.Group();
    menu.add(groupe);
    const exercices = [];
    for (const n of m.niveaux) {
      let ex = exercices.find((e) => e.id === n.exercice);
      if (!ex) exercices.push((ex = { id: n.exercice, nom: n.nomExercice, consigne: n.consigne, niveaux: [] }));
      ex.niveaux.push(n);
    }
    const rangees = exercices.map((ex, i) => {
      const y = 0.03 - i * HAUT_RANGEE;
      const nom = panneauTexte(LARGEUR_NOM, 0.13);
      nom.mesh.position.set(gaucheMenu + LARGEUR_NOM / 2, y, 0);
      groupe.add(nom.mesh);
      const boutonsV = ex.niveaux.map((n) => {
        const b = n.libre
          ? creerBouton(LARGE_LIBRE - 0.008, 0.1, `niveau:${n.id}`)
          : creerBouton(PAS_VITESSE - 0.008, 0.1, `niveau:${n.id}`);
        b.position.set(
          n.libre ? debutVitesses - LARGE_LIBRE / 2 : debutVitesses + PAS_VITESSE * (n.vitesse - 0.5),
          y,
          0,
        );
        groupe.add(b);
        return b;
      });
      return { ex, nom, boutonsV };
    });
    const legende = panneauTexte(PAS_VITESSE * 10, 0.05);
    legende.mesh.position.set(debutVitesses + PAS_VITESSE * 5, 0.03 - exercices.length * HAUT_RANGEE + 0.05, 0);
    groupe.add(legende.mesh);
    {
      const [lent, rapide] = m.legendeVitesses ?? ['lent (2 s)', 'rapide (0,5 s)'];
      const { ctx, w, h, px, maj } = legende;
      ctx.fillStyle = '#c9cdf2';
      ctx.font = `400 ${px(0.022)}px ${POLICE}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(lent, px(0.005), h / 2);
      ctx.textAlign = 'right';
      ctx.fillText(rapide, w - px(0.005), h / 2);
      ctx.textAlign = 'center';
      ctx.fillText(`${SEUIL_DEBLOCAGE} % pour ouvrir la suivante`, w / 2, h / 2);
      maj();
    }
    return { groupe, rangees };
  }
  const menusDesModes = listeModes.map(construireRangees);
  const menuDuMode = () => menusDesModes[listeModes.indexOf(mode)];

  function dessinerMenu() {
    const d = stockage.lire();
    const { ctx, w, h, px, maj } = titreMenu;
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${px(0.065)}px ${POLICE}`;
    ctx.fillText(mode.nom, w / 2, px(0.05));
    ctx.font = `400 ${px(0.028)}px ${POLICE}`;
    ctx.fillStyle = '#c9cdf2';
    ctx.fillText('Vise avec le rayon, puis serre la gâchette pour choisir.', w / 2, px(0.12));
    maj();
    ecrireBouton(boutonProfil, `Profil : ${stockage.profilActif(d).nom}  ⇄`);
    ecrireBouton(boutonMode, `${mode.nom}  ⇄`);
    for (const md of menusDesModes) md.groupe.visible = md === menuDuMode();
    const { rangees } = menuDuMode();
    for (const { ex, nom, boutonsV } of rangees) {
      const parties = stockage.partiesDe(mode.id, null, d).filter((r) => r.exercice === ex.id);
      const dernier = parties.at(-1);
      const joues = new Set(parties.map((r) => r.niveau));
      const { ctx, w, h, px, maj } = nom;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#2f3570';
      ctx.beginPath();
      ctx.roundRect(0, 0, w, h, px(0.02));
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#ffffff';
      const i = rangees.findIndex((r) => r.ex === ex);
      const titre = `${i + 1} · ${ex.nom}`;
      ctx.font = `700 ${px(0.028)}px ${POLICE}`;
      const large = ctx.measureText(titre).width;
      if (large > w - px(0.03)) ctx.font = `700 ${(px(0.028) * (w - px(0.03))) / large}px ${POLICE}`;
      ctx.fillText(titre, px(0.015), px(0.042));
      ctx.font = `400 ${px(0.019)}px ${POLICE}`;
      ctx.fillStyle = '#c9cdf2';
      lignes(ctx, ex.consigne, w - px(0.03)).slice(0, 2).forEach((l, k) =>
        ctx.fillText(l, px(0.015), px(0.072) + k * px(0.024)),
      );
      if (dernier) {
        ctx.fillStyle = '#ffc83d';
        const v = dernier.vitesse ? `vitesse ${dernier.vitesse}` : 'libre';
        ctx.fillText(`Dernière : ${v} · ${dernier.reussite ?? '—'} %`, px(0.015), px(0.12));
      }
      maj();
      const toutes = stockage.partiesDe(mode.id, null, d);
      ex.niveaux.forEach((n, k) => {
        const b = boutonsV[k];
        const ouvert = estOuvert(n, toutes);
        b.userData.fond.material.color.setHex(
          !ouvert ? 0x262b52 : n.id === dernier?.niveau ? 0x8a6d1f : joues.has(n.id) ? 0x4f58a8 : 0x3a4180,
        );
        b.userData.texte.mesh.material.opacity = ouvert ? 1 : 0.25;
        ecrireBouton(b, n.libre ? 'Libre' : String(n.vitesse));
      });
    }
  }

  // ---------- Résultats ----------
  const ecranResultats = new THREE.Group();
  scene.add(ecranResultats);
  const texteResultats = panneauTexte(1.1, 0.66);
  texteResultats.mesh.position.set(0, 0.09, 0);
  ecranResultats.add(texteResultats.mesh);
  const boutonRejouer = creerBouton(0.3, 0.11, 'rejouer');
  boutonRejouer.position.set(-0.34, -0.33, 0);
  ecrireBouton(boutonRejouer, 'Rejouer');
  const boutonSuivante = creerBouton(0.3, 0.11, 'suivante');
  boutonSuivante.position.set(0, -0.33, 0);
  ecrireBouton(boutonSuivante, 'Plus vite ▶');
  const boutonMenu = creerBouton(0.3, 0.11, 'menu');
  boutonMenu.position.set(0.34, -0.33, 0);
  ecrireBouton(boutonMenu, 'Menu');
  ecranResultats.add(boutonRejouer, boutonSuivante, boutonMenu);

  const msTxt = (v) => (v === null || v === undefined ? '—' : `${v} ms`);
  const virgule = (x) => String(x).replace('.', ',');

  function dessinerResultats(r, prec, deblocage) {
    const { ctx, w, h, px, maj } = texteResultats;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#262c5c';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, px(0.03));
    ctx.fill();

    // Colonne de gauche : les chiffres.
    const x = px(0.05);
    let y = px(0.08);
    const ligne = (texte, taille = 0.028, poids = 400, couleur = '#e8eaff', saut = 0.045) => {
      ctx.font = `${poids} ${px(taille)}px ${POLICE}`;
      ctx.fillStyle = couleur;
      ctx.fillText(texte, x, y);
      y += px(saut);
    };
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ligne(r.nomNiveau, 0.04, 800, '#ffffff', 0.07);
    const surPieges = r.pieges ? `, ${r.pieges} piège${r.pieges > 1 ? 's' : ''} touché${r.pieges > 1 ? 's' : ''}` : '';
    ligne(`Réussite : ${r.reussite ?? '—'} %  (${r.touchees} sur ${r.cibles}${surPieges})`, 0.034, 700, '#ffffff', 0.06);
    ligne(`Temps de réaction moyen : ${msTxt(r.trMoyen)}`);
    ligne(`Meilleur : ${msTxt(r.trMeilleur)}`);
    ligne(`Main gauche : ${msTxt(r.trGauche)} · Main droite : ${msTxt(r.trDroite)}`);
    const erreurs = [`Manquées : ${r.manquees}`];
    if (r.type === 'cadre') erreurs.push(`Pièges touchés : ${r.pieges}`);
    if (r.type === 'mains') erreurs.push(`Mauvaise main : ${r.mauvaiseMain}`);
    ligne(erreurs.join(' · '));
    if (r.zoneLente !== null) ligne(`Zone la plus lente : ${mode.nomsZones[r.zoneLente]}`);
    if (r.adaptation) {
      const a = r.adaptation;
      ligne(
        a.tempsMoyen === null
          ? `Changements de couleur : ${a.changements}`
          : `Après un changement : ${virgule((a.tempsMoyen / 1000).toFixed(1))} s, ` +
              `${virgule(a.erreursMoyennes)} erreur(s) en moyenne`,
      );
    }
    y += px(0.015);
    if (prec && prec.trMoyen && r.trMoyen) {
      const dtr = r.trMoyen - prec.trMoyen;
      const dr = (r.reussite ?? 0) - (prec.reussite ?? 0);
      const trTxt = dtr === 0 ? 'même temps' : `${Math.abs(dtr)} ms plus ${dtr < 0 ? 'rapide' : 'lent'}`;
      const rTxt = dr === 0 ? 'même réussite' : `${dr > 0 ? '+' : '−'}${Math.abs(dr)} points de réussite`;
      ligne(`Depuis la dernière fois : ${trTxt}, ${rTxt}`, 0.026, 600, '#ffc83d');
    } else {
      ligne('Première partie à ce niveau : elle servira de point de départ.', 0.024, 400, '#c9cdf2');
    }
    if (deblocage) ligne(deblocage.texte, deblocage.nouveau ? 0.03 : 0.024, deblocage.nouveau ? 800 : 400, deblocage.nouveau ? '#7dff9a' : '#c9cdf2');

    // Colonne de droite : carte des zones, temps moyen dans chacune.
    // Grille (Serré) ou positions libres (carteZones, ex. le But).
    const carte = mode.carteZones;
    const cols = carte ? 7 : mode.colonnesZones;
    const rangs = carte ? 5 : Math.ceil(mode.nbZones / cols);
    const cote = px(carte ? 0.05 : mode.coteCarte ?? 0.08);
    const x0 = w - px(0.05) - cote * cols;
    const y0 = px(0.12);
    const caseZone = (z) =>
      carte
        ? [x0 + carte[z][0] * (cols - 1) * cote, y0 + carte[z][1] * (rangs - 1) * cote]
        : [x0 + (z % cols) * cote, y0 + Math.floor(z / cols) * cote];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `400 ${px(0.022)}px ${POLICE}`;
    ctx.fillStyle = '#c9cdf2';
    ctx.fillText('Temps par zone (ms)', x0 + (cote * cols) / 2, y0 - px(0.03));
    for (let z = 0; z < mode.nbZones; z++) {
      const [cx, cy] = caseZone(z);
      const lente = z === r.zoneLente;
      ctx.fillStyle = lente ? '#ffc83d' : '#3a4180';
      ctx.beginPath();
      ctx.roundRect(cx + 3, cy + 3, cote - 6, cote - 6, px(0.01));
      ctx.fill();
      ctx.fillStyle = lente ? '#171b36' : '#ffffff';
      ctx.font = `600 ${px(carte || mode.coteCarte ? 0.015 : 0.022)}px ${POLICE}`;
      ctx.fillText(r.zones[z] === null ? '—' : String(r.zones[z]), cx + cote / 2, cy + cote / 2);
    }
    if (r.zoneLente !== null) {
      ctx.font = `400 ${px(0.02)}px ${POLICE}`;
      ctx.fillStyle = '#c9cdf2';
      ctx.fillText('en jaune : la plus lente', x0 + (cote * cols) / 2, y0 + rangs * cote + px(0.025));
    }
    maj();
  }

  // ---------- Placement devant le joueur ----------
  const tete = new THREE.Vector3();
  const regard = new THREE.Vector3();
  function poseTete() {
    if (renderer.xr.isPresenting) {
      const cam = renderer.xr.getCamera();
      tete.setFromMatrixPosition(cam.matrixWorld);
      regard.set(0, 0, -1).transformDirection(cam.matrixWorld);
    } else {
      tete.set(0, 1.6, 0);
      regard.set(0, 0, -1);
    }
    regard.y = 0;
    if (regard.lengthSq() < 1e-6) regard.set(0, 0, -1);
    regard.normalize();
  }
  // place : { distance, sousLesYeux }, { distance, auSol } (décor posé au sol)
  // ou { autourDuJoueur } (décor centré sur la tête, tourné dans le sens du regard).
  function placerDevant(obj, place) {
    poseTete();
    if (place.autourDuJoueur) {
      obj.position.copy(tete);
      obj.lookAt(tete.x - regard.x, tete.y, tete.z - regard.z);
      return;
    }
    obj.position.copy(tete).addScaledVector(regard, place.distance);
    obj.position.y = place.auSol ? 0 : tete.y - place.sousLesYeux;
    obj.lookAt(tete.x, obj.position.y, tete.z);
  }

  // ---------- Mains ----------
  function creerMain(main) {
    const g = new THREE.Group();
    const peau = new THREE.MeshLambertMaterial({ color: TEINTE_MAIN[main] });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.085, 0.028), peau));
    const doigts = [
      [-0.03, 0.04],
      [-0.01, 0.05],
      [0.01, 0.048],
      [0.03, 0.038],
    ];
    // Chaque doigt pivote à sa base : il se referme quand on serre la gâchette.
    const pivots = [];
    for (const [x, long] of doigts) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.0425, 0);
      const d = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, long, 4, 10), peau);
      d.position.y = long / 2 + 0.006;
      pivot.add(d);
      g.add(pivot);
      pivots.push(pivot);
    }
    g.userData.fermer = (ferme) => pivots.forEach((p) => (p.rotation.x = ferme ? -1.5 : 0));
    // Pouce : vers la droite pour la main gauche, vers la gauche pour la droite
    // (vu de derrière, paume vers l'avant, comme sur l'aperçu).
    const cote = main === 'gauche' ? 1 : -1;
    const pouce = new THREE.Mesh(new THREE.CapsuleGeometry(0.0115, 0.038, 4, 10), peau);
    pouce.position.set(cote * 0.052, 0.0, 0);
    pouce.rotation.z = cote * -0.9;
    g.add(pouce);
    const poignet = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.035, 0.04),
      new THREE.MeshLambertMaterial({ color: 0x23284a }),
    );
    poignet.position.y = -0.062;
    g.add(poignet);
    g.position.copy(POINT_CONTACT);
    g.rotation.x = INCLINAISON_MAIN;
    return g;
  }

  const mains = [0, 1].map((i) => {
    const grip = renderer.xr.getController(i);
    scene.add(grip);
    const m = {
      grip,
      main: null,
      source: null,
      modele: null,
      prec: new THREE.Vector3(),
      axePrec: [new THREE.Vector3(), new THREE.Vector3()],
      aPrec: false,
      bloque: false, // déjà sur la cible quand elle s'est allumée
      survol: null, // bouton visé par le rayon (menus)
      ...creerRayon(grip),
    };
    grip.addEventListener('connected', (e) => {
      m.source = e.data;
      m.main = e.data.handedness === 'left' ? 'gauche' : 'droite';
      if (m.modele) grip.remove(m.modele);
      m.modele = creerMain(m.main);
      grip.add(m.modele);
      m.aPrec = false;
    });
    // Gâchette : choisir dans les menus (rayon), attraper en jeu (Bâtons).
    grip.addEventListener('selectstart', () => {
      m.modele?.userData.fermer(true);
      if (enMenu()) cliquer(m);
      else saisir(m);
    });
    grip.addEventListener('selectend', () => {
      m.modele?.userData.fermer(false);
      if (m.main) decor.lacher?.(m.main);
    });
    grip.addEventListener('disconnected', () => {
      if (m.modele) grip.remove(m.modele);
      m.modele = null;
      m.source = null;
      m.main = null;
    });
    return m;
  });

  // Menus : comme dans le Quest, un rayon part de la manette avec un point
  // blanc au bout ; on choisit avec la gâchette (Eric, 27 déc. 2026).
  function creerRayon(grip) {
    const rayon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0015, 0.0015, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }),
    );
    const point = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), plat(0xffffff));
    rayon.visible = point.visible = false;
    grip.add(rayon);
    scene.add(point);
    return { rayon, point };
  }
  const enMenu = () => etat === 'menu' || etat === 'resultats';
  const visee = new THREE.Raycaster();
  const origine = new THREE.Vector3();
  const direction = new THREE.Vector3();
  function viser(m) {
    m.grip.getWorldPosition(origine);
    direction.set(0, 0, -1).transformDirection(m.grip.matrixWorld);
    visee.set(origine, direction);
    const fonds = boutons.filter(estVisible).map((b) => b.userData.fond);
    const hit = visee.intersectObjects(fonds, false)[0];
    m.survol = hit ? hit.object.userData.bouton : null;
    m.rayon.scale.z = hit ? hit.distance : 1.5;
    m.point.visible = !!hit;
    if (hit) m.point.position.copy(hit.point);
  }
  function cliquer(m) {
    if (!m.survol || maintenant < pauseBoutonsJusqua) return;
    vibrer(m.main, 0.5, 30);
    action(m.survol.userData.action);
  }
  const pointMain = (main) => {
    const m = mains.find((x) => x.main === main && x.modele);
    return m ? m.grip.localToWorld(POINT_CONTACT.clone()) : null;
  };

  // La gâchette est serrée : si la main entoure le bâton qui tombe, il est attrapé.
  function saisir(m) {
    const c = partie?.cible;
    if (!mode.saisie || etat !== 'jeu' || !c || !m.main || !m.modele) return;
    const point = m.grip.localToWorld(POINT_CONTACT.clone());
    if (decor.saisit(point, c.zone)) toucherZone(c.zone, m.main, (maintenant - tDebut) / 1000);
  }

  function vibrer(main, force, duree) {
    const gp = mains.find((x) => x.main === main)?.source?.gamepad;
    try {
      gp?.hapticActuators?.[0]?.pulse(force, duree);
    } catch (e) {
      console.warn('Vibration impossible', e);
    }
  }

  // Distance du point p au segment [a, b], et position s (0 à 1) du point le plus proche.
  function distanceSegment(a, b, p) {
    const ab = b.clone().sub(a);
    const lon2 = ab.lengthSq();
    let s = 0;
    if (lon2 > 1e-12) s = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / lon2));
    return { d: a.clone().addScaledVector(ab, s).distanceTo(p), s };
  }

  // ---------- Déroulement ----------
  let etat = 'menu'; // menu | compte | jeu | resultats
  let partie = null;
  let idNiveau = mode.niveaux[0].id;
  let formes = false;
  let tDebut = 0; // ms : début du compte à rebours, puis de la partie
  let dernierChiffre = -1;
  let pauseBoutonsJusqua = 0;
  let maintenant = 0; // ms, temps du dernier rendu
  let tPrec = 0;
  let aPlacer = false;
  let images = 0;
  let chronoAffiche = '';

  function montrer(quoi) {
    menu.visible = quoi === 'menu';
    ecranResultats.visible = quoi === 'resultats';
    for (const d of decors) d.groupe.visible = d === decor && (quoi === 'compte' || quoi === 'jeu');
    pauseBoutonsJusqua = maintenant + 800;
  }

  function allerAuMenu() {
    etat = 'menu';
    partie = null;
    ecrireCompte('');
    decor.toutEteindre();
    decor.afficherConsigne(null, false);
    formes = stockage.lire().formes;
    dessinerMenu();
    placerDevant(menu, PLACE_MENU);
    montrer('menu');
  }

  function lancerCompte(id) {
    idNiveau = id;
    formes = stockage.lire().formes;
    partie = new Partie(trouverNiveau(mode.niveaux, id), mode);
    decor.toutEteindre();
    decor.afficherConsigne(partie.consigne, formes);
    placerDevant(decor.groupe, mode);
    etat = 'compte';
    tDebut = maintenant;
    dernierChiffre = -1;
    chronoAffiche = '';
    ecrireChronoSiChange(partie.n.duree);
    montrer('compte');
  }

  function terminer() {
    etat = 'resultats';
    ecrireCompte('');
    decor.toutEteindre();
    const r = partie.resultats();
    const avant = vitesseMaxOuverte(r.exercice, stockage.partiesDe(mode.id));
    stockage.enregistrerPartie(r);
    const parties = stockage.partiesDe(mode.id);
    const apres = vitesseMaxOuverte(r.exercice, parties);
    const suivant = niveauSuivant(mode.niveaux, idNiveau);
    let deblocage = null;
    if (apres > avant) deblocage = { nouveau: true, texte: `Vitesse ${apres} débloquée !` };
    else if (suivant && !partie.n.libre && !estOuvert(suivant, parties)) {
      deblocage = { nouveau: false, texte: `Il faut ${SEUIL_DEBLOCAGE} % de réussite pour débloquer la vitesse ${suivant.vitesse}.` };
    }
    dessinerResultats(r, stockage.partiePrecedente(mode.id, r.niveau), deblocage);
    boutonSuivante.visible = !!suivant && estOuvert(suivant, parties);
    placerDevant(ecranResultats, PLACE_MENU);
    montrer('resultats');
    surPartieTerminee(r);
  }

  function action(nom) {
    if (nom.startsWith('niveau:')) {
      const id = nom.slice('niveau:'.length);
      // Vitesse pas encore débloquée : petit son d'erreur, rien d'autre.
      if (!estOuvert(trouverNiveau(mode.niveaux, id), stockage.partiesDe(mode.id))) return sons.erreur();
      sons.bip();
      lancerCompte(id);
      return;
    }
    sons.bip();
    if (nom === 'rejouer') lancerCompte(idNiveau);
    else if (nom === 'suivante') lancerCompte(niveauSuivant(mode.niveaux, idNiveau)?.id ?? idNiveau);
    else if (nom === 'menu') allerAuMenu();
    else if (nom === 'mode') {
      const i = (listeModes.indexOf(mode) + 1) % listeModes.length;
      mode = listeModes[i];
      decor = decors[i];
      accrocherAuDecor();
      reglerApercu();
      allerAuMenu();
    } else if (nom === 'profil') {
      stockage.modifier((d) => {
        const i = d.profils.findIndex((p) => p.id === d.profilActif);
        d.profilActif = d.profils[(i + 1) % d.profils.length].id;
      });
      dessinerMenu();
    }
  }

  const formatChrono = (s) => {
    const r = Math.max(0, Math.ceil(s));
    return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
  };
  function ecrireChronoSiChange(reste) {
    const txt = formatChrono(reste);
    if (txt !== chronoAffiche) {
      chronoAffiche = txt;
      ecrireChrono(txt);
    }
  }

  const centreTemp = new THREE.Vector3();

  function traiter(evts) {
    for (const e of evts) {
      if (e.type === 'allume') {
        decor.allumer(e.cible.zone, e.cible.couleur, formes, e.cible, partie.n);
        // Une main déjà posée sur la cible ne compte pas : elle doit en sortir.
        decor.centreZone(e.cible.zone, centreTemp);
        for (const m of mains) m.bloque = m.aPrec && m.prec.distanceTo(centreTemp) < mode.rayonTouche;
      } else if (e.type === 'eteint') {
        decor.eteindre(e.zone, e);
        if (e.resultat === 'touchee') {
          sons.touche();
          vibrer(e.main, 0.8, 40);
        } else if (e.resultat === 'piege' || e.resultat === 'mauvaiseMain') {
          sons.erreur();
          vibrer(e.main, 0.4, 160);
        }
      } else if (e.type === 'consigne') {
        decor.afficherConsigne(e.consigne, formes);
        if (partie.n.sonChangement) sons.consigne();
      } else if (e.type === 'fin') {
        sons.fin();
        terminer();
      }
    }
  }

  // Une main touche une zone au temps t (secondes de partie).
  function toucherZone(zone, main, t) {
    if (etat !== 'jeu' || !partie) return;
    const e = partie.toucher(zone, main, t);
    if (e) traiter([e]);
  }

  function estVisible(o) {
    for (let x = o; x; x = x.parent) if (!x.visible) return false;
    return true;
  }

  function verifierMains(t) {
    for (const m of mains) {
      if (!m.main || !m.modele) continue;
      const cur = m.grip.localToWorld(POINT_CONTACT.clone());
      const axe = AXE_MAIN.map((v) => m.grip.localToWorld(v.clone()));
      if (!m.aPrec) {
        m.prec.copy(cur);
        m.axePrec.forEach((v, i) => v.copy(axe[i]));
        m.aPrec = true;
      }

      // Cible allumée : on teste tout le trajet de la main depuis l'image
      // précédente, pour ne pas rater un coup rapide qui traverse la cible.
      const c = partie?.cible;
      if (etat === 'jeu' && c && mode.mainEntiere && decor.centreA) {
        // On rejoue le mouvement de la main et de chaque balle en petits pas :
        // touchée si la balle passe à moins de rayonTouche de l'axe de la main.
        const balle = new THREE.Vector3();
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        for (const cb of [...partie.actives]) {
          for (let k = 1; k <= SOUS_PAS; k++) {
            const s = k / SOUS_PAS;
            const tk = tPrec + s * (t - tPrec);
            if (tk < cb.debut) continue;
            if (!decor.centreA(tk, balle, cb.id)) break;
            a.lerpVectors(m.axePrec[0], axe[0], s);
            b.lerpVectors(m.axePrec[1], axe[1], s);
            if (distanceSegment(a, b, balle).d < mode.rayonTouche) {
              toucherZone(cb.zone, m.main, tk);
              break;
            }
          }
        }
      } else if (etat === 'jeu' && c && !mode.saisie) {
        const centre = decor.centreA?.(t, new THREE.Vector3()) ?? decor.centreZone(c.zone, new THREE.Vector3());
        const dedans = cur.distanceTo(centre) < mode.rayonTouche;
        if (m.bloque && !dedans) m.bloque = false;
        if (!m.bloque) {
          // Cible qui bouge (Objets) : on suit la main par rapport à la cible,
          // de l'image précédente à celle-ci.
          const avant = decor.centreA?.(tPrec, new THREE.Vector3());
          const { d, s } = avant
            ? distanceSegment(m.prec.clone().sub(avant), cur.clone().sub(centre), new THREE.Vector3())
            : distanceSegment(m.prec, cur, centre);
          if (d < mode.rayonTouche) toucherZone(c.zone, m.main, tPrec + s * (t - tPrec));
        }
      }

      // Menus : le rayon remplace la main.
      const menuOuvert = enMenu();
      m.modele.visible = !menuOuvert;
      m.rayon.visible = menuOuvert;
      if (menuOuvert) viser(m);
      else {
        m.survol = null;
        m.point.visible = false;
      }

      // Bouton B ou Y : arrêter la partie et revenir au menu.
      const gp = m.source?.gamepad;
      if ((etat === 'jeu' || etat === 'compte') && gp?.buttons?.[5]?.pressed) allerAuMenu();

      m.prec.copy(cur);
      m.axePrec.forEach((v, i) => v.copy(axe[i]));
    }
    // Le bouton visé grossit un peu.
    for (const b of boutons) b.scale.setScalar(mains.some((m) => m.survol === b) ? 1.06 : 1);
  }

  function boucle(temps) {
    maintenant = temps;
    images++;

    // Au début d'une séance dans le casque, attendre que la tête soit suivie
    // avant de placer le menu devant le joueur.
    if (aPlacer && renderer.xr.isPresenting && images > 10) {
      aPlacer = false;
      allerAuMenu();
    }

    if (etat === 'compte') {
      const reste = DUREE_COMPTE - (maintenant - tDebut) / 1000;
      if (reste > 0) {
        const chiffre = Math.ceil(reste);
        if (chiffre !== dernierChiffre) {
          dernierChiffre = chiffre;
          ecrireCompte(String(chiffre));
          sons.bip();
        }
      } else {
        ecrireCompte('');
        sons.depart();
        etat = 'jeu';
        tDebut = maintenant;
        tPrec = 0;
      }
    }

    const t = (maintenant - tDebut) / 1000;
    if (renderer.xr.isPresenting) verifierMains(t);

    if (etat === 'jeu' && partie) {
      traiter(partie.mettreAJour(t));
      decor.animer?.(t, partie?.cible, partie?.n, pointMain);
      if (etat === 'jeu') ecrireChronoSiChange(partie.n.duree - t);
    }
    tPrec = t;

    renderer.render(scene, camera);
  }

  // ---------- Aperçu sur ordinateur ----------
  function redimensionner() {
    if (renderer.xr.isPresenting) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(redimensionner).observe(canvas);

  const rayon = new THREE.Raycaster();
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (renderer.xr.isPresenting) return;
    sons.activer();
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    rayon.setFromCamera(ndc, camera);
    const cibles = [...decor.cliquables, ...boutons.filter(estVisible).map((b) => b.userData.fond)];
    const hit = rayon.intersectObjects(cibles, false)[0];
    if (!hit) return;
    const main = e.button === 2 ? 'droite' : 'gauche';
    if (hit.object.userData.bouton) action(hit.object.userData.bouton.userData.action);
    else toucherZone(hit.object.userData.zone, main, (maintenant - tDebut) / 1000);
  });

  allerAuMenu();
  renderer.setAnimationLoop(boucle);

  // ---------- Entrée dans le casque ----------
  async function entrerVR() {
    sons.activer();
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor'],
    });
    session.addEventListener('end', () => {
      allerAuMenu();
      redimensionner();
      surSortieVR();
    });
    await renderer.xr.setSession(session);
    try {
      if (session.supportedFrameRates?.includes(90)) await session.updateTargetFrameRate(90);
    } catch (e) {
      console.warn('Fréquence 90 Hz refusée', e);
    }
    images = 0;
    aPlacer = true;
  }

  return {
    entrerVR,
    rafraichir: () => {
      if (etat === 'menu') allerAuMenu();
    },
    etat: () => etat,
    // Pour les vérifications automatiques : quelle main est où.
    _mains: () =>
      mains.map((m) => ({
        main: m.main,
        cote: m.source?.handedness ?? null,
        position: m.grip.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)),
      })),
    // Pour les vérifications automatiques : position et visibilité d'une zone.
    _zone: (z) => {
      const o = decor.cliquables[z];
      return { position: o.getWorldPosition(new THREE.Vector3()).toArray(), visible: o.visible };
    },
    // Pour les vérifications automatiques : la dernière cible terminée.
    _journal: () => partie?.journal ?? [],
    _actives: () =>
      (partie?.actives ?? []).map((c) => ({ ...c })),
    // Pour les vérifications automatiques : où est la cible (repère du monde).
    _cibleMonde: () =>
      partie?.cible ? { ...partie.cible, position: decor.centreZone(partie.cible.zone, new THREE.Vector3()).toArray() } : null,
    // Pour les vérifications automatiques sur ordinateur : où cliquer à l'écran.
    _ecran(quoi) {
      const obj =
        quoi === 'cible'
          ? decor.cliquables.find((o) => o.userData.zone === partie?.cible?.zone)
          : boutons.find((b) => b.userData.action === quoi && estVisible(b))?.userData.fond;
      if (!obj || (quoi === 'cible' && !partie?.cible)) return null;
      const v = obj.getWorldPosition(new THREE.Vector3()).project(camera);
      const r = canvas.getBoundingClientRect();
      return {
        x: r.left + ((v.x + 1) / 2) * r.width,
        y: r.top + ((1 - v.y) / 2) * r.height,
        cible: partie?.cible ?? null,
        consigne: partie?.consigne ?? null,
      };
    },
  };
}

export async function vrDisponible() {
  try {
    return !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr'));
  } catch {
    return false;
  }
}
