// Vol libre piloté par la politique. Mêmes observations et commandes que training/hover_env.py (parité testée).
import type { MainModule, MjData, MjModel } from '@mujoco/mujoco';
import { pilotedTargets, wingTargets } from './gait';
import type { Policy } from './policy';

const RAD = Math.PI / 180;
const SUBSTEPS = 80; // pas de simulation par décision : 20 ms
// Fréquence (Hz), amplitude (rad), angle (rad), roulis, tangage, lacet. L'action [-1, 1] couvre ces plages.
export const LOW = [9, 25 * RAD, 35 * RAD, -0.15, -0.15, -0.1];
export const HIGH = [10.5, 35 * RAD, 55 * RAD, 0.15, 0.15, 0.1];
export const RECENT = 250; // décisions gardées pour l'affichage, soit 5 s
const LOST_DISTANCE = 1.5; // m
const LOST_TILT = 60 * RAD;

/** Copie de training/hover.py (égalité testée). */
export const LIMITS = {
  RECOVERY: 2, HOLD: 10, MAX_DISTANCE: 0.25, MAX_SPEED: 0.5, MAX_TILT: 15 * RAD, MAX_HEADING: 30 * RAD,
  START_POSITION: 0.1, START_VELOCITY: 0.3, START_TILT: 10 * RAD, START_SPIN: 1, MAX_DOWNWASH: 2, MAX_SIDE_WIND: 1,
};

export interface Start {
  qpos: number[]; // position (m) et quaternion du corps
  qvel: number[]; // m/s, rad/s
  wind: number[]; // m/s
}

/** Départ au hasard, dans les bornes de l'examen avec vent. */
export function randomStart(): Start {
  const around = (max: number) => (2 * Math.random() - 1) * max;
  const three = (max: number) => [around(max), around(max), around(max)];
  const [direction, tilt] = [Math.random() * 2 * Math.PI, Math.random() * LIMITS.START_TILT];
  const [toward, wind] = [Math.random() * 2 * Math.PI, Math.random() * LIMITS.MAX_SIDE_WIND];
  return {
    qpos: [...three(LIMITS.START_POSITION),
      Math.cos(tilt / 2), Math.sin(tilt / 2) * Math.cos(direction), Math.sin(tilt / 2) * Math.sin(direction), 0],
    qvel: [...three(LIMITS.START_VELOCITY), ...three(LIMITS.START_SPIN)],
    wind: [wind * Math.cos(toward), wind * Math.sin(toward), -Math.random() * LIMITS.MAX_DOWNWASH],
  };
}

export class Flight {
  readonly data: MjData;
  /** s, instant du dernier écart hors des limites du critère (la puissance n'est jugée qu'en Python). */
  lastMiss = 0;
  lost = false;
  /** Dernières décisions, pour l'affichage : les 6 actions, puis l'inclinaison vers l'avant et vers la droite (sinus). */
  readonly recent: number[][] = [];
  decisions = 0;
  private action = new Float32Array(6);
  private previous = new Float32Array(6);
  private phase = 0;
  private substep = 0;

  constructor(private mujoco: MainModule, private model: MjModel, private policy: Policy, start: Start) {
    this.data = new mujoco.MjData(model);
    const [frequency, amplitude, angle] = this.commands(0);
    this.data.qpos.set([...start.qpos, ...wingTargets(0, { frequency, amplitude, angle })]);
    this.data.qvel.set(start.qvel);
    this.data.eq_active[0] = 0; // corps libre
    model.opt.wind.set(start.wind);
    mujoco.mj_forward(model, this.data);
  }

  /** Avance d'un pas de simulation. Attend une décision du pilote tous les SUBSTEPS pas. */
  async step(): Promise<void> {
    if (this.substep === 0) {
      this.previous = this.action;
      this.action = Float32Array.from(await this.policy(this.observation()));
      const { xmat } = this.data;
      this.recent.push([...this.action, -xmat[15], xmat[16]]);
      this.decisions++;
      if (this.recent.length > RECENT) this.recent.shift();
    }
    const [frequency, ...shape] = this.commands(this.substep / SUBSTEPS) as [number, number, number, number, number, number];
    this.data.ctrl.set(pilotedTargets(this.phase, ...shape));
    this.mujoco.mj_step(this.model, this.data);
    this.phase += 2 * Math.PI * frequency * this.model.opt.timestep;
    this.substep = (this.substep + 1) % SUBSTEPS;
    if (this.substep === 0) {
      this.phase %= 2 * Math.PI;
      this.mujoco.mj_kinematics(this.model, this.data); // xmat est en retard d'un pas après mj_step
      this.judge();
    }
  }

  /** Les commandes glissent de l'ancienne action à la nouvelle. */
  private commands(blend: number): number[] {
    return LOW.map((low, i) => {
      const action = this.previous[i] + blend * (this.action[i] - this.previous[i]);
      return low + ((action + 1) / 2) * (HIGH[i] - low);
    });
  }

  private observation(): Float32Array {
    const { qpos, qvel, xmat } = this.data;
    const r = xmat.subarray(9, 18);
    const toBody = (v: ArrayLike<number>, scale: number) =>
      [0, 1, 2].map((j) => (v[0] * r[j] + v[1] * r[3 + j] + v[2] * r[6 + j]) * scale);
    return Float32Array.from([
      ...toBody(qpos, -1 / LIMITS.MAX_DISTANCE), // direction de la cible
      ...toBody(qvel, 1 / LIMITS.MAX_SPEED),
      qvel[3] / 5, qvel[4] / 5, qvel[5] / 5,
      r[6], r[7], r[8], // verticale
      r[0], r[1], r[2], // cap visé
      Math.sin(this.phase), Math.cos(this.phase),
      ...this.action,
    ]);
  }

  private judge(): void {
    const { qpos, qvel, xmat, time } = this.data;
    const distance = Math.hypot(qpos[0], qpos[1], qpos[2]);
    const tilt = Math.acos(Math.min(1, Math.max(-1, xmat[17])));
    const heading = Math.abs(Math.atan2(xmat[12], xmat[9]));
    // Écrit à l'envers pour qu'un NaN compte comme un échec.
    this.lost ||= !(distance < LOST_DISTANCE && tilt < LOST_TILT);
    const steady = distance <= LIMITS.MAX_DISTANCE && Math.hypot(qvel[0], qvel[1], qvel[2]) <= LIMITS.MAX_SPEED
      && tilt <= LIMITS.MAX_TILT && heading <= LIMITS.MAX_HEADING;
    if (!steady || this.lost) this.lastMiss = time;
  }
}
