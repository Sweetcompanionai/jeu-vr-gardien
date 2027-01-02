// Couleurs, formes et petits outils 3D partagés par le moteur et les modes.

import * as THREE from '../../vendor/three.module.min.js?v=2d84844';

export { THREE };

export const TEINTES = { bleu: 0x4da3ff, jaune: 0xffc83d, rouge: 0xff6b5b, blanc: 0xf4f6ff };
export const TEINTE_MAIN = { gauche: 0x4da3ff, droite: 0xff6b5b };
export const ETEINTE = 0x5c63a6;
export const CADRE_NEUTRE = 0x3a4180;
export const SOMBRE = 0x12152b;
export const FOND = 0x171b36;
export const POLICE = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// Forme ajoutée à chaque couleur (option daltonisme).
export const FORME_DE = { bleu: 'cercle', jaune: 'triangle', rouge: 'carre', blanc: 'losange' };

export const plat = (couleur, opts = {}) => new THREE.MeshBasicMaterial({ color: couleur, ...opts });

export function rectArrondi(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return new THREE.ShapeGeometry(s, 6);
}

function geometrieForme(nom, taille) {
  if (nom === 'cercle') return new THREE.CircleGeometry(taille / 2, 32);
  if (nom === 'carre') return new THREE.PlaneGeometry(taille * 0.85, taille * 0.85);
  if (nom === 'losange') {
    const g = new THREE.PlaneGeometry(taille * 0.75, taille * 0.75);
    g.rotateZ(Math.PI / 4);
    return g;
  }
  const s = new THREE.Shape();
  s.moveTo(0, taille * 0.55);
  s.lineTo(taille * 0.55, -taille * 0.4);
  s.lineTo(-taille * 0.55, -taille * 0.4);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

// Géométries des formes, 7 cm de large (mettre à l'échelle au besoin).
export const FORMES = Object.fromEntries(
  ['cercle', 'carre', 'losange', 'triangle'].map((n) => [n, geometrieForme(n, 0.07)]),
);

// Panneau de texte dessiné sur une toile 2D. ppm : pixels par mètre.
export function panneauTexte(w, h, ppm = 1400) {
  const toile = document.createElement('canvas');
  toile.width = Math.round(w * ppm);
  toile.height = Math.round(h * ppm);
  const ctx = toile.getContext('2d');
  const tex = new THREE.CanvasTexture(toile);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  );
  return {
    mesh,
    ctx,
    w: toile.width,
    h: toile.height,
    px: (m) => m * ppm,
    maj: () => (tex.needsUpdate = true),
  };
}

// Coupe un texte en lignes qui tiennent dans largeurMax pixels.
export function lignes(ctx, texte, largeurMax) {
  const res = [];
  let ligne = '';
  for (const mot of texte.split(' ')) {
    const essai = ligne ? `${ligne} ${mot}` : mot;
    if (ctx.measureText(essai).width > largeurMax && ligne) {
      res.push(ligne);
      ligne = mot;
    } else ligne = essai;
  }
  if (ligne) res.push(ligne);
  return res;
}
