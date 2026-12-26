// Battement codé à la main. Même formule que training/gait.py (parité testée).
const FLIP_SHARPNESS = 2.0; // voir docs/physics.md

export interface Gait {
  frequency: number; // Hz
  amplitude: number; // rad
  angle: number; // rad, corde/horizontale à mi-course
}

export function gaitFromConfig(config: { frequency_hz: number; amplitude_deg: number; angle_deg: number }): Gait {
  const rad = Math.PI / 180;
  return { frequency: config.frequency_hz, amplitude: config.amplitude_deg * rad, angle: config.angle_deg * rad };
}

/** Cibles [battement, rotation] en rad, identiques pour les quatre ailes. */
export function wingTargets(t: number, gait: Gait): [number, number] {
  const phase = 2 * Math.PI * gait.frequency * t;
  const flip = Math.tanh(FLIP_SHARPNESS * Math.cos(phase)) / Math.tanh(FLIP_SHARPNESS);
  return [gait.amplitude * Math.sin(phase), Math.PI / 2 - (Math.PI / 2 - gait.angle) * flip];
}
