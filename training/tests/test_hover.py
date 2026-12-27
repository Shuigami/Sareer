import math

import mujoco
import numpy as np
import pytest

import hover
from gait import MODEL_PATH, start, wing_targets


def perfect_flight():
    time = np.arange(0, hover.RECOVERY + hover.HOLD + 0.005, 0.01)
    qpos, qvel = np.zeros((len(time), 7)), np.zeros((len(time), 6))
    qpos[:, 3] = 1
    return time, qpos, qvel, np.full(len(time), 50.0)


def rotated(axis, degrees):
    quat = np.zeros(4)
    mujoco.mju_axisAngle2Quat(quat, np.array(axis, float), math.radians(degrees))
    return quat


def test_perfect_flight_succeeds():
    assert hover.failures(*perfect_flight()) == []


# Un seul mauvais échantillon pendant la tenue suffit, juste au-delà du seuil ; juste en deçà, le vol passe.
@pytest.mark.parametrize("reason, column, bad, good", [
    ("position", (1, slice(0, 3)), [0.2, 0.2, 0], [0.15, 0.15, 0]),
    ("vitesse", (2, slice(0, 3)), [0, 0.4, 0.4], [0, 0.3, 0.3]),
    ("inclinaison", (1, slice(3, 7)), rotated([0, 1, 0], 16), rotated([1, 0, 0], 14)),
    ("cap", (1, slice(3, 7)), rotated([0, 0, 1], -31), rotated([0, 0, 1], 29)),
])
def test_each_limit(reason, column, bad, good):
    array, part = column
    for value, expected in (bad, [reason]), (good, []):
        flight = perfect_flight()
        flight[array][-1, part] = value
        assert hover.failures(*flight) == expected


def test_power_is_averaged_over_the_hold():
    time, qpos, qvel, power = perfect_flight()
    power[-1] = 500
    assert hover.failures(time, qpos, qvel, power) == []
    assert hover.failures(time, qpos, qvel, power + 30) == ["puissance"]


def test_recovery_is_not_judged_but_the_flight_must_be_complete():
    time, qpos, qvel, power = perfect_flight()
    qpos[time < hover.RECOVERY, 0] = 0.5
    assert hover.failures(time, qpos, qvel, power) == []
    assert hover.failures(time[:-10], qpos[:-10], qvel[:-10], power[:-10]) == ["vol interrompu"]
    qpos[5, 0] = np.nan
    assert hover.failures(time, qpos, qvel, power) == ["simulation instable"]


@pytest.mark.parametrize("exam", hover.EXAMS)
def test_exam_is_reproducible_and_within_bounds(exam):
    model = mujoco.MjModel.from_xml_path(str(MODEL_PATH))

    def draw():
        states = []
        for rng in hover.exam_rngs(exam):
            data = mujoco.MjData(model)
            hover.randomize(model, data, rng, hover.EXAMS[exam][1])
            states.append([*data.qpos[:7], *data.qvel[:6], model.opt.wind[2], *model.opt.wind[:2]])
        return np.array(states)

    states = draw()
    np.testing.assert_array_equal(states, draw())
    assert len(np.unique(states, axis=0)) == hover.EXAM_FLIGHTS
    assert np.abs(states[:, :3]).max() <= hover.START_POSITION
    assert (2 * np.arccos(states[:, 3])).max() <= hover.START_TILT + 1e-9
    assert states[:, 13].min() >= -hover.MAX_DOWNWASH and states[:, 13].max() <= 0
    side_wind = np.linalg.norm(states[:, 14:], axis=1)
    assert side_wind.max() <= hover.EXAMS[exam][1]
    assert exam == "calme" or side_wind.max() > 0.9


def test_no_pilot_fails():
    # Battement constant : l'engin est stable mais dérive. Le critère doit exiger un pilote.
    model = mujoco.MjModel.from_xml_path(str(MODEL_PATH))
    gait = 8, math.radians(35), math.radians(40)  # portance = poids sans vent
    data = start(model, *gait)
    hover.randomize(model, data, hover.exam_rngs()[0])
    log = []
    for i in range(round((hover.RECOVERY + hover.HOLD) / model.opt.timestep)):
        data.ctrl[:] = wing_targets(data.time, *gait)
        mujoco.mj_step(model, data)
        if (i + 1) % 40 == 0:
            log.append([data.time, *data.qpos[:7], *data.qvel[:6]])
    log = np.array(log)
    assert "position" in hover.failures(log[:, 0], log[:, 1:8], log[:, 8:], np.zeros(len(log)))
