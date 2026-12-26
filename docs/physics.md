# Hypothèses physiques

Unités SI. Repère : x avant, y gauche, z haut. Le modèle est `models/ornithopter.xml`.
Règle du projet : aucun de ces paramètres n'est ajusté en silence pour que ça vole.

## Milieu

| Paramètre | Valeur | Justification |
|---|---|---|
| Densité de l'air | 1,225 kg/m³ | Atmosphère standard ISA, niveau de la mer, 15 °C. L'air d'Arrakis n'est pas connu : on prend la Terre. |
| Viscosité dynamique | 1,789·10⁻⁵ Pa·s | ISA, 15 °C. La doc MuJoCo parle de viscosité « cinématique », mais le code 4.2.0 ne la multiplie pas par la densité : c'est bien la valeur dynamique qu'il faut. |
| Gravité | 9,81 m/s² | Terre. |

## Engin

| Paramètre | Valeur | Justification |
|---|---|---|
| Masse totale | 0,300 kg (poids 2,943 N) | Échelle d'un pigeon : 301 à 314 g pour les oiseaux mesurés par [Dial et Biewener](https://cob.silverchair.com/jeb/article-pdf/3381492/jexbio_176_1_31.pdf). |
| Envergure | 1,00 m | 2 × (0,05 m de demi-largeur d'épaule + 0,45 m d'aile). Choix de conception : ailes longues et fines comme dans le film. C'est plus qu'un pigeon ; la masse reste la même. |
| Ailes | 8 ellipsoïdes de 0,45 × 0,06 × 0,002 m | Choix de conception, d'après le film. Surface 0,0212 m² par aile, 0,170 m² au total. |
| Masse d'une aile | 0,0072 kg | Choix de conception : 340 g/m², densité 255 kg/m³, de l'ordre du balsa ou d'une structure carbone et film. |
| Corps | ellipsoïde 0,40 × 0,07 × 0,07 m, 0,2424 kg | Le reste de la masse, réparti uniformément. |
| Épaules | x = ±0,10 m (z = 0,065 m) et ±0,05 m (z = 0), y = ±0,05 m | Moyeux rapprochés, comme dans le film. L'étagement en hauteur sépare les ailes voisines. |
| Axe de rotation de l'aile | mi-corde | Simplification : le centre de l'aile, où MuJoCo applique la force, ne bouge pas quand l'aile pivote. |
| Collisions | désactivées | Le jeu entre ailes est testé pour le battement nominal : 29 mm au minimum à ±35°. Les butées gardent chaque groupe dans sa moitié (avant ou arrière). Des ailes voisines commandées séparément pourraient encore se toucher. |

## Coefficients aérodynamiques

`fluidcoef="0.5 0.25 1.5 1.0 1.0"` : valeurs par défaut de MuJoCo (traînée de face, traînée effilée, traînée
angulaire, portance de Kutta, Magnus). Elles ne sont **pas calibrées** pour cette aile.

