// Petits sons fabriqués sur place (aucun fichier à charger).

let ctx = null;

// À appeler lors d'un clic : les navigateurs exigent un geste pour le son.
export function activer() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
}

function note(freq, debut, duree, { type = 'sine', volume = 0.25, glisse = null } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + debut;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (glisse) osc.frequency.exponentialRampToValueAtTime(glisse, t + duree);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duree);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duree + 0.02);
}

export const touche = () => note(880, 0, 0.09, { glisse: 1500, volume: 0.3 });
export const erreur = () => note(170, 0, 0.18, { type: 'square', volume: 0.12 });
export const consigne = () => {
  note(660, 0, 0.1);
  note(990, 0.1, 0.14);
};
export const bip = () => note(520, 0, 0.12, { volume: 0.2 });
export const depart = () => note(1040, 0, 0.25, { volume: 0.25 });
export const fin = () => {
  note(784, 0, 0.15);
  note(659, 0.15, 0.15);
  note(523, 0.3, 0.3);
};
