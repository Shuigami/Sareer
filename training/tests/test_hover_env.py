import math

import numpy as np
import pytest
from gymnasium.utils.env_checker import check_env

from gait import piloted_targets, wing_targets
from hover_env import HIGH, LOW, HoverEnv


def fly(env, seed, steps=100, options=None):
    actions = np.random.default_rng(0).uniform(-1, 1, (steps, 6))
    trace = [env.reset(seed=seed, options=options)[0]]
    for action in actions:
        observation, reward, terminated, truncated, _ = env.step(action)
        trace.append(np.append(observation, reward))
        if terminated or truncated:
            break
    return np.concatenate(trace)


def test_gymnasium_checker():
    check_env(HoverEnv(), skip_render_check=True)


def test_episode_is_reproducible():
    env = HoverEnv()
    first = fly(env, seed=1)
    np.testing.assert_array_equal(first, fly(env, seed=1))
    np.testing.assert_array_equal(first, fly(HoverEnv(), seed=1))
    assert not np.array_equal(first[:23], fly(env, seed=2)[:23])


def test_exam_flight_ignores_the_seed():
    env = HoverEnv()
    exam = {"exam": ("vent", 3)}
    np.testing.assert_array_equal(fly(env, 1, 5, exam), fly(env, 2, 5, exam))


def test_same_gait_without_asymmetry():
    phase = np.linspace(0, 2 * math.pi, 50)
    amplitude, angle, zero = np.full(50, 0.5), np.full(50, 0.7), np.zeros(50)
    expected = [wing_targets(p / (2 * math.pi), 1, 0.5, 0.7) for p in phase]
    np.testing.assert_allclose(piloted_targets(phase, amplitude, angle, zero, zero, zero), expected, atol=1e-12)


def test_every_command_stays_within_the_joint_stops():
    env = HoverEnv()
    phase = np.linspace(0, 2 * math.pi, 100)
    for corner in np.array(np.meshgrid(*[[0, 1]] * 6)).T.reshape(-1, 6):
        commands = LOW + corner * (HIGH - LOW)
        targets = piloted_targets(phase, *np.tile(commands[1:, None], 100))
        low, high = env.model.actuator_ctrlrange.T
        assert (targets >= low).all() and (targets <= high).all()


@pytest.mark.parametrize("command, axis", [(3, 0), (4, 1), (5, 2)])
def test_asymmetries_turn_the_right_way(command, axis):
    env = HoverEnv()
    spins = []
    for value in (-1, 1):
        env.reset(seed=0)
        env.data.qpos[:7], env.data.qvel[:6] = [0, 0, 0, 1, 0, 0, 0], 0
        env.model.opt.wind[:] = 0
        action = np.zeros(6)
        action[command] = value
        for _ in range(10):  # 0,2 s
            env.step(action)
        spins.append(env.data.qvel[3 + axis])
    assert spins[0] < -0.3 and spins[1] > 0.3


def test_full_episode_reports_the_criterion():
    env = HoverEnv()
    env.reset(seed=0)
    for count in range(1, 601):
        *_, terminated, truncated, info = env.step(np.zeros(6))
        if terminated or truncated:
            break
    assert "position" in info["failures"] or info["failures"] == ["vol interrompu"]
    assert truncated == (count == 600)
    assert len(env.log) == 4 * count