Ce que le [modèle ellipsoïde](https://mujoco.readthedocs.io/en/4.2.0/computation/fluid.html) ne représente pas :

- **Aucun sillage ni vitesse induite.** L'air est immobile à chaque instant. La théorie du disque actuateur donne ici
  un souffle vers le bas d'environ 2 m/s, pour une aile à environ 9 m/s au plus en son centre. L'angle d'attaque réel serait donc
  plus faible : **le modèle est optimiste** sur ce point.
- **Aucune interaction** entre ailes voisines. Avec 8 ailes serrées, c'est un point optimiste de plus.
- **Aucun tourbillon de bord d'attaque**, qui augmente la portance des vraies ailes battantes : pessimiste.
- **Force calculée à la vitesse du centre de l'aile**, pas intégrée le long de l'envergure : sous-estime la moyenne
  de v² (d'environ 17 % autour de l'articulation, corps fixe).
- **Masse ajoutée partielle.** Le code 4.2.0 passe `NULL` pour l'accélération dans `mj_addedMassForces` : le terme en
  accélération n'est pas appliqué.

Ces effets ne se compensent pas forcément. La marge réelle n'est pas connue à mieux que quelques dizaines de pour cent.

## Battement

Battement de type vol stationnaire, plan horizontal. Pour le groupe avant (ailes 1 et 2) :

- battement : `φ(t) = C + Φ sin(2πft)`, positif vers l'avant, avec `C = 50°` (aile 1) ou `33°` (aile 2) ;
- rotation : `θ(t) = 90° − (90° − α) · tanh(k cos(2πft)) / tanh(k)`.

Le groupe arrière est le miroir du groupe avant : `−φ(t)` et `180° − θ(t)`. Les centres `C` déploient les ailes en
éventail et gardent chaque groupe dans sa moitié.

`α` est l'angle entre la corde et l'horizontale à mi-course. L'aile se retourne à chaque demi-battement : à angle fixe,
un battement symétrique ne donne aucune portance moyenne (testé avec α = 90°).

`k = 2` est un choix a priori, sans mesure derrière. La portance y est peu sensible (portance / poids à 12 Hz, ±60°, 40°, mesurée sur
la première version à 4 ailes) : 1,32 pour k = 0,5 et 1,38 pour k = 5.

Plage de fréquences testée : 4 à 14 Hz, autour des 8,6 Hz mesurés chez le pigeon (même source que la masse).

## Actionneurs

Asservissements de position idéaux, **sans limite de couple ni élasticité**. Amortissement critique (`kv = 2 √(kp I)`).

- Battement : `I = 4,4·10⁻⁴ kg·m²`, bande passante de 150 Hz (dix fois le battement le plus rapide), donc `kp = I ω²`.
  L'amplitude réelle suit la consigne à 0,5 % près.
- Rotation : l'inertie est minuscule (`1,3·10⁻⁶ kg·m²`), c'est l'effort de l'air qui dimensionne. `kp = 6 N·m/rad` garde
  l'écart à la consigne autour de 10°. La portance y est un peu sensible : lors des essais, ±3 % environ pour un `kp`
  doublé ou divisé par deux.

## Mesure de la portance

- Le corps est tenu par une soudure (`hold`), qui dérive de moins de 0,1 mm.
- 5 cycles d'établissement, puis moyenne sur 10 cycles.
- Portance = composante z de la force totale du fluide (`qfrc_fluid[2]`, joint libre).
- Recoupement : poids moins force moyenne du support. Écart maximal 0,04 N sur 330 réglages ; il tend vers zéro
  avec le pas de temps, donc c'est une erreur d'intégration.
- Pas de temps 0,5 ms : portance, couple et puissance à moins de 1 % des valeurs à 0,05 ms.
- `actuator_force` brut surestime le couple avec `implicitfast` (écart `kv·Δv`, facteur 2 environ dans notre cas) ; le script corrige.

## Résultats

Tableau complet : [lift_sweep.csv](lift_sweep.csv). Graphique :

![Portance moyenne sur poids selon la fréquence, l'amplitude et l'angle](lift_sweep.png)

- **La portance dépasse le poids** pour 53 réglages sur 330. Le meilleur angle de la grille est toujours 40°.
- Réglage retenu (`models/gait.json`) : 10 Hz, ±35°, 40°, soit **1,27 fois le poids**, corps fixé comme corps libre.

| Fréquence (±35°, 40°) | Corps fixé | Corps libre, altitude maintenue |
|---|---|---|
| 8 Hz | 0,81 | 0,81 |
| 9 Hz | 1,03 | 1,03 |
| **10 Hz** | **1,27** | **1,27** |
| 11 Hz | 1,53 | 1,53 |
| 12 Hz | 1,82 | 1,82 |

- **Puissance irréaliste pour un oiseau** : 160 W mécaniques positifs à 10 Hz, soit 530 W par kg d'engin, et 1,1 N·m de
  couple par aile. Le disque actuateur donne quelques watts au minimum pour cette masse et cette surface balayée.
- **Stable sans pilote dans ce modèle.** Lâché avec une rotation de 1 rad/s sur chaque axe, l'engin s'incline de 1° au
  plus (relevé chaque seconde), puis se redresse, sur 10 s simulées. Il monte, car la portance dépasse le poids :
  l'altitude, elle, n'est pas contrôlée. Mesure ponctuelle, non versionnée.

## Secousses du corps et évolution de la géométrie

| Version | Réglage | Portance / poids, corps libre | Puissance positive | Sans pilote |
|---|---|---|---|---|
| 4 ailes en phase | 12 Hz, ±60° | 1,03 (1,38 corps fixé) | 140 W | secoué : ±1,2 m/s, 17° de tangage |
| 4 ailes, groupes en miroir | 12 Hz, ±60° | 1,38 | 140 W | roulis croissant, 24° à 4,5 s |
| **8 ailes, proportions du film** | 10 Hz, ±35° | **1,27** | 160 W | **stable** |

Des ailes en phase font reculer le corps à chaque battement et la portance chute. Avec deux groupes en miroir, les
forces horizontales s'annulent, à condition que les deux groupes aient les mêmes hauteurs : sinon elles forment un
couple qui fait tanguer le corps.

## Tolérance du test Python / WASM

Mêmes commandes, 2 000 pas (1 s, 10 battements), corps fixé puis libre (avec une petite rotation initiale), échantillonnés tous les 20 pas.

| Grandeur | Écart mesuré | Tolérance |
|---|---|---|
| `qpos` (m, rad) | 2·10⁻¹⁵ | 10⁻¹⁰ |
| `qvel` (m/s, rad/s) | 4·10⁻¹³ | 10⁻⁸ |
| Portance (N) | 6·10⁻¹⁴ | 10⁻⁸ |

L'écart mesuré est celui de l'arrondi en double précision : compilateur et fonctions mathématiques diffèrent. La
tolérance laisse au moins quatre ordres de grandeur pour un autre processeur ou navigateur, et reste très en dessous de tout effet
physique : une différence de modèle, de version ou d'intégrateur la dépasse largement. Elle vaut sans contact ; avec
des contacts, l'écart peut croître beaucoup plus vite et il faudra la revoir.
