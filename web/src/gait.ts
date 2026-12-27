// Battement codé à la main. Mêmes formules que training/gait.py (parité testée).
const FLIP_SHARPNESS = 2.0; // voir docs/physics.md
const MAX_AMPLITUDE = (35 * Math.PI) / 180; // au-delà, les ailes sortent de leurs butées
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

/** Même battement avec des asymétries de roulis, tangage et lacet, voir piloted_targets dans training/gait.py. */
export function pilotedTargets(phase: number, amplitude: number, angle: number, roll: number, pitch: number, yaw: number): number[] {
  const flip = Math.tanh(FLIP_SHARPNESS * Math.cos(phase)) / Math.tanh(FLIP_SHARPNESS);
  const wingPitch = Math.PI / 2 - (Math.PI / 2 - angle) * flip;
  return Array.from({ length: 8 }, (_, wing) => {
    const [front, side] = [wing < 4 ? 1 : -1, wing % 2 ? -1 : 1]; // side : +1 à gauche
    const center = STROKE_CENTERS[[0, 1, 6, 7].includes(wing) ? 0 : 1];
    const wingAmplitude = Math.min(amplitude * (1 + side * roll - front * pitch), MAX_AMPLITUDE);
    const swing = Math.sin(phase) + ((front * side * yaw) / 2) * Math.sin(2 * phase);
    return [front * (center + wingAmplitude * swing), front > 0 ? wingPitch : Math.PI - wingPitch];
  }).flat();
}
