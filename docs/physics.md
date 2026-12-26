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
| Envergure | 0,70 m | 2 × (0,05 m de demi-largeur d'épaule + 0,30 m d'aile). Choix de conception, ordre de grandeur d'un pigeon. |
| Aile | ellipsoïde 0,30 × 0,10 × 0,002 m | Choix de conception. Surface 0,0236 m² par aile, 0,094 m² au total. |
| Masse d'une aile | 0,008 kg | Choix de conception : 340 g/m², densité 255 kg/m³, de l'ordre du balsa ou d'une structure carbone et film. |
| Corps | ellipsoïde 0,52 × 0,048 × 0,048 m, 0,268 kg | Le reste de la masse, réparti uniformément. Long comme celui d'une libellule, pour écarter les paires d'ailes (voir « Secousses du corps »). |
| Épaules | x = ±0,24 m, y = ±0,05 m, z = 0,04 m | Écart minimal retenu pour que les ailes avant et arrière ne se croisent pas jusqu'à ±70°. |
| Axe de rotation de l'aile | mi-corde | Simplification : le centre de l'aile, où MuJoCo applique la force, ne bouge pas quand l'aile pivote. |
| Collisions | désactivées | Le jeu entre ailes est testé pour le battement nominal : 96 mm entre avant et arrière à ±60°, 22 mm à ±70°. Les butées de battement (50° vers l'autre paire, 90° vers l'extérieur) limitent le risque, mais ne garantissent rien si les ailes sont commandées séparément. |

## Coefficients aérodynamiques

`fluidcoef="0.5 0.25 1.5 1.0 1.0"` : valeurs par défaut de MuJoCo (traînée de face, traînée effilée, traînée
angulaire, portance de Kutta, Magnus). Elles ne sont **pas calibrées** pour cette aile.

