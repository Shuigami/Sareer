"""Battement codé à la main. wing_targets suit la même formule que web/src/gait.ts (parité testée).

piloted_targets n'existe pas encore en TypeScript : à porter avec le pilote.
"""

import math
from pathlib import Path

import mujoco
import numpy as np

MODEL_PATH = Path(__file__).parents[1] / "models" / "ornithopter.xml"
FLIP_SHARPNESS = 2.0  # raideur du retournement de l'aile, voir docs/physics.md
MAX_AMPLITUDE = math.radians(35)  # au-delà, les ailes sortent de leurs butées
# Centre du battement des ailes 1 (avant, extérieure) et 2 (avant, intérieure) : elles se déploient en éventail.
STROKE_CENTERS = math.radians(50), math.radians(33)


def wing_targets(t: float, frequency: float, amplitude: float, angle: float) -> list[float]:
    """Les 16 cibles en rad, dans l'ordre des actionneurs. `angle` : angle corde/horizontale à mi-course.

    Le groupe arrière est le miroir du groupe avant : leurs forces horizontales s'annulent.
    """
    phase = 2 * math.pi * frequency * t
    swing = amplitude * math.sin(phase)
    outer, inner = (center + swing for center in STROKE_CENTERS)
    flip = math.tanh(FLIP_SHARPNESS * math.cos(phase)) / math.tanh(FLIP_SHARPNESS)
    pitch = math.pi / 2 - (math.pi / 2 - angle) * flip
    front, rear = pitch, math.pi - pitch
    return [outer, front] * 2 + [inner, front] * 2 + [-inner, rear] * 2 + [-outer, rear] * 2


def piloted_targets(phase: np.ndarray, amplitude: np.ndarray, angle: np.ndarray, roll: np.ndarray,
                    pitch: np.ndarray, yaw: np.ndarray) -> np.ndarray:
    """Même battement que wing_targets, avec des asymétries. Une ligne de 16 cibles par élément de `phase`.

    `roll`, `pitch` : écarts relatifs d'amplitude, gauche contre droite et arrière contre avant.
    `yaw` : un côté bat plus vite vers l'avant que vers l'arrière, l'autre l'inverse ; la traînée fait tourner l'engin.
    Signe positif : couple positif autour de x (avant), y (gauche), z (haut).
    """
    flip = np.tanh(FLIP_SHARPNESS * np.cos(phase)) / math.tanh(FLIP_SHARPNESS)
    wing_pitch = math.pi / 2 - (math.pi / 2 - angle) * flip
    targets = np.empty((len(phase), 16))
    for wing in range(8):
        front, side = 1 if wing < 4 else -1, 1 if wing % 2 == 0 else -1  # side : +1 à gauche
        center = STROKE_CENTERS[0 if wing in (0, 1, 6, 7) else 1]
        wing_amplitude = np.minimum(amplitude * (1 + side * roll - front * pitch), MAX_AMPLITUDE)
        swing = np.sin(phase) + front * side * yaw / 2 * np.sin(2 * phase)
        targets[:, 2 * wing] = front * (center + wing_amplitude * swing)
        targets[:, 2 * wing + 1] = wing_pitch if front > 0 else math.pi - wing_pitch
    return targets


def start(model: mujoco.MjModel, frequency: float, amplitude: float, angle: float) -> mujoco.MjData:
    """État initial : ailes au repos sur la première cible."""
    data = mujoco.MjData(model)
    data.qpos[7:] = wing_targets(0.0, frequency, amplitude, angle)
    return data
