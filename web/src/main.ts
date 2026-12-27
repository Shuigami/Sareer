import loadMujoco from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import modelXml from '../../models/ornithopter.xml?raw';
import policyUrl from '../../models/hover_policy.onnx?url';
import { createBody, createWing } from './craft';
import { Flight, LIMITS, randomStart } from './flight';
import { loadPolicy } from './policy';

const SAND = 0xd9a066;
const SKY = 0xf0d3a8;
const WING_CHORD = 0.06; // m, corde maximale du contour, voir docs/physics.md

async function main() {
  const [mujoco, policy] = await Promise.all([
    loadMujoco({ locateFile: () => wasmUrl }),
    fetch(policyUrl).then(async (response) => {
      if (!response.ok) throw new Error(`pilote introuvable (${response.status})`);
      return loadPolicy(new Uint8Array(await response.arrayBuffer()), { wasm: ortWasmUrl });
    }),
  ]);
  const model = mujoco.MjModel.from_xml_string(modelXml);
  let flight = new Flight(mujoco, model, policy, randomStart());
  const dt: number = model.opt.timestep;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  const view = document.querySelector('#view')!;
  view.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 3, 9);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
  camera.up.set(0, 0, 1); // MuJoCo : z vers le haut
  camera.position.set(1.35, 0.95, 0.45);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minDistance = 0.4;
  controls.maxDistance = 4;
  controls.maxPolarAngle = Math.PI * 0.6;

  // Ciel, horizon et sable en dégradé : éclairage ambiant et reflets du vitrage.
  const dome = new THREE.SphereGeometry(10, 32, 32);
  const [zenith, horizon, sand] = [new THREE.Color(0xa9bccb), new THREE.Color(0xfff0d6), new THREE.Color(SAND).multiplyScalar(0.7)];
  const heights = dome.getAttribute('position');
  dome.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: heights.count }, (_, i) => {
    const z = heights.getZ(i) / 10;
    return (z > 0 ? horizon.clone().lerp(zenith, Math.sqrt(z)) : sand).toArray();
  }).flat(), 3));
  const skyScene = new THREE.Scene().add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const environment = new THREE.PMREMGenerator(renderer);
  scene.environment = environment.fromScene(skyScene, 0.01).texture;
  environment.dispose();
  const sun = new THREE.DirectionalLight(0xffecd0, 2.6);
  sun.position.set(0.8, 1.4, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.002;
  Object.assign(sun.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, far: 5 });
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: SAND, roughness: 1, envMapIntensity: 0.45 }));
  ground.position.z = -0.4;
  ground.receiveShadow = true;
  scene.add(ground);

  // Chaque geom physique porte son habillage et, au choix, l'ellipsoïde réellement simulé.
  const sphere = new THREE.SphereGeometry(1, 48, 24);
  const physicsMaterial = new THREE.MeshBasicMaterial({ color: 0x0b4f8a, wireframe: true, transparent: true, opacity: 0.25 });
  const vec3 = (array: Float64Array, i: number) => [array[3 * i], array[3 * i + 1], array[3 * i + 2]] as [number, number, number];
  const shapes: THREE.Mesh[] = [];
  // Geom 0 : le corps. Puis 5 tranches par aile, dans l'ordre des bodies 2 à 9 ; celle du milieu porte l'habillage.
  const SLICES = 5;
  const nodes = Array.from({ length: model.ngeom as number }, (_, i) => {
    const size = vec3(model.geom_size, i);
    const node = i === 0
      ? createBody(Array.from({ length: model.nbody - 2 }, (_, w) => vec3(model.body_pos, w + 2)))
      : (i - 1) % SLICES === 2
        ? createWing(SLICES * 2 * size[1], WING_CHORD, model.geom_pos[3 * i + 1] > 0 ? 1 : -1)
        : new THREE.Group();
    const shape = new THREE.Mesh(sphere, physicsMaterial);
    shape.scale.set(...size);
    shapes.push(shape);
    node.add(shape);
    node.matrixAutoUpdate = false;
    scene.add(node);
    return node;
  });
  const drawModel = () => {
    const { geom_xpos: p, geom_xmat: m } = flight.data;
    nodes.forEach((node, i) => {
      const [j, k] = [3 * i, 9 * i];
      node.matrix.set(
        m[k], m[k + 1], m[k + 2], p[j],
        m[k + 3], m[k + 4], m[k + 5], p[j + 1],
        m[k + 6], m[k + 7], m[k + 8], p[j + 2],
        0, 0, 0, 1,
      );
    });
  };
  const showPhysics = document.querySelector<HTMLInputElement>('#physics')!;
  const updateShapes = () => shapes.forEach((shape) => (shape.visible = showPhysics.checked));
  showPhysics.addEventListener('change', updateShapes);
  updateShapes();

  const speed = document.querySelector<HTMLSelectElement>('#speed')!;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) speed.value = '0';
  const restart = document.querySelector<HTMLButtonElement>('#restart')!;
  let restartAsked = false;
  restart.addEventListener('click', () => (restartAsked = true));
  restart.disabled = false;

  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(view.clientWidth, view.clientHeight);
    camera.aspect = view.clientWidth / view.clientHeight;
    // Au moins 40° de champ horizontal, pour garder l'envergure visible en portrait.
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 9) / Math.min(1, camera.aspect)));
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const [timeText, heldText, windText, status] = ['#time', '#held', '#wind', '#status'].map((id) => document.querySelector(id)!);
  const seconds = (value: number) => `${value.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  const setText = (element: Element, text: string) => {
    if (element.textContent !== text) element.textContent = text;
  };
  const drawHud = () => {
    const { time } = flight.data;
    // Comme à l'examen, les premières secondes servent à rattraper le départ et ne comptent pas.
    const held = Math.max(0, time - Math.max(flight.lastMiss, LIMITS.RECOVERY));
    setText(timeText, seconds(time));
    setText(heldText, seconds(held));
    const wind = Math.hypot(model.opt.wind[0], model.opt.wind[1]);
    setText(windText, `${wind.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m/s`);
    setText(status, flight.lost ? 'Engin perdu.' : held >= LIMITS.HOLD ? `Objectif atteint : ${LIMITS.HOLD} s sur place.` : '');
  };

  let last = performance.now();
  let pending = 0;
  const frame = async (now: number) => {
    if (restartAsked) {
      restartAsked = false;
      flight.data.delete();
      flight = new Flight(mujoco, model, policy, randomStart());
      pending = 0;
    }
    // Plafond à 50 ms : après un onglet en arrière-plan, on ne rattrape pas le retard.
    pending += (Math.min(Math.max(now - last, 0), 50) / 1000) * Number(speed.value);
    last = now;
    for (; pending >= dt; pending -= dt) if (!flight.lost) await flight.step();
    drawModel();
    drawHud();
    controls.update();
    renderer.render(scene, camera);
  };
  let busy = false; // une image attend les décisions du pilote : ne pas en commencer une autre
  renderer.setAnimationLoop((now) => {
    if (busy) return;
    busy = true;
    frame(now).then(() => (busy = false), (error) => {
      renderer.setAnimationLoop(null);
      showError(error);
    });
  });
}

function showError(error: unknown) {
  console.error(error);
  document.querySelector('#error')!.textContent = `Impossible de lancer la simulation : ${error instanceof Error ? error.message : error}`;
}

main().catch(showError);
