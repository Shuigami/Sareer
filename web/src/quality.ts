import type { WebGLRenderer } from 'three';

const SLOW = 45; // ms par image, soit 22 images par seconde
const SAMPLE = 5; // images mesurées avant de décider
const MIN_SCALE = 0.3;

/**
 * Baisse la définition tant que l'affichage rame, par exemple sans accélération matérielle.
 * À appeler à chaque image. `lower` est appelé une fois, à la première baisse, pour alléger la scène.
 * shortcut: la qualité ne remonte jamais, à revoir si un ralentissement passager la dégrade trop souvent.
 */
export function adaptQuality(renderer: WebGLRenderer, lower: () => void): (now: number) => void {
  let scale = 1;
  let last = 0;
  let times: number[] = [];
  document.addEventListener('visibilitychange', () => (last = 0)); // un onglet caché n'est pas un onglet lent
  return (now) => {
    if (last && !document.hidden) times.push(now - last);
    last = now;
    if (times.length < SAMPLE) return;
    const median = times.sort((a, b) => a - b)[SAMPLE >> 1];
    times = [];
    if (median < SLOW || scale <= MIN_SCALE) return;
    if (scale === 1) lower();
    // Le coût suit la surface : viser directement la bonne définition, sans descendre plus que de moitié d'un coup.
    const previous = scale;
    scale = Math.max(MIN_SCALE, scale * Math.max(0.5, Math.sqrt(SLOW / 2 / median)));
    renderer.setPixelRatio((renderer.getPixelRatio() * scale) / previous);
  };
}
