import type { WebGLRenderer } from 'three';

const SLOW = 45; // ms par image, soit 22 images par seconde
const FAST = 20;
const SAMPLE = 5; // images mesurées avant de décider
const MIN_SCALE = 0.3;

/**
 * Baisse la définition tant que l'affichage rame, par exemple sans accélération matérielle, et la rend quand il
 * redevient fluide. À appeler à chaque image. `lighten` allège la scène (true) ou la rétablit (false).
 */
export function adaptQuality(renderer: Pick<WebGLRenderer, 'getPixelRatio' | 'setPixelRatio'>, lighten: (light: boolean) => void): (now: number) => void {
  let scale = 1;
  let full = 1; // définition d'origine
  let last = 0;
  let times: number[] = [];
  let fluid = 0; // ms de fluidité d'affilée
  let patience = 1000; // ms, doublé à chaque remontée : une machine trop juste ne fait pas l'aller-retour sans arrêt
  document.addEventListener('visibilitychange', () => (last = 0)); // un onglet caché n'est pas un onglet lent
  return (now) => {
    if (last && !document.hidden) times.push(now - last);
    last = now;
    if (times.length < SAMPLE) return;
    const total = times.reduce((a, b) => a + b, 0);
    const median = times.sort((a, b) => a - b)[SAMPLE >> 1];
    times = [];
    fluid = median < FAST ? fluid + total : 0;
    if (scale < 1 && fluid > patience) {
      scale = 1;
      patience *= 2;
      renderer.setPixelRatio(full);
      lighten(false);
    } else if (median > SLOW && scale > MIN_SCALE) {
      if (scale === 1) {
        full = renderer.getPixelRatio();
        lighten(true);
      }
      // Le coût suit la surface : viser directement la bonne définition, sans descendre plus que de moitié d'un coup.
      scale = Math.max(MIN_SCALE, scale * Math.max(0.5, Math.sqrt(SLOW / 2 / median)));
      renderer.setPixelRatio(full * scale);
    }
  };
}
