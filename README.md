# Sareer

Le dernier désert d'Arrakis, recréé dans le navigateur. Première expérience : une IA apprendra à piloter un
ornithoptère à ailes battantes. Physique et IA tournent côté client, sans serveur.

**Projet de fan non officiel**, inspiré de l'univers de Dune, sans lien avec ses ayants droit. La forme de
l'ornithoptère s'inspire de près du film *Dune* (2021), mais elle est entièrement modélisée en code ici. Aucun fichier,
image, son ou logo ne vient des films.

## État

Banc d'essai : modèle MuJoCo et battement codé à la main. Huit ailes ; à 10 Hz et ±35°, la portance
moyenne vaut 1,56 fois le poids, corps fixé comme libre, avec des moteurs limités en couple.
Détails et limites : [docs/physics.md](docs/physics.md).
Une politique PPO tient l'engin sur place en simulation Python, à égalité avec un contrôleur classique. Elle n'est pas
encore sur la page.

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
