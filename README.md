# Sareer

Le dernier désert d'Arrakis, recréé dans le navigateur. Première expérience : une IA apprendra à piloter un
ornithoptère à ailes battantes. Physique et IA tournent côté client, sans serveur.

**Projet de fan non officiel**, inspiré de l'univers de Dune, sans lien avec ses ayants droit. Aucun visuel, son, logo
ou modèle 3D tiré des films.

## État

Banc d'essai : modèle MuJoCo et battement codé à la main. À 12 Hz et ±60°, la portance moyenne vaut 1,38 fois le poids,
corps fixé comme libre. Sans pilote, l'engin finit par osciller en roulis. Détails et limites : [docs/physics.md](docs/physics.md).
L'apprentissage n'a pas commencé.

## Lancer

Il faut [uv](https://docs.astral.sh/uv/), Python 3.12, Node 24 et pnpm.

```sh
cd web
pnpm install
pnpm dev            # http://localhost:5173
```

```sh
cd training
uv sync
uv run measure_lift.py   # régénère docs/lift_sweep.csv et .png
uv run pytest
```
