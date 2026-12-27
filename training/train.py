"""Entraîne une politique PPO avec la configuration ppo.json. Résultat dans runs/seed<N>/ (hors de git).

Usage : uv run train.py <graine> [nombre de décisions]
"""

import json
import sys
from functools import partial
from pathlib import Path

import torch
from stable_baselines3 import PPO
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.env_util import make_vec_env
from stable_baselines3.common.logger import configure
from stable_baselines3.common.vec_env import SubprocVecEnv

from hover_env import HoverEnv

CONFIG_PATH = Path(__file__).with_name("ppo.json")
RUNS = Path(__file__).with_name("runs")
STAGE_EVERY = 5  # mises à jour entre deux étapes gardées, soit 7 minutes de vol simulé


class PpoPilot:
    """Politique entraînée, sans exploration : une fonction observation -> action, comme Pid."""

    def __init__(self, path: Path):
        self.model = PPO.load(path, device="cpu")

    def __call__(self, observation):
        return self.model.predict(observation, deterministic=True)[0]


class KeepStages(BaseCallback):
    """Garde des étapes de l'apprentissage dans stages/<décisions>.zip, dont la politique de départ."""

    def __init__(self, folder: Path):
        super().__init__()
        self.folder = folder

    def _on_rollout_start(self) -> None:
        if self.num_timesteps % (STAGE_EVERY * self.model.n_steps * self.model.n_envs) == 0:
            self.model.save(self.folder / f"{self.num_timesteps}.zip")

    def _on_step(self) -> bool:
        return True


def train(seed: int, total_steps: int | None = None) -> Path:
    config = json.loads(CONFIG_PATH.read_text())
    torch.set_num_threads(config["torch_threads"])
    run = RUNS / f"seed{seed}"
    envs = make_vec_env(partial(HoverEnv, side_wind=config["side_wind"], duration=config["episode_seconds"]),
                        config["environments"], seed=seed, vec_env_cls=SubprocVecEnv)
    model = PPO(
        "MlpPolicy", envs, seed=seed, device="cpu",
        learning_rate=lambda left: config["learning_rate"] * left,  # décroît jusqu'à zéro
        n_steps=config["steps_per_update"], batch_size=config["batch_size"],
        n_epochs=config["epochs"], gamma=config["gamma"], gae_lambda=config["gae_lambda"],
        clip_range=config["clip_range"], ent_coef=config["entropy_coefficient"],
        policy_kwargs={"net_arch": config["hidden_layers"], "log_std_init": config["initial_log_std"]},
    )
    model.set_logger(configure(str(run), ["csv"]))
    model.learn(total_steps or config["total_steps"], callback=KeepStages(run / "stages"))
    model.save(run / "policy.zip")
    envs.close()
    return run / "policy.zip"


if __name__ == "__main__":
    print(train(int(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else None))
