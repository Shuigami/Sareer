import '@fontsource-variable/archivo/wdth.css';
import { HIGH, LOW } from './flight';
import { drawLearningCurve } from './learning';
import { startWingbeat } from './wingbeat';

const DEG = 180 / Math.PI;
const percent = (value: number, positive: string, negative: string) =>
  Math.abs(value) < 0.0005 ? 'neutre' : `${(Math.abs(value) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} % ${value > 0 ? positive : negative}`;
// Dans l'ordre des commandes de l'IA, voir flight.ts. Signes : voir piloted_targets dans training/gait.py.
const LABELS: ((value: number) => string)[] = [
  (v) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} battements/s`,
  (v) => `±${(v * DEG).toFixed(0)}°`,
  (v) => `${(v * DEG).toFixed(0)}°`,
  (v) => percent(v, 'vers la droite', 'vers la gauche'),
  (v) => percent(v, 'vers l\'avant', 'vers l\'arrière'),
  (v) => percent(v, 'vers la gauche', 'vers la droite'),
];

const sliders = [...document.querySelectorAll<HTMLInputElement>('#commands input[type="range"]')];
const show = () => sliders.forEach((slider, i) => {
  const label = LABELS[i](LOW[i] + ((Number(slider.value) + 1) / 2) * (HIGH[i] - LOW[i]));
  document.querySelector(`#${slider.id}-text`)!.textContent = label;
  slider.setAttribute('aria-valuetext', label);
});
sliders.forEach((slider) => slider.addEventListener('input', show));
show();
const play = document.querySelector<HTMLInputElement>('#play')!;
play.checked = !matchMedia('(prefers-reduced-motion: reduce)').matches;
document.querySelector('#neutral')!.addEventListener('click', () => sliders.forEach((slider) => {
  slider.value = '0';
  slider.dispatchEvent(new Event('input'));
}));

drawLearningCurve(document.querySelector('#curve')!, document.querySelector('#curve-text')!);
try {
  startWingbeat(document.querySelector('#wings')!, sliders, play);
} catch (error) {
  console.error(error);
  document.querySelector('#wings')!.textContent = 'La démonstration 3D demande WebGL, que ce navigateur ne propose pas.';
}
