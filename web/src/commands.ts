// Les 6 commandes de l'IA en mots, dans l'ordre de flight.ts, et leur affichage en direct pendant le vol.
import { HIGH, LOW, RECENT, type Flight } from './flight';

const DEG = 180 / Math.PI;
const percent = (value: number, positive: string, negative: string) =>
  Math.abs(value) < 0.005 ? 'neutre' : `${Math.round(Math.abs(value) * 100)} % ${value > 0 ? positive : negative}`;
// Signes : voir piloted_targets dans training/gait.py.
const LABELS: ((value: number) => string)[] = [
  (v) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} battements/s`,
  (v) => `±${(v * DEG).toFixed(0)}°`,
  (v) => `${(v * DEG).toFixed(0)}°`,
  (v) => percent(v, 'vers la droite', 'vers la gauche'),
  (v) => percent(v, 'vers l\'avant', 'vers l\'arrière'),
  (v) => percent(v, 'vers la gauche', 'vers la droite'),
];

/** `action` : sortie de l'IA, de -1 à 1. */
export const describe = (i: number, action: number) => LABELS[i](LOW[i] + ((action + 1) / 2) * (HIGH[i] - LOW[i]));

const NAMES = ['Fréquence', 'Amplitude', 'Angle des ailes', 'Roulis', 'Tangage', 'Lacet'];
// Demi-hauteur des courbes, en part de la plage. Les trois dernières restent près du neutre : agrandies, et bornées au cadre.
const SCALES = [1.1, 1.1, 1.1, 0.4, 0.4, 0.4];
const LEANS = ['vers l\'avant', 'vers l\'avant droit', 'vers la droite', 'vers l\'arrière droit',
  'vers l\'arrière', 'vers l\'arrière gauche', 'vers la gauche', 'vers l\'avant gauche'];

const BEAT = 5; // décisions par battement environ : les commandes tremblent à chaque battement, la courbe en est la moyenne
const MARK_GAP = 25; // décisions, soit 0,5 s
const SHOWN = 25; // décisions, soit 0,5 s, pour les valeurs écrites

const mean = (rows: number[][], i: number) => rows.reduce((sum, row) => sum + row[i], 0) / rows.length;

/** Inclinaison moyenne du corps, en mots. */
export function describeLean(recent: number[][]): string {
  const last = recent.slice(-SHOWN);
  const [forward, right] = [mean(last, 6), mean(last, 7)];
  const degrees = Math.round(Math.asin(Math.min(1, Math.hypot(forward, right))) * DEG);
  if (degrees < 1) return 'L\'engin est à plat.';
  return `L'engin penche de ${degrees}° ${LEANS[(Math.round(Math.atan2(right, forward) / (Math.PI / 4)) + 8) % 8]}.`;
}

export function showCommands(list: HTMLElement, lean: HTMLElement) {
  const rows = NAMES.map((name, i) => {
    const row = document.createElement('li');
    row.innerHTML = `<span>${name}</span><strong></strong><svg viewBox="0 ${-SCALES[i]} ${RECENT} ${2 * SCALES[i]}" preserveAspectRatio="none" aria-hidden="true">
      <path class="neutral" d="M0 0H${RECENT}"/><path class="change"/><polyline/></svg>`;
    list.append(row);
    return { value: row.querySelector('strong')!, change: row.querySelector('.change')!, line: row.querySelector('polyline')! };
  });
  let changes: number[] = []; // décisions où le vent a changé
  let drawn: number[] | undefined;
  return {
    draw({ recent, decisions }: Flight) {
      const newest = recent.at(-1);
      if (!newest || newest === drawn) return;
      drawn = newest;
      changes = changes.filter((at) => decisions - at < RECENT);
      const marks = changes.map((at) => `M${RECENT - decisions + at} -1.1V1.1`).join('');
      rows.forEach(({ value, change, line }, i) => {
        value.textContent = describe(i, mean(recent.slice(-SHOWN), i));
        const up = i === 5 ? 1 : -1; // vers le haut : plus, à droite ou vers l'avant
        const edge = 0.93 * SCALES[i];
        let points = '';
        for (let k = BEAT; k <= recent.length; k++) points += `${RECENT - recent.length + k},${Math.max(-edge, Math.min(edge, up * mean(recent.slice(k - BEAT, k), i))).toFixed(3)} `;
        line.setAttribute('points', points);
        change.setAttribute('d', marks);
      });
      lean.textContent = describeLean(recent);
    },
    /** Repère sur les courbes le moment où le vent change, au plus une fois par demi-seconde de vol. */
    mark({ decisions }: Flight) {
      if (decisions - (changes.at(-1) ?? -Infinity) >= MARK_GAP) changes.push(decisions);
    },
    clearMarks: () => (changes = []),
  };
}
