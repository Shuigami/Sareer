"""Exporte une politique entraînée vers models/hover_policy.onnx, avec des actions de référence pour le web.

Usage : uv run export_onnx.py runs/seed2/policy.zip
La référence est rejouée par web/tests/policy.test.ts.
"""

import json
import sys

import numpy as np
import onnx
import torch

from gait import MODEL_PATH
from hover_env import HoverEnv
from train import PpoPilot

POLICY_PATH = MODEL_PATH.with_name("hover_policy.onnx")
REFERENCE_PATH = MODEL_PATH.with_name("reference_policy.json")
FLIGHTS = 5
SAMPLE_EVERY = 10  # décisions, soit 0,2 s


class Actor(torch.nn.Module):
    """Observation -> action, bornée comme par `predict`. Les observations sont déjà normalisées par HoverEnv."""

    def __init__(self, policy):
        super().__init__()
        self.layers = torch.nn.Sequential(policy.mlp_extractor.policy_net, policy.action_net)

    def forward(self, observation):
        return self.layers(observation).clamp(-1, 1)


def reference(pilot: PpoPilot) -> dict:
    env = HoverEnv(side_wind=1.0)
    observations = []
    for seed in range(FLIGHTS):
        observation, _ = env.reset(seed=seed)
        done = False
        while not done:
            observations.append(observation)
            observation, _, terminated, truncated, _ = env.step(pilot(observation))
            done = terminated or truncated
    observations = np.array(observations[::SAMPLE_EVERY], dtype=np.float32)
    # Les mêmes, dix fois trop fortes : hors du domaine de vol, pour exercer les bornes de l'action.
    observations = np.concatenate([observations, 10 * observations])
    return {"observations": observations.tolist(), "actions": pilot(observations).tolist()}


def export(pilot: PpoPilot, path) -> None:
    policy = pilot.model.policy
    example = torch.zeros(1, *policy.observation_space.shape)
    torch.onnx.export(Actor(policy).eval(), (example,), path, input_names=["observation"], output_names=["action"],
                      external_data=False, verbose=False)
    # PyTorch y inscrit les chemins des fichiers source de la machine : inutiles, et le fichier est public.
    model = onnx.load(path)
    for item in (*model.graph.node, *model.graph.value_info, *model.graph.input, *model.graph.output, model.graph):
        del item.metadata_props[:]
    onnx.save(model, path)


if __name__ == "__main__":
    pilot = PpoPilot(sys.argv[1])
    export(pilot, POLICY_PATH)
    REFERENCE_PATH.write_text(json.dumps(reference(pilot)), encoding="utf-8", newline="\n")
