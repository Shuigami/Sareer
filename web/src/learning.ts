// Courbe d'apprentissage des trois entraînements. Données : training/runs/seed*/progress.csv, allégées.
import seeds from './learning_curve.json';

const [WIDTH, HEIGHT, LEFT, RIGHT, TOP, BOTTOM] = [720, 340, 48, 16, 16, 44];
const HOURS = 3e6 * 0.02 / 3600; // 3 millions de décisions de 20 ms
const x = (hours: number) => LEFT + (hours / HOURS) * (WIDTH - LEFT - RIGHT);
const y = (score: number) => HEIGHT - BOTTOM - (score / 100) * (HEIGHT - TOP - BOTTOM);
const format = (value: number, digits: number) =>
  value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function drawLearningCurve(figure: HTMLElement, readout: HTMLElement): void {
  const text = (px: number, py: number, content: string, anchor = 'middle') => `<text x="${px}" y="${py}" text-anchor="${anchor}">${content}</text>`;
  figure.innerHTML = `
    <svg viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Note moyenne des trois entraînements : environ 15 % au départ, 80 % après deux heures et demie de vol simulé, puis un plateau vers 88 %.">
      ${[0, 25, 50, 75, 100].map((v) => `<line class="grid" x1="${LEFT}" x2="${WIDTH - RIGHT}" y1="${y(v)}" y2="${y(v)}"/>${text(LEFT - 8, y(v) + 5, `${v}`, 'end')}`).join('')}
      ${[0, 4, 8, 12, 16].map((h) => text(x(h), HEIGHT - BOTTOM + 20, `${h} h`)).join('')}
      ${seeds.map((points) => `<polyline class="run" points="${points.map(([h, score]) => `${x(h).toFixed(1)},${y(score).toFixed(1)}`).join(' ')}"/>`).join('')}
      <line class="cursor" y1="${TOP}" y2="${HEIGHT - BOTTOM}" visibility="hidden"/>
    </svg>`;
  const svg = figure.querySelector('svg')!;
  const cursor = svg.querySelector('.cursor')!;
  const idle = readout.textContent;
  svg.addEventListener('pointermove', (event) => {
    const box = svg.getBoundingClientRect();
    const hours = (((event.clientX - box.left) / box.width) * WIDTH - LEFT) / (WIDTH - LEFT - RIGHT) * HOURS;
    const near = seeds.map((points) => points.reduce((a, b) => (Math.abs(b[0] - hours) < Math.abs(a[0] - hours) ? b : a)));
    const mean = (k: number) => near.reduce((sum, point) => sum + point[k], 0) / near.length;
    cursor.setAttribute('x1', String(x(near[0][0])));
    cursor.setAttribute('x2', String(x(near[0][0])));
    cursor.setAttribute('visibility', 'visible');
    readout.textContent = `Après ${format(near[0][0], 1)} h de vol simulé : note de ${format(mean(1), 0)} %, vols de ${format(mean(2), 1)} s en moyenne.`;
  });
  svg.addEventListener('pointerleave', () => {
    cursor.setAttribute('visibility', 'hidden');
    readout.textContent = idle;
  });
}
