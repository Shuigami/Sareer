# Sareer

Labo web inspiré de Dune, pour un portfolio. Trois expériences, dans l'ordre : (1) ornithoptère piloté par RL,
(2) marche face à un ver, (3) dunes en temps réel. **On ne travaille que sur la 1. Pas d'abstractions pour les 2 et 3.**

## Architecture

- `models/` : MJCF, source unique pour Python et web. `gait.json` : battement par défaut.
  `reference_trajectory.json`, `hover_policy.onnx`, `reference_policy.json`, `stages/` : générés, ne pas éditer.
- `training/` : Python 3.12 (uv), MuJoCo. Gymnasium, Stable-Baselines3 (PPO), export ONNX.
- `web/` : Vite, TypeScript, Three.js, `@mujoco/mujoco` (WASM officiel), onnxruntime-web.
- `web/src/craft.ts` : habillage 3D de l'ornithoptère, purement visuel. La physique ne connaît que les ellipsoïdes.
- `web/src/desert.ts` : décor (ciel, dunes, grains qui suivent le vent simulé), purement visuel.
- `web/comment-ca-marche.html` : page d'explications (`explain.ts`, `wingbeat.ts`, `learning.ts`). Ses chiffres viennent de
  `docs/physics.md` et des entraînements : les mettre à jour si l'un ou l'autre change.
- `web/src/quality.ts` : baisse la définition quand l'affichage rame (navigateur sans carte graphique), la rend quand il redevient fluide.
- `web/src/commands.ts` : les 6 commandes de l'IA en mots (deux pages) et leurs courbes en direct pendant le vol.
- `web/src/flight.ts` : vol libre piloté, copie de `hover_env.py` et des limites de `hover.py` (parité testée).
- `training/hover_env.py` : environnement Gymnasium (observations, commandes, récompense).
- `training/pid.py` : contrôleur classique de référence. `training/exam.py` : fait passer l'examen à un pilote.
- `training/hover.py` : critère de réussite du vol, fixé avant l'entraînement. Ne pas l'assouplir sans accord.
- `docs/physics.md` : hypothèses physiques, résultats, tolérances.
- Site 100 % statique : ni backend ni base de données.
- Production : VPS derrière un Caddy existant, sareer.shuii.net. Ne pas déployer sans demande. Marche à suivre : `docs/deploy.md`.
- Machine de dev : Ryzen 7 9700X (8 cœurs), RTX 4060, 32 Go. Entraînement sur CPU, environnements parallèles, pas de MJX.

## Règles

- Versions et API de MuJoCo (Python et JS) : vérifier dans la doc officielle, pas de mémoire. Même version des deux
  côtés (`training/pyproject.toml` et `web/package.json`).
- Unités SI. Toute hypothèse physique est écrite et justifiée dans `docs/physics.md`.
- Ne jamais ajuster un paramètre physique en silence pour que ça vole. Si ça ne vole pas, montrer les chiffres.
- Seeds fixées, configs d'entraînement versionnées, checkpoints hors de git.
- Projet de fan non officiel : mention dans le README et en bas du site. Aucun fichier, image, son
  ou logo des films. Exception décidée par l'auteur : l'ornithoptère reproduit le design du film, modélisé par nous.
- Ni issue, ni push, ni déploiement sans accord.

## Commandes

Dans `training/` :

- `uv run pytest`
- `uv run measure_lift.py` : balayage de portance, écrit `docs/lift_sweep.*`
- `uv run exam.py [politique.zip]` : les deux examens de vol, contrôleur classique par défaut, moins d'une minute
- `uv run train.py <graine>` : entraîne une politique avec `ppo.json`, environ 14 min, résultat dans `runs/`
- `uv run export_onnx.py runs/seed2/policy.zip` : exporte la politique et sa référence, puis `pnpm test`
- `uv run export_stages.py runs/seed2` : exporte les étapes de l'apprentissage montrées sur la page, avec leurs résultats
- `uv run make_reference.py` : à relancer après tout changement de `models/` ou du battement, puis `pnpm test`

Dans `web/` : `pnpm dev`, `pnpm test`, `pnpm build`.

## Pièges

- Le battement est écrit deux fois : `training/gait.py` et `web/src/gait.ts`. Modifier les deux ; la parité est testée.
  Pareil pour `hover_env.py` et `flight.ts` ; relancer ensuite `export_onnx.py`.
- Garder l'intégrateur `Euler` : `implicitfast` coûte 13 fois plus cher en WASM et y fausse `actuator_force`.
- Une aile = 5 geoms (tranches). Le geom du milieu porte l'habillage 3D.
- Le corps est tenu par la soudure `hold`. Vol libre : `data.eq_active[0] = 0`.
- Dans l'app Claude sous Windows, les Python téléchargés par uv sont cassés : utiliser le Python 3.12 du système.
