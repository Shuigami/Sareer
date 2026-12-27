import json

import train
from hover_env import HoverEnv


def test_short_training_gives_a_usable_and_reproducible_policy(tmp_path, monkeypatch):
    config = json.loads(train.CONFIG_PATH.read_text()) | {"environments": 1, "steps_per_update": 64, "batch_size": 64}
    (tmp_path / "ppo.json").write_text(json.dumps(config))
    monkeypatch.setattr(train, "CONFIG_PATH", tmp_path / "ppo.json")
    monkeypatch.setattr(train, "RUNS", tmp_path)
    env = HoverEnv()
    observation, _ = env.reset(seed=0)
    first, second = (train.PpoPilot(train.train(seed=0, total_steps=128))(observation) for _ in range(2))
    assert env.action_space.contains(first)
    assert (first == second).all()
    assert not (train.PpoPilot(tmp_path / "seed0/stages/0.zip")(observation) == first).all()
