"""Environnement Gymnasium du vol stationnaire. Observations, actions et récompense : voir docs/physics.md."""

import math

import gymnasium as gym
import mujoco
import numpy as np

import hover
from gait import MODEL_PATH, piloted_targets, start

SUBSTEPS = 80  # pas de simulation par décision : 20 ms, soit 50 décisions par seconde
SAMPLE_EVERY = 20  # pas entre deux échantillons jugés par le critère : 5 ms
# Fréquence (Hz), amplitude (rad), angle (rad), roulis, tangage, lacet. L'action [-1, 1] couvre ces plages.
LOW = np.array([9.0, math.radians(25), math.radians(35), -0.15, -0.15, -0.1])
HIGH = np.array([10.5, math.radians(35), math.radians(55), 0.15, 0.15, 0.1])
LOST_DISTANCE = 1.5  # m
LOST_TILT = math.radians(60)


class HoverEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self, side_wind: float = 0.0, duration: float = hover.RECOVERY + hover.HOLD):
        """`side_wind` : vent horizontal maximal des vols tirés au hasard, en m/s. `duration` : durée d'un vol, en s."""
        self.side_wind = side_wind
        self.model = mujoco.MjModel.from_xml_path(str(MODEL_PATH))
        self.data = mujoco.MjData(self.model)
        self.action_space = gym.spaces.Box(-1, 1, (6,), np.float32)
        self.observation_space = gym.spaces.Box(-np.inf, np.inf, (23,), np.float32)
        self.steps = round(duration / (SUBSTEPS * self.model.opt.timestep))

    def reset(self, *, seed=None, options=None):
        """`options={"exam": ("vent", i)}` rejoue le vol i d'un examen au lieu d'en tirer un."""
        super().reset(seed=seed)
        rng, side_wind = self.np_random, self.side_wind
        if options and "exam" in options:
            exam, flight = options["exam"]
            rng, side_wind = hover.exam_rngs(exam)[flight], hover.EXAMS[exam][1]
        self.action = np.zeros(6)
        frequency, amplitude, angle = self._commands(self.action)[:3]
        self.data = start(self.model, frequency, amplitude, angle)
        hover.randomize(self.model, self.data, rng, side_wind)
        mujoco.mj_forward(self.model, self.data)
        self.phase = 0.0
        self.step_count = 0
        self.log = []
        return self._observation(), {}

    def step(self, action):
        previous, self.action = self.action, np.clip(np.asarray(action, dtype=float), -1, 1)
        # Les commandes glissent de l'ancienne à la nouvelle : pas de saut de consigne pour les moteurs.
        blend = np.arange(SUBSTEPS)[:, None] / SUBSTEPS
        commands = self._commands(previous + blend * (self.action - previous))
        turns = 2 * math.pi * commands[:, 0] * self.model.opt.timestep
        phases = self.phase + np.concatenate([[0], np.cumsum(turns)])
        self.phase = phases[-1] % (2 * math.pi)
        targets = piloted_targets(phases[:-1], *commands[:, 1:].T)

        data = self.data
        work = 0.0
        power = 0.0
        for i, target in enumerate(targets):
            data.ctrl[:] = target
            mujoco.mj_step(self.model, data)
            work += np.maximum(data.actuator_force * (data.actuator_velocity + data.qvel[6:]) / 2, 0).sum()
            if (i + 1) % SAMPLE_EVERY == 0:
                self.log.append((data.time, *data.qpos[:7], *data.qvel[:6], work / SAMPLE_EVERY))
                power += work / SUBSTEPS
                work = 0.0
        mujoco.mj_kinematics(self.model, data)  # xmat est en retard d'un pas après mj_step
        self.step_count += 1

        distance = np.linalg.norm(data.qpos[:3])
        rotation = data.xmat[1].reshape(3, 3)
        tilt = math.acos(np.clip(rotation[2, 2], -1, 1))
        terminated = bool(data.warning.number.any() or not distance < LOST_DISTANCE or not tilt < LOST_TILT)
        truncated = not terminated and self.step_count >= self.steps
        info = {"failures": self._failures()} if terminated or truncated else {}
        reward = 0.0 if terminated else self._reward(distance, tilt, rotation, power, previous)
        observation = self._observation()
        if terminated:
            observation = np.nan_to_num(observation, posinf=0, neginf=0)
        return observation, reward, terminated, truncated, info

    @staticmethod
    def _commands(action):
        return LOW + (action + 1) / 2 * (HIGH - LOW)

    def _observation(self):
        """Tout est exprimé dans le repère du corps. Le vent n'est pas observé : le pilote doit le deviner."""
        data = self.data
        rotation = data.xmat[1].reshape(3, 3)
        return np.concatenate([
            -data.qpos[:3] @ rotation / hover.MAX_DISTANCE,  # direction de la cible
            data.qvel[:3] @ rotation / hover.MAX_SPEED,
            data.qvel[3:6] / 5,  # déjà dans le repère du corps
            rotation[2],  # verticale
            rotation[0],  # cap visé
            [math.sin(self.phase), math.cos(self.phase)],
            self.action,
        ]).astype(np.float32)

    def _reward(self, distance, tilt, rotation, power, previous):
        """Entre 0 et 1 environ. Chaque terme vaut la moitié de son poids à la limite du critère."""
        speed = np.linalg.norm(self.data.qvel[:3])
        heading = math.atan2(rotation[1, 0], rotation[0, 0])

        def closeness(value, limit):
            return 1 / (1 + (value / limit) ** 2)

        return float(0.5 * closeness(distance, hover.MAX_DISTANCE)
                     + 0.2 * closeness(speed, hover.MAX_SPEED)
                     + 0.15 * closeness(tilt, hover.MAX_TILT)
                     + 0.15 * closeness(heading, hover.MAX_HEADING)
                     - 0.05 * power / hover.MAX_POWER
                     - 0.02 * np.square(self.action - previous).mean())

    def _failures(self):
        log = np.array(self.log)
        return hover.failures(log[:, 0], log[:, 1:8], log[:, 8:14], log[:, 14])
