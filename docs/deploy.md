# Mise en ligne

Le site est un dossier de fichiers. Sur le VPS, il a son propre petit Caddy dans Docker (`/srv/sareer`), comme les autres
projets. Le Caddy partagé (`/srv/proxy`), seul à écouter sur 80 et 443, lui relaie sareer.shuii.net et s'occupe du HTTPS.
Le nom de domaine passe par Cloudflare.

## La première fois

1. Envoyer le site (ci-dessous), puis copier `deploy/compose.yml` et `deploy/Caddyfile` dans `/srv/sareer`.
2. Dans `/srv/sareer` : `docker compose up -d`.
3. Sauvegarder `/srv/proxy/Caddyfile`, puis ajouter à la fin le contenu de `deploy/proxy.Caddyfile`. Écrire dans le fichier
   existant (`cat >>`), sans le remplacer : Docker monte ce fichier-là, et un fichier neuf resterait invisible.
4. Dans `/srv/proxy`, vérifier puis recharger. Les autres sites ne sont pas coupés :
   `docker compose exec caddy caddy validate --config /etc/caddy/Caddyfile`, puis la même commande avec `reload`.

Pour annuler : retirer le bloc de `/srv/proxy/Caddyfile`, recharger, puis `docker compose down` dans `/srv/sareer`.

Au 27 décembre 2026, l'adresse répond 525 : Cloudflare joint un serveur, mais sans connexion sécurisée possible. C'est
attendu tant que le Caddy partagé ne connaît pas ce site. Si l'erreur reste, il n'a pas obtenu son certificat : regarder
ses journaux.

## À chaque version

Dans `web/`, sur `main` à jour :

```sh
node deploy.mjs                               # teste, construit et compresse, sans rien envoyer
node deploy.mjs moi@serveur:/srv/sareer/site  # fait la même chose, puis envoie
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

Le 27 décembre 2026, avec deux Caddy 2.11.9 dans Docker sur la machine de développement, en HTTP : les deux pages, la
compression, la durée de conservation et l'erreur 404. Pas essayé : l'envoi vers le VPS, le certificat et Cloudflare.
