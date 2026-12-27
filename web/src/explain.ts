import '@fontsource-variable/archivo/wdth.css';
import { describe } from './commands';
import { drawLearningCurve } from './learning';
import { startWingbeat } from './wingbeat';

const sliders = [...document.querySelectorAll<HTMLInputElement>('#commands input[type="range"]')];
const show = () => sliders.forEach((slider, i) => {
  const label = describe(i, Number(slider.value));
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
