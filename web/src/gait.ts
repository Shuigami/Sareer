// Battement codé à la main. Même formule que training/gait.py (parité testée).
const FLIP_SHARPNESS = 2.0; // voir docs/physics.md
const STROKE_CENTER = (20 * Math.PI) / 180; // battement centré vers l'extérieur

export interface Gait {
  frequency: number; // Hz
  amplitude: number; // rad
  angle: number; // rad, corde/horizontale à mi-course
}

export function gaitFromConfig(config: { frequency_hz: number; amplitude_deg: number; angle_deg: number }): Gait {
  const rad = Math.PI / 180;
  return { frequency: config.frequency_hz, amplitude: config.amplitude_deg * rad, angle: config.angle_deg * rad };
}

/** Les 8 cibles en rad, dans l'ordre des actionneurs. La paire arrière est le miroir de la paire avant. */
export function wingTargets(t: number, gait: Gait): number[] {
  const phase = 2 * Math.PI * gait.frequency * t;
  const flip = Math.tanh(FLIP_SHARPNESS * Math.cos(phase)) / Math.tanh(FLIP_SHARPNESS);
  const stroke = STROKE_CENTER + gait.amplitude * Math.sin(phase);
  const pitch = Math.PI / 2 - (Math.PI / 2 - gait.angle) * flip;
  const front = [stroke, pitch];
  const rear = [-stroke, Math.PI - pitch];
  return [...front, ...front, ...rear, ...rear];
}
