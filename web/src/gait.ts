// Battement codé à la main. Même formule que training/gait.py (parité testée).
const FLIP_SHARPNESS = 2.0; // voir docs/physics.md
// Centre du battement des ailes 1 (avant, extérieure) et 2 (avant, intérieure), en rad.
const STROKE_CENTERS = [(50 * Math.PI) / 180, (33 * Math.PI) / 180];

export interface Gait {
  frequency: number; // Hz
  amplitude: number; // rad
  angle: number; // rad, corde/horizontale à mi-course
}

export function gaitFromConfig(config: { frequency_hz: number; amplitude_deg: number; angle_deg: number }): Gait {
  const rad = Math.PI / 180;
  return { frequency: config.frequency_hz, amplitude: config.amplitude_deg * rad, angle: config.angle_deg * rad };
}

/** Les 16 cibles en rad, dans l'ordre des actionneurs. Le groupe arrière est le miroir du groupe avant. */
export function wingTargets(t: number, gait: Gait): number[] {
  const phase = 2 * Math.PI * gait.frequency * t;
  const flip = Math.tanh(FLIP_SHARPNESS * Math.cos(phase)) / Math.tanh(FLIP_SHARPNESS);
  const swing = gait.amplitude * Math.sin(phase);
  const [outer, inner] = STROKE_CENTERS.map((center) => center + swing);
  const front = Math.PI / 2 - (Math.PI / 2 - gait.angle) * flip;
  const rear = Math.PI - front;
  return [
    ...[outer, front, outer, front, inner, front, inner, front],
    ...[-inner, rear, -inner, rear, -outer, rear, -outer, rear],
  ];
}
