import loadMujoco from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import '@fontsource-variable/archivo/wdth.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import modelXml from '../../models/ornithopter.xml?raw';
import policyUrl from '../../models/hover_policy.onnx?url';
import { showCommands } from './commands';
import { createBody, createWing } from './craft';
import { createDust, createFog, createGround, createSky, GROUND } from './desert';
import { Flight, LIMITS, randomStart } from './flight';
import { loadPolicy } from './policy';
import { adaptQuality } from './quality';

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
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'Ornithoptère à huit ailes battantes, en vol au-dessus des dunes');
  view.prepend(renderer.domElement); // sous le titre
  const scene = new THREE.Scene();
  scene.fog = createFog();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 150);
  camera.up.set(0, 0, 1); // MuJoCo : z vers le haut
  camera.position.set(1.95, 1.2, 0.3);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.z = -0.13;
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 0.6;
  controls.maxDistance = 3.4; // avant les premières dunes
  controls.maxPolarAngle = Math.PI * 0.53; // reste au-dessus du sable

  const environment = new THREE.PMREMGenerator(renderer);
  scene.environment = environment.fromScene(new THREE.Scene().add(createSky()), 0.01).texture;
  environment.dispose();
  const dust = createDust();
  const ground = createGround(renderer.capabilities.getMaxAnisotropy());
  scene.add(createSky(), ground, dust.lines);

  // Soleil bas et de côté : il creuse les rides et étire l'ombre sur le sable.
  const sun = new THREE.DirectionalLight(0xffe2b8, 3.4);
  const toSun = new THREE.Vector3(0.1, 1.1, 1.15).normalize();
  sun.target.position.copy(toSun).multiplyScalar(GROUND / toSun.z / 2); // entre l'engin et son ombre
  sun.position.copy(sun.target.position).addScaledVector(toSun, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.002;
  sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, far: 6 });
  scene.add(sun, sun.target);
  const watchQuality = adaptQuality(renderer, () => {
    document.querySelector('#notice')!.textContent =
      'Affichage allégé, car ton navigateur peine. Vérifie que l\'accélération graphique y est activée.';
    ground.material.normalMap!.anisotropy = 1;
    ground.material.normalMap!.needsUpdate = true;
    sun.shadow.mapSize.set(512, 512);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  });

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

  const speed = document.querySelector<HTMLFormElement>('.controls')!.elements.namedItem('speed') as RadioNodeList;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) speed.value = '0';
  const restart = document.querySelector<HTMLButtonElement>('#restart')!;
  let restartAsked = false;
  restart.addEventListener('click', () => (restartAsked = true));
  restart.disabled = false;

  // Vent réglable en plein vol : MuJoCo le relit à chaque pas. 0° : de face ; vers la droite du curseur : de la droite.
  const [windSpeed, windFrom] = ['#wind-speed', '#wind-from'].map((id) => document.querySelector<HTMLInputElement>(id)!);
  const [windSpeedText, windFromText] = ['#wind-speed-text', '#wind-from-text'].map((id) => document.querySelector(id)!);
  const SIDES = ['de face', 'de face à droite', 'de droite', 'de dos à droite', 'de dos', 'de dos à gauche', 'de gauche', 'de face à gauche'];
  // Boussole vue de dessus, l'avant de l'engin en haut : le point est là d'où vient le vent, 30 unités par m/s.
  const dial = document.querySelector<SVGSVGElement>('#dial')!;
  const [knob, gust] = ['.knob', '.gust'].map((name) => dial.querySelector(name)!);
  const RING = 30;
  const drawWind = () => {
    const force = Number(windSpeed.value) * RING;
    knob.setAttribute('cy', String(-force));
    gust.setAttribute('d', `M-7 ${-force}H7L0 0Z`);
    for (const part of [knob, gust]) part.setAttribute('transform', `rotate(${windFrom.value})`);
    windSpeedText.textContent = `${Number(windSpeed.value).toLocaleString('fr-FR', { minimumFractionDigits: 1 })} m/s`;
    windFromText.textContent = SIDES[(Math.round(Number(windFrom.value) / 45) + 8) % 8];
    windSpeed.setAttribute('aria-valuetext', windSpeedText.textContent);
    windFrom.setAttribute('aria-valuetext', windFromText.textContent!);
  };
  const applyWind = () => {
    const from = -THREE.MathUtils.degToRad(Number(windFrom.value)); // l'engin vise +x, sa gauche est +y
    model.opt.wind[0] = -Number(windSpeed.value) * Math.cos(from);
    model.opt.wind[1] = -Number(windSpeed.value) * Math.sin(from);
    drawWind();
  };
  const showFlightWind = () => {
    const [x, y] = model.opt.wind;
    windSpeed.value = String(Math.hypot(x, y));
    windFrom.value = String(-THREE.MathUtils.radToDeg(Math.atan2(-y, -x)));
    drawWind();
  };
  const commands = showCommands(document.querySelector('#commands')!, document.querySelector('#lean')!);
  let windChangedAt = -Infinity;
  let windChosen = false; // un vent choisi à la main est gardé au vol suivant
  for (const input of [windSpeed, windFrom]) {
    input.addEventListener('input', () => {
      windChosen = true;
      if (performance.now() - windChangedAt > 1000) commands.mark(flight); // un seul repère par geste
      windChangedAt = performance.now();
      applyWind();
    });
    input.disabled = false;
  }
  const dragWind = (event: PointerEvent) => {
    const box = dial.getBoundingClientRect();
    const [x, y] = [(event.clientX - box.left) / box.width - 0.5, (event.clientY - box.top) / box.height - 0.5];
    windSpeed.value = String((Math.hypot(x, y) * 200) / RING);
    if (Number(windSpeed.value) > 0) windFrom.value = String(THREE.MathUtils.radToDeg(Math.atan2(x, -y)));
    windSpeed.dispatchEvent(new Event('input'));
  };
  dial.addEventListener('pointerdown', (event) => {
    dial.setPointerCapture(event.pointerId);
    dragWind(event);
  });
  dial.addEventListener('pointermove', (event) => {
    if (dial.hasPointerCapture(event.pointerId)) dragWind(event);
  });
  showFlightWind();

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const panel = document.querySelector<HTMLElement>('#panel')!;
  const header = document.querySelector<HTMLElement>('header')!;
  const compact = matchMedia('(max-width: 48rem), (max-height: 30rem)');
  const ai = document.querySelector<HTMLElement>('.ai')!;
  document.querySelector<HTMLInputElement>('#show-ai')!.checked = !compact.matches;
  const resize = () => {
    const [width, height] = [view.clientWidth, view.clientHeight];
    renderer.setSize(width, height);
    // Grand écran : l'engin se décale pour laisser la place aux commandes de l'IA.
    // Petit écran : l'engin est centré dans la place laissée par les instruments, en bas ou à droite, et par le titre.
    const aside = panel.offsetWidth < width;
    const top = compact.matches && !aside ? header.offsetTop + header.offsetHeight : 0;
    const freeWidth = !compact.matches ? width - ai.offsetWidth : aside ? width - panel.offsetWidth : width;
    const freeHeight = compact.matches && !aside ? Math.max(120, height - top - panel.offsetHeight) : height;
    camera.aspect = width / height;
    // Champ de 30°, élargi en portrait pour garder l'envergure visible.
    const tan = Math.tan(Math.PI / 12) / Math.min(1, freeWidth / freeHeight / 1.15);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan((tan * height) / freeHeight));
    camera.setViewOffset(width, height, (width - freeWidth) / 2, (height - freeHeight) / 2 - top, width, height);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera); // changer la taille efface le canvas : sans ça, une image vide s'affiche
  };
  const watchSize = new ResizeObserver(resize);
  watchSize.observe(view);
  watchSize.observe(panel);
  resize();

  const goal = document.querySelector<HTMLProgressElement>('#goal')!;
  goal.max = LIMITS.HOLD;
  const [heldText, status] = ['#held', '#status'].map((id) => document.querySelector(id)!);
  const seconds = (value: number) => `${value.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  const setText = (element: Element, text: string) => {
    if (element.textContent !== text) element.textContent = text;
  };
  const drawHud = () => {
    const { time } = flight.data;
    // Comme à l'examen, les premières secondes servent à rattraper le départ et ne comptent pas.
    const held = Math.max(0, time - Math.max(flight.lastMiss, LIMITS.RECOVERY));
    setText(heldText, seconds(held));
    goal.value = held;
    setText(status, flight.lost ? 'Engin perdu. Recommence pour lancer un autre vol.'
      : held >= LIMITS.HOLD ? 'Objectif atteint, l\'IA tient toujours.'
        : Number(windSpeed.value) > LIMITS.MAX_SIDE_WIND ? 'Vent plus fort qu\'à l\'entraînement.'
          : time < LIMITS.RECOVERY ? 'L\'IA rattrape son départ.' : `Objectif : ${LIMITS.HOLD} s sans dériver.`);
  };

  let last = performance.now();
  let pending = 0;
  const frame = async (now: number) => {
    watchQuality(now);
    if (restartAsked) {
      restartAsked = false;
      flight.data.delete();
      flight = new Flight(mujoco, model, policy, randomStart());
      pending = 0;
      commands.clearMark();
      if (windChosen) applyWind();
      else showFlightWind();
    }
    // Plafond à 100 ms : après un onglet en arrière-plan, on ne rattrape pas le retard.
    const elapsed = (Math.min(Math.max(now - last, 0), 100) / 1000) * Number(speed.value);
    pending += elapsed;
    last = now;
    for (; pending >= dt; pending -= dt) if (!flight.lost) await flight.step();
    dust.update(model.opt.wind, elapsed);
    drawModel();
    drawHud();
    commands.draw(flight);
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
  document.querySelector('#status')!.textContent = '';
  document.querySelector('#error')!.textContent = `Impossible de lancer la simulation : ${error instanceof Error ? error.message : error}`;
}

main().catch(showError);
