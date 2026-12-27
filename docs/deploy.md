# Mise en ligne

Le site est un dossier de fichiers, servi par le Caddy du VPS à l'adresse sareer.shuii.net. Le nom de domaine passe déjà
par Cloudflare.

## La première fois

1. Sur le VPS, créer le dossier du site, par exemple `/srv/sareer`, et donner à l'utilisateur SSH le droit d'y écrire.
2. Ajouter le bloc de [`deploy/Caddyfile`](../deploy/Caddyfile) au Caddyfile existant et adapter la ligne `root`.
   Si Caddy tourne dans Docker, le dossier doit aussi être monté dans son conteneur, et `root` est le chemin vu du conteneur.
3. Vérifier la configuration avec `caddy validate`, puis la recharger avec `caddy reload`.
4. Envoyer le site (ci-dessous).

Au 27 décembre 2026, l'adresse répond 525 : Cloudflare joint un serveur, mais sans connexion sécurisée possible. C'est
attendu tant que Caddy ne connaît pas ce site. Si l'erreur reste après l'étape 3, Caddy n'a pas obtenu son certificat :
regarder ses journaux et reprendre le réglage des autres sites du VPS qui passent par Cloudflare.

## À chaque version

Dans `web/`, sur `main` à jour :

```sh
node deploy.mjs                          # teste, construit et compresse, sans rien envoyer
node deploy.mjs moi@serveur:/srv/sareer  # fait la même chose, puis envoie
```

L'envoi demande `ssh` et `scp`. Rien n'est supprimé sur le serveur : un visiteur en train de charger l'ancienne version
garde ses fichiers. Les anciens s'accumulent dans `assets/` et peuvent être effacés à la main.

Pour revenir en arrière : se placer sur l'ancien commit, `pnpm install`, puis relancer l'envoi.

## Vérifier

- https://sareer.shuii.net/ : l'ornithoptère vole.
- https://sareer.shuii.net/comment-ca-marche.html : la démonstration et la courbe s'affichent.

Une première visite charge environ 4 Mo, dont 3,8 Mo pour MuJoCo et ONNX Runtime. Ensuite, le navigateur les garde. Par
défaut, Cloudflare ne met pas les `.wasm` en cache : chaque nouveau visiteur les prend donc sur le VPS.

## Essayé

Le 27 décembre 2026, avec Caddy 2.11.9 dans Docker sur la machine de développement, en HTTP : les deux pages, la
compression, la durée de conservation et l'erreur 404. Pas essayé : l'envoi vers le VPS, le certificat et Cloudflare.