Ce que le [modèle ellipsoïde](https://mujoco.readthedocs.io/en/4.2.0/computation/fluid.html) ne représente pas :

- **Aucun sillage ni vitesse induite.** L'air est immobile à chaque instant. La théorie du disque actuateur donne ici
  un souffle vers le bas d'environ 2 m/s, pour une aile à environ 12 m/s au plus en son centre. L'angle d'attaque réel serait donc
  plus faible : **le modèle est optimiste** sur ce point.
- **Aucune interaction** entre ailes avant et arrière.
- **Aucun tourbillon de bord d'attaque**, qui augmente la portance des vraies ailes battantes : pessimiste.
- **Force calculée à la vitesse du centre de l'aile**, pas intégrée le long de l'envergure : sous-estime la moyenne
  de v² (d'environ 17 % autour de l'articulation, corps fixe).
- **Masse ajoutée partielle.** Le code 4.2.0 passe `NULL` pour l'accélération dans `mj_addedMassForces` : le terme en
  accélération n'est pas appliqué.

Ces effets ne se compensent pas forcément. La marge réelle n'est pas connue à mieux que quelques dizaines de pour cent.

## Battement

Battement de type vol stationnaire, plan horizontal. Pour la paire avant :

- battement : `φ(t) = 20° + Φ sin(2πft)`, positif vers l'avant ;
- rotation : `θ(t) = 90° − (90° − α) · tanh(k cos(2πft)) / tanh(k)`.

La paire arrière est le miroir de la paire avant : `−φ(t)` et `180° − θ(t)`. Le centre à 20° écarte les deux paires.

`α` est l'angle entre la corde et l'horizontale à mi-course. L'aile se retourne à chaque demi-battement : à angle fixe,
un battement symétrique ne donne aucune portance moyenne (testé avec α = 90°).

`k = 2` est un choix a priori, sans mesure derrière. La portance y est peu sensible (portance / poids à 12 Hz, ±60°, 40°, mesurée avec le
premier réglage d'asservissement et les ailes en phase) : 1,32 pour k = 0,5 et 1,38 pour k = 5.

Plage de fréquences testée : 4 à 14 Hz, autour des 8,6 Hz mesurés chez le pigeon (même source que la masse).

## Actionneurs

Asservissements de position idéaux, **sans limite de couple ni élasticité**. Gains calculés pour une bande passante de
150 Hz (dix fois le battement le plus rapide) et un amortissement critique : `kp = I ω²`, `kv = 2 I ω`, avec
`I = 2,2·10⁻⁴ kg·m²` en battement et `4·10⁻⁶ kg·m²` en rotation. Le battement réel suit la consigne à 0,5 % près.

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

- **Corps fixé : oui, la portance dépasse le poids** pour 56 réglages sur 330. Le meilleur angle de la grille est toujours 40°.
- Réglage retenu (`models/gait.json`) : 12 Hz, ±60°, 40°, soit **1,38 fois le poids**.
- **Corps libre : même portance**, car les paires en miroir annulent les secousses.

| Fréquence (±60°, 40°) | Corps fixé | Corps libre, altitude maintenue |
|---|---|---|
| 10 Hz | 0,95 | 0,95 |
| 11 Hz | 1,15 | 1,15 |
| **12 Hz** | **1,38** | **1,38** |
| 13 Hz | 1,62 | 1,62 |
| 14 Hz | 1,88 | 1,88 |

- **Puissance irréaliste pour un oiseau** : 140 W mécaniques positifs à 12 Hz, soit 470 W par kg d'engin, et 1,3 N·m de
  couple par aile. Le disque actuateur donne environ 6 W au minimum pour cette masse et cette surface balayée.

## Secousses du corps

La première version battait des quatre ailes en phase, épaules à ±0,08 m. Corps libre, le recul des ailes secouait le
corps et la portance s'effondrait. Options comparées à 12 Hz, ±60°, 40°, altitude maintenue :

| Option | Portance / poids, corps libre | Vitesse horizontale crête à crête | Tangage crête à crête | Jeu entre ailes |
|---|---|---|---|---|
| En phase (première version) | 1,04 | 2,4 m/s | 17° | 74 mm |
| Quart de cycle, même plan | 1,21 | 1,4 m/s | 13° | **se croisent** |
| Opposition, même plan | 1,38 | 0 | 0° | **se croisent** (82 mm) |
| En phase, paires décalées de 0,10 m en hauteur | 1,18 | 2,6 m/s | 3° | 48 mm |
| Opposition, paires décalées de 0,10 m en hauteur | 1,19 | 0,1 m/s | 19° | 8 mm |
| **Opposition, même plan, épaules à ±0,24 m, centre à 20°** | **1,38** | **0** | **0°** | **96 mm** |

L'opposition de phase annule les forces horizontales, à condition que les deux paires soient dans le même plan : sinon
elles forment un couple qui fait tanguer le corps. Il faut alors de la place pour que les ailes ne se croisent pas.
Seule l'option retenue est dans le code ; les autres viennent d'une exploration ponctuelle non versionnée.

**Stabilité sans pilote.** L'annulation est exacte par symétrie, donc fragile. Avec une rotation initiale de
0,1 rad/s, tangage et lacet restent sages pendant 5 s, mais le roulis oscille de plus en plus : environ 1° à 2 s et
jusqu'à 24° à 4,5 s. Un contrôleur est nécessaire.

## Tolérance du test Python / WASM

Mêmes commandes, 2 000 pas (1 s, 12 battements), corps fixé puis libre (avec une petite rotation initiale), échantillonnés tous les 20 pas.

| Grandeur | Écart mesuré | Tolérance |
|---|---|---|
| `qpos` (m, rad) | 2·10⁻¹⁵ | 10⁻¹⁰ |
| `qvel` (m/s, rad/s) | 3·10⁻¹³ | 10⁻⁸ |
| Portance (N) | 4·10⁻¹⁴ | 10⁻⁸ |

L'écart mesuré est celui de l'arrondi en double précision : compilateur et fonctions mathématiques diffèrent. La
tolérance laisse au moins quatre ordres de grandeur pour un autre processeur ou navigateur, et reste très en dessous de tout effet
physique : une différence de modèle, de version ou d'intégrateur la dépasse largement. Elle vaut sans contact ; avec
des contacts, l'écart peut croître beaucoup plus vite et il faudra la revoir.
