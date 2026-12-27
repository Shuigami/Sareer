// Démonstration des 6 commandes : le vrai battement (gait.ts) sur le vrai modèle 3D, sans physique.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import modelXml from '../../models/ornithopter.xml?raw';
import { createBody, createWing } from './craft';
import { createSky } from './desert';
import { HIGH, LOW } from './flight';
import { pilotedTargets } from './gait';
import { adaptQuality } from './quality';

const SLOWDOWN = 20;
const SPAN = 0.45; // m, voir docs/physics.md
const CHORD = 0.06;
const DOTS = 40; // par battement et par aile

export function startWingbeat(view: HTMLElement, sliders: HTMLInputElement[], play: HTMLInputElement): void {
  const xml = new DOMParser().parseFromString(modelXml, 'text/xml');
  const numbers = (element: Element, name: string) => element.getAttribute(name)!.split(' ').map(Number) as [number, number, number];
  const wings = [...xml.querySelectorAll('body[name^="wing"]')].map((body) => {
    const position = new THREE.Vector3(...numbers(body, 'pos'));
    const side = position.y > 0 ? 1 : -1;
    const [stroke, pitch] = [...body.querySelectorAll('joint')].map((joint) => new THREE.Vector3(...numbers(joint, 'axis')));
    const blade = createWing(SPAN, CHORD, side);
    blade.position.y = (side * SPAN) / 2;
    const shoulder = new THREE.Group().add(blade);
    shoulder.position.copy(position);
    return { shoulder, side, stroke, pitch };
  });

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'Ornithoptère dont les ailes battent selon les réglages, au ralenti');
  view.append(renderer.domElement);
  const scene = new THREE.Scene();
  const environment = new THREE.PMREMGenerator(renderer);
  scene.environment = environment.fromScene(new THREE.Scene().add(createSky()), 0.01).texture;
  environment.dispose();
  scene.environmentIntensity = 2; // le fond sombre avale l'engin sinon
  const sun = new THREE.DirectionalLight(0xffe2b8, 5);
  sun.position.set(1, 1, 2);
  scene.add(sun, createBody(wings.map(({ shoulder }) => shoulder.position.toArray())), ...wings.map(({ shoulder }) => shoulder));
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
  camera.up.set(0, 0, 1);
  camera.position.set(1.35, 0.75, 1.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableZoom = false; // la molette doit faire défiler la page

  // Trajet du bout des ailes, un point à intervalles de temps égaux : espacés, l'aile va vite.
  const dots = new THREE.BufferAttribute(new Float32Array(3 * DOTS * wings.length), 3);
  const dotStyle = new THREE.PointsMaterial({ color: 0xf0c98f, sizeAttenuation: false });
  scene.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', dots), dotStyle));

  let phase = 0;
  const commands = () => sliders.map((slider, i) => LOW[i] + ((Number(slider.value) + 1) / 2) * (HIGH[i] - LOW[i]));
  const targets = (at: number) => {
    const [, amplitude, angle, roll, pitch, yaw] = commands();
    return pilotedTargets(at, amplitude, angle, roll, pitch, yaw);
  };
  const turn = new THREE.Quaternion();
  const pose = () => {
    const angles = targets(phase);
    wings.forEach(({ shoulder, stroke, pitch }, i) => {
      shoulder.quaternion.setFromAxisAngle(stroke, angles[2 * i]).multiply(turn.setFromAxisAngle(pitch, angles[2 * i + 1]));
    });
  };
  const tip = new THREE.Vector3();
  const trace = () => {
    for (let k = 0; k < DOTS; k++) {
      const at = (2 * Math.PI * (k + 0.5)) / DOTS;
      const angles = targets(at);
      wings.forEach(({ shoulder, side, stroke }, i) => {
        tip.set(0, side * (SPAN + 0.02), 0).applyAxisAngle(stroke, angles[2 * i]).add(shoulder.position);
        // L'aller vers l'avant est dessiné au-dessus du retour, sinon les points se confondent.
        const forward = Math.cos(at) * (i < 4 ? 1 : -1) > 0;
        dots.setXYZ(i * DOTS + k, tip.x, tip.y, tip.z + (forward ? 0.012 : -0.012));
      });
    }
    dots.needsUpdate = true;
  };

  const render = () => {
    pose();
    controls.update();
    renderer.render(scene, camera);
  };
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const watchQuality = adaptQuality(renderer, () => {});
  let last = 0;
  let visible = false;
  const frame = (now: number) => {
    if (play.checked) phase = (phase + (2 * Math.PI * commands()[0] * Math.min(now - last, 50)) / 1000 / SLOWDOWN) % (2 * Math.PI);
    last = now;
    watchQuality(now);
    render();
  };
  sliders.forEach((slider) => slider.addEventListener('input', trace));
  trace();
  new ResizeObserver(() => {
    renderer.setSize(view.clientWidth, view.clientHeight);
    camera.aspect = view.clientWidth / view.clientHeight;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 12) / Math.min(1, camera.aspect / 1.25)));
    camera.updateProjectionMatrix();
    dotStyle.size = view.clientWidth < 500 ? 2 : 4; // sinon les points se touchent sur mobile
    render();
  }).observe(view);
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === visible) return;
    visible = entry.isIntersecting;
    renderer.setAnimationLoop(visible ? frame : null); // rien à calculer hors de l'écran
  }).observe(view);
}
