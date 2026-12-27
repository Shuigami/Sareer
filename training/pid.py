"""Contrôleur classique de référence : PID en cascade, sur les observations et les actions de HoverEnv."""

import numpy as np

import hover

DT = 0.02  # s, une décision
GRAVITY = 9.81
WING_ANGLE = 0.5  # action : 50°, le plus robuste au souffle


class Pid:
    # Réglés sur des vols hors examen, voir docs/physics.md.
    lift = dict(kp=9.0, ki=6.0, kd=1.8)  # action par m, m·s, m/s
    move = dict(kp=16.0, ki=6.0, kd=4.0)  # m/s² par m, m·s, m/s
    tilt = dict(kp=1.6, kd=0.16)  # action par rad, rad/s
    heading = dict(kp=1.0, kd=0.5)
    max_tilt = 0.38  # rad, inclinaison demandée au plus

    def __init__(self):
        self.integral = np.zeros(3)

    def __call__(self, observation: np.ndarray) -> np.ndarray:
        error = observation[0:3] * hover.MAX_DISTANCE
        velocity = observation[3:6] * hover.MAX_SPEED
        spin = observation[6:9] * 5
        up, north = observation[9:12], observation[12:15]  # verticale et cap visé, dans le repère du corps
        # Bornée pour ne pas s'emballer quand les commandes saturent.
        self.integral = np.clip(self.integral + error * DT, -1, 1)

        lift = self.lift["kp"] * error @ up + self.lift["ki"] * self.integral @ up - self.lift["kd"] * velocity @ up
        push = self.move["kp"] * error + self.move["ki"] * self.integral - self.move["kd"] * velocity
        # Se pencher vers la cible : la verticale vue du corps part à l'opposé.
        wanted = np.clip(-push[:2] / GRAVITY, -self.max_tilt, self.max_tilt)
        roll = self.tilt["kp"] * (wanted[1] - up[1]) - self.tilt["kd"] * spin[0]
        pitch = self.tilt["kp"] * (up[0] - wanted[0]) - self.tilt["kd"] * spin[1]
        yaw = self.heading["kp"] * north[1] - self.heading["kd"] * spin[2]
        return np.clip([lift, lift, WING_ANGLE, roll, pitch, yaw], -1, 1)
