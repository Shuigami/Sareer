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
| Ailes | 8 ailes au contour elliptique de 0,45 × 0,06 m, épaisses de 0,002 m, en 5 tranches soudées | Choix de conception, d'après le film. Découpage : voir « Ailes en tranches ». Surface 0,0212 m² par aile, 0,170 m² au total. |
| Masse d'une aile | 0,0072 kg | Choix de conception : 340 g/m², densité 255 kg/m³, de l'ordre du balsa ou d'une structure carbone et film. |
| Corps | ellipsoïde 0,40 × 0,07 × 0,07 m, 0,2424 kg | Le reste de la masse, réparti uniformément. |
| Épaules | x = ±0,10 m (z = 0,065 m) et ±0,05 m (z = 0), y = ±0,05 m | Moyeux rapprochés, comme dans le film. L'étagement en hauteur sépare les ailes voisines. |
| Axe de rotation de l'aile | mi-corde | Simplification : le centre de l'aile, où MuJoCo applique la force, ne bouge pas quand l'aile pivote. |
| Collisions | désactivées | Le jeu entre ailes est testé pour le battement nominal : 19 mm au minimum à ±35°. Les butées gardent chaque groupe dans sa moitié (avant ou arrière). Des ailes voisines commandées séparément pourraient encore se toucher. |

## Coefficients aérodynamiques

`fluidcoef="0.5 0.25 1.5 1.0 1.0"` : valeurs par défaut de MuJoCo (traînée de face, traînée effilée, traînée
angulaire, portance de Kutta, Magnus). Elles ne sont **pas calibrées** pour cette aile.

Ce que le [modèle ellipsoïde](https://mujoco.readthedocs.io/en/4.2.0/computation/fluid.html) ne représente pas :

- **Aucun sillage ni vitesse induite.** L'air est immobile à chaque instant. Le souffle vers le bas, estimé
  à 1,6 m/s, réduit l'angle d'attaque réel : **le modèle est optimiste** sur ce point. Voir « Souffle induit ».
- **Aucune interaction** entre ailes voisines. Avec 8 ailes serrées, c'est un point optimiste de plus.
- **Aucun tourbillon de bord d'attaque**, qui augmente la portance des vraies ailes battantes : pessimiste.
- **Masse ajoutée partielle.** Le code 4.2.0 passe `NULL` pour l'accélération dans `mj_addedMassForces` : le terme en
  accélération n'est pas appliqué.

Ces effets ne se compensent pas forcément. La marge réelle n'est pas connue à mieux que quelques dizaines de pour cent.

## Souffle induit

En vol stationnaire, les ailes battent dans l'air qu'elles poussent vers le bas. MuJoCo l'ignore. On l'estime par la
théorie du disque actuateur, `v = κ √(T / 2ρA)`, avec `T` la portance et `A = 0,70 m²` l'aire balayée vue de dessus
(union des secteurs des 8 ailes à ±35°). `κ = 1` est l'idéal ; `κ = 1,2` est notre hypothèse centrale, non sourcée pour
cette géométrie ; `κ = 1,5` est un cas défavorable. On impose ce souffle avec `opt.wind`, uniforme et constant.

Portance / poids à 10 Hz, ±35°, corps fixé :

| Angle | 0 m/s | 1 m/s | 1,5 m/s | 2 m/s | 2,5 m/s |
|---|---|---|---|---|---|
| **40°** (retenu) | 1,56 | 1,31 | 1,14 | 0,94 | 0,72 |
| 50° | 1,53 | 1,39 | 1,28 | 1,14 | 0,97 |

Point d'équilibre, où le souffle correspond à la portance qu'il laisse, à 40° :

| | κ = 1 | **κ = 1,2** | κ = 1,5 |
|---|---|---|---|
| Souffle | 1,4 m/s | **1,6 m/s** | 1,9 m/s |
| Portance / poids | 1,17 | **1,08** | 0,97 |

**Le souffle seul coûte donc environ 30 % de la portance.**

### Coefficients comparés à des mesures

Coefficients du modèle, mesurés sur une aile en rotation à vitesse constante. L'aile atteint un nombre de Reynolds
d'environ 35 000 en son milieu.

| Source | Portance, 40° | Traînée, 40° | Souffle inclus dans la mesure |
|---|---|---|---|
| Notre modèle | 0,99 | 1,02 | non |
| [Plaque en courant uniforme](https://arxiv.org/abs/2302.09602), Re 20 000 à 50 000 | 1,19 | 1,02 | non |
| [Plaque en rotation](https://link.springer.com/article/10.1007/s00348-008-0596-z), à l'échelle d'un pigeon | 1,44 (maximum) | non relevée | oui, le sien |
| Aile de pigeon en rotation, même source | 1,64 (maximum) | non relevée | oui, le sien |

Nos valeurs par défaut sous-estiment la portance de 17 % au moins. La traînée est juste à 40°, mais pas ailleurs : elle
vaut environ 1 dès 10°, contre 0,24 mesuré sur la plaque.

En multipliant la portance de Kutta par 1,2 pour retrouver la plaque en courant uniforme, puis en ajoutant le souffle
(κ = 1,2), on obtient **1,31 fois le poids**, notre meilleure estimation. Elle ignore toujours les échanges détaillés
entre ailes voisines.

### Décision : ne pas corriger le modèle

- Les deux erreurs sont de sens opposés. Le modèle donne 1,56, la meilleure estimation 1,31 : il reste **optimiste
  d'environ 20 %**, mais l'engin porte dans les deux cas.
- Corriger la portance sans le souffle rendrait le modèle plus optimiste encore. Un souffle constant serait faux dès que
  l'engin monte, descend ou change de battement.
- Le pilote devra tenir malgré cette incertitude : l'entraînement devra faire varier un vent vertical de 0 à 2 m/s.
- Un angle de 50° résiste mieux au souffle (1,22 au lieu de 1,08 pour κ = 1,2). Le réglage reste à 40° ; le pilote pourra choisir.

À revoir si le pilote entraîné n'a pas de marge de portance.

## Ailes en tranches

Une aile est faite de 5 ellipsoïdes soudés, côte à côte dans l'envergure. Chaque tranche a l'aire et la masse de la
bande correspondante de l'ellipse de 0,45 × 0,06 m : contour, surface et masse totale sont ceux d'une aile en un bloc.

Pourquoi : pour un ellipsoïde qui tourne, MuJoCo calcule la traînée avec la plus grande dimension perpendiculaire à
l'axe, et le coefficient `slender` (0,25) y mêle l'envergure. Une aile en un bloc qui pivote à 113 rad/s (le pic du
battement) subit ainsi 0,51 N·m, contre 0,003 N·m environ pour une plaque de 6 cm de corde (intégrale de `½ρC_d v²`,
`C_d = 2`). La moitié de la puissance mesurée venait de là. Des tranches courtes réduisent cet artefact, et chaque
tranche est calculée à sa propre vitesse, donc v² est mieux intégré le long de l'envergure.

À 10 Hz, ±35°, 40°, sans ressort ni limite (essai avec l'ancien intégrateur) :

| Tranches par aile | Portance / poids | Puissance positive |
|---|---|---|
| 1 (ancien modèle) | 1,27 | 174 W |
| 3 | 1,58 | 91 W |
| **5** | **1,58** | **87 W** |
| 9 | 1,59 | 87 W |

**Cette correction augmente la portance de 25 %.** Elle vient de l'intégration de v², pas d'un coefficient ajusté.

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

Asservissements de position. Gain et amortissement critique (`kv = 2 √(kp I)`) :

- Battement : `I = 4,62·10⁻⁴ kg·m²`, bande passante de 150 Hz (dix fois le battement le plus rapide), donc `kp = I ω²`.
  L'amplitude réelle suit la consigne à 1 % près.
- Rotation : l'inertie est minuscule (`1,5·10⁻⁶ kg·m²`), c'est l'effort de l'air qui dimensionne. `kp = 6 N·m/rad`.

### Limites

| Limite | Valeur | Justification |
|---|---|---|
| Couple de battement | ±0,5 N·m | Couple de blocage d'un micro-servo du commerce, le [KST X08H Plus](https://www.buddyrc.com/products/kst-x08h-plus-digital-servo-8-4v-0-09s-5-3kg-cm-73oz-in) : 5,3 kg·cm, soit 0,52 N·m. |
| Couple de rotation | ±0,1 N·m | Hypothèse : un moteur cinq fois plus faible. Le besoin est de 0,033 N·m. |
| Puissance mécanique | 75 W pour tout l'engin | Hypothèse : 75 g de moteurs (un quart de la masse) à 1 kW/kg. De petits moteurs sont annoncés vers [3 kW/kg](https://hobbyking.com/hextronik-20g-brushless-outrunner-motor-2300kv.html) (électrique, valeur du vendeur) ; on divise par trois pour les engrenages et les pertes. |

Les couples sont dans le MJCF (`forcerange`). **La puissance n'y est pas** : un actionneur de position ne sait pas la
borner. Elle est mesurée, et testée pour le battement nominal. Le futur environnement d'apprentissage devra la surveiller.

Limite de l'argument : ce servo tourne au plus à 11,6 rad/s (0,09 s pour 60°), et le battement en demande 38. Il
faudrait un moteur d'une autre conception. Aucun moteur précis n'a été choisi, et la masse du corps n'est pas détaillée.

### Ressort à l'épaule

Ressort de 1,8 N·m/rad centré sur le battement de chaque aile, accordé sur 10 Hz (`k ≈ I (2πf)²`). Il stocke l'énergie
de freinage de l'aile et la rend. Hypothèse : ressort parfait, sans masse ni pertes.

| À 10 Hz, ±35°, 40° | Portance / poids | Couple max | Puissance positive |
|---|---|---|---|
| Sans ressort, sans limite | 1,57 | 1,11 N·m | 86 W |
| Sans ressort, avec limites | **−0,61** | 0,50 N·m | 35 W |
| **Avec ressort et limites** | **1,56** | **0,38 N·m** | **52 W** |

- **Le ressort est indispensable** : sans lui, l'aile n'atteint que ±20°, en retard sur sa rotation, et pousse vers le bas.
- Le résultat change peu entre 1,4 et 2,2 N·m/rad (52 à 55 W, même portance). À 1 N·m/rad, l'engin ne porte plus.

## Mesure de la portance

- Le corps est tenu par une soudure (`hold`), qui dérive de moins de 0,1 mm.
- 5 cycles d'établissement, puis moyenne sur 10 cycles.
- Portance = composante z de la force totale du fluide (`qfrc_fluid[2]`, joint libre).
- Recoupement : poids moins force moyenne du support. Écart maximal 5·10⁻⁸ N sur 330 réglages.
- Intégrateur `Euler`, pas de temps 0,25 ms : portance, couple et puissance à moins de 1 % des valeurs à 0,05 ms.
  À 0,5 ms, la commande de rotation vibre et fausse la puissance (+17 %).
- `implicitfast`, utilisé avant, coûte 13 fois plus cher dans le navigateur avec 41 formes, et `actuator_force` n'y est
  pas le couple appliqué. Avec `Euler`, il l'est.
- Puissance positive : somme par moteur. Un moteur ne peut pas utiliser l'énergie rendue par un autre.

## Résultats

Tableau complet : [lift_sweep.csv](lift_sweep.csv). Graphique :

![Portance moyenne sur poids selon la fréquence, l'amplitude et l'angle](lift_sweep.png)

- **La portance dépasse le poids** pour 26 réglages sur 330, limites de couple comprises. Le meilleur angle est 40°
  partout où l'engin porte.
- Réglage retenu (`models/gait.json`) : 10 Hz, ±35°, 40°, soit **1,56 fois le poids**, corps fixé comme corps libre.

| Fréquence (±35°, 40°) | Portance / poids | Puissance positive |
|---|---|---|
| 8 Hz | 1,01 | 34 W |
| 9 Hz | 1,27 | 40 W |
| **10 Hz** | **1,56** | **52 W** |
| 11 Hz | 1,88 | 71 W |
| 12 Hz | −0,55 | 96 W |

- **Décrochage brutal au-delà de 11 Hz** : le couple sature, l'aile prend du retard et la portance s'inverse. C'est l'effet
  voulu des limites. Le pilote devra rester en dessous.
- **Puissance crédible pour un drone, pas pour un oiseau** : 52 W, soit 170 W par kg d'engin, contre 16 W/kg pour un
  [pigeon en vol lent](https://cob.silverchair.com/jeb/article-pdf/204/3/495/2609498/jexbio_204_3_495.pdf). Le disque actuateur donne quelques watts au minimum pour cette masse et cette surface balayée.
- **Stable sans pilote dans ce modèle.** Lâché avec une rotation de 1 rad/s sur chaque axe, l'engin s'incline de 8° au
  plus, puis se redresse, sur 10 s simulées. Il monte, car la portance dépasse le poids :
  l'altitude, elle, n'est pas contrôlée. Mesure ponctuelle, non versionnée.

## Secousses du corps et évolution de la géométrie

| Version | Réglage | Portance / poids, corps libre | Puissance positive | Sans pilote |
|---|---|---|---|---|
| 4 ailes en phase | 12 Hz, ±60° | 1,03 (1,38 corps fixé) | 140 W | secoué : ±1,2 m/s, 17° de tangage |
| 4 ailes, groupes en miroir | 12 Hz, ±60° | 1,38 | 140 W | roulis croissant, 24° à 4,5 s |
| 8 ailes, proportions du film | 10 Hz, ±35° | 1,27 | 160 W | stable |
| **8 ailes en tranches, ressort et limites** | 10 Hz, ±35° | **1,56** | **52 W** | **stable** |

Les trois premières puissances supposent que les moteurs se partagent l'énergie rendue ; par moteur, la troisième vaut 174 W.

Des ailes en phase font reculer le corps à chaque battement et la portance chute. Avec deux groupes en miroir, les
forces horizontales s'annulent, à condition que les deux groupes aient les mêmes hauteurs : sinon elles forment un
couple qui fait tanguer le corps.

## Critère de réussite du vol stationnaire

Fixé avant l'entraînement, pour ne pas l'adapter aux résultats. Code : `training/hover.py`. Toute modification
ultérieure doit être écrite ici, avec sa raison et les résultats de l'ancien critère.

Un vol dure 12 s : 2 s pour rattraper l'état initial, non jugées, puis **10 s de tenue**. Un seul échantillon hors
limites pendant la tenue fait échouer le vol.

| Grandeur | Limite | Justification |
|---|---|---|
| Distance à la cible | 0,25 m | Un quart de l'envergure. |
| Vitesse | 0,5 m/s | Le battement seul fait osciller le corps de 0,1 m/s : la limite juge le pilote, pas le battement. |
| Inclinaison | 15° | Laisse 2,5 m/s² d'accélération latérale pour corriger, tout en restant visiblement à plat. |
| Cap | ±30° | L'engin ne doit pas tourner sur lui-même. |
| Puissance positive moyenne | 75 W | Budget des moteurs, voir « Limites ». |

État initial, tiré uniformément : ±0,1 m et ±0,3 m/s par axe, inclinaison de 0 à 10° dans une direction quelconque, ±1 rad/s par axe.
Un vent vertical vers le bas, de 0 à 2 m/s, constant pendant le vol, représente le souffle induit et son incertitude.

**Deux examens de 100 vols, toujours les mêmes, dont 95 réussis au moins à chacun** :

- « calme » : sans vent latéral ;
- « vent » : en plus, un vent horizontal constant de 0 à 1 m/s, de direction quelconque. Ajouté après que le contrôleur
  classique a réussi l'examen calme à 100 %, et avant tout entraînement de l'IA. Au-delà d'environ 1,5 m/s, l'inclinaison
  permise ne suffirait plus.

Leurs graines (2026, 2027) sont réservées : ne jamais entraîner avec. Avec 95 succès sur 100, le vrai taux de réussite est entre 89 et 98 % environ (intervalle à 95 %).

- **Le critère exige un pilote.** Battement constant, 0 vol réussi sur 300 (8 Hz 40°, 9 Hz 40°, 9 Hz 50°) : l'engin est
  stable, mais s'éloigne toujours trop. Mesure ponctuelle, non versionnée ; un test en rejoue un vol.
- **La portance suffit** dans le pire vent : à 2 m/s, 10 Hz, ±35° et 50°, 1,14 fois le poids pour 61 W.
- **Les examens sont faisables** : le contrôleur classique les réussit, voir plus bas.
- Non couvert : rafales, bruit des capteurs, retard de commande.

## Environnement d'entraînement

Code : `training/hover_env.py`. Le pilote décide 50 fois par seconde. Entre deux décisions, les commandes glissent
linéairement de l'ancienne à la nouvelle, et la phase du battement est intégrée : les moteurs ne voient pas de saut.

### Commandes

| Commande | Plage | Effet mesuré à 10 Hz, ±30°, 45°, corps fixé |
|---|---|---|
| Fréquence | 9 à 10,5 Hz | portance ; reste sous le décrochage de 11 à 12 Hz |
| Amplitude | ±25 à ±35° | portance |
| Angle d'aile | 35 à 55° | portance, résistance au souffle |
| Roulis : amplitude gauche contre droite | ±15 % | 276 mN·m |
| Tangage : amplitude arrière contre avant | ±15 % | 275 mN·m |
| Lacet : aller plus rapide que le retour, inversé de l'autre côté | ±0,1 | 119 mN·m |

- Lacet : incliner différemment les ailes gauches et droites ne donne que 3 mN·m. Dans le modèle, la traînée dépend à peine
  de l'angle (voir « Coefficients comparés à des mesures »). On joue donc sur la vitesse : `sin φ + (ε/2) sin 2φ`.
- L'amplitude de chaque aile est plafonnée à 35°. À pleine amplitude, le roulis et le tangage ne font que réduire un côté.
- Jeu entre ailes : 26 mm au moins aux réglages essayés avec ces plages. Mesure ponctuelle ; les butées, elles, sont
  testées pour toutes les combinaisons extrêmes.

### Observations (23)

Dans le repère du corps : direction de la cible, vitesse, vitesse de rotation, verticale, cap visé ; puis la phase du
battement et la dernière action. Toutes existent aussi dans le navigateur. **Le vent n'est pas observé** : une vraie
machine ne le mesurerait pas, et le pilote doit s'y adapter.

### Récompense et fin

À chaque décision, 1 au plus : position (0,5), vitesse (0,2), inclinaison (0,15), cap (0,15). Chaque terme tombe à la moitié
à la limite du critère de réussite. On retire un peu pour la puissance (0,05 à 75 W) et les changements brusques. Ces poids
sont un choix a priori. Le vol s'arrête à 1,5 m de la cible, à 60° d'inclinaison ou après 12 s.
**La récompense guide l'entraînement ; seul l'examen dit si le pilote est bon.**

Vitesse : environ 1 200 décisions par seconde sur un cœur et 6 400 sur 8 processus (Ryzen 7 9700X), soit 128 fois
le temps réel, sans compter l'apprentissage.

## Contrôleur classique de référence

Code : `training/pid.py`, évalué par `uv run exam.py`. Il reçoit les mêmes observations que l'IA et donne les mêmes
actions : PID d'altitude sur la fréquence et l'amplitude, PID de position qui demande une inclinaison, puis correcteurs
d'inclinaison et de cap. L'angle d'aile reste à 50°.

Une première version, réglée sans vent latéral, réussissait 100 vols sur 100 à l'examen calme mais échouait dès 0,5 m/s
de vent latéral. Les gains ont été cherchés de nouveau avec ce vent : 120 réglages au hasard, triés sur des vols hors
examen, puis figés. Marge : les multiplier tous par 0,7 ne change rien (32 vols sur 32), par 1,4 donne 28 sur 32.

**Le vent latéral est la principale difficulté.** Les ailes offrent beaucoup de prise : 1 m/s pousse avec 0,4 à 0,5 N,
soit 7 à 9° d'inclinaison pour tenir. À 2 m/s il faudrait 17 à 20°, au-delà des 15° du critère.

## Politique apprise (PPO)

Code : `training/train.py`, configuration `training/ppo.json`. Réseau de deux couches de 64 neurones, environ 6 000
paramètres, 3 millions de décisions, vent latéral de 0 à 1 m/s. Environ 14 minutes par graine (Ryzen 7 9700X).
Les politiques sont dans `training/runs/`, hors de git.

Vols réussis sur 100, 95 exigés :

| Pilote | Examen calme | Examen vent |
|---|---|---|
| Contrôleur classique | 99 | 98 |
| PPO, graine 0 | 99 | 98 |
| PPO, graine 1 | 100 | 96 |
| PPO, graine 2 | 100 | 100 |

| Examen vent | Distance max, médiane | Distance max, pire vol | Puissance médiane |
|---|---|---|---|
| Contrôleur classique | 0,05 m | 0,12 m | 39 W |
| PPO, trois graines | 0,03 à 0,05 m | 0,07 à 0,12 m | 39 W |

**L'IA fait jeu égal avec le contrôleur classique, pas mieux** : sur 100 vols, un écart de 2 à 4 n'est pas
significatif. Son intérêt est d'avoir appris sans qu'on lui donne de règle de pilotage.

**C'est la deuxième tentative.** La première (vols d'entraînement de 12 s, pas d'apprentissage constant) était reçue à
l'examen calme (96, 97, 98) et recalée à l'examen vent (85, 91, 90). Sur des vols hors examen, presque tous les échecs
arrivaient entre 2,0 et 2,4 s : la politique finissait son rattrapage trop tard. Les vols d'entraînement ont été raccourcis
à 4 s, pour voir trois fois plus de départs, et le pas d'apprentissage décroît jusqu'à zéro. Le changement a été validé hors
examen (391 vols sur 400, contre 392 pour le contrôleur classique), puis figé avant l'examen. Critère inchangé.

### Étapes de l'apprentissage

`train.py` garde la politique toutes les 20 480 décisions. La page en montre quatre, plus l'IA finale, exportées par
`training/export_stages.py`. La graine 2 a été réentraînée pour les obtenir. Chaque étape vole 100 fois 12 s, avec le vent de
l'examen « vent » mais des départs hors examen :

| Vol simulé | Engins gardés | Durée médiane | Vols réussis selon le critère |
|---|---|---|---|
| Aucun | 0 | 1,2 s | 0 |
| 27 min | 16 | 2,9 s | 1 |
| 41 min | 55 | 12 s | 3 |
| 1 h 36 | 100 | 12 s | 58 |
| 16 h 40 (IA du site) | 100 | 12 s | 97 |

Un engin est compté perdu à 1,5 m, à 60°, ou quand son corps touche le sable de la page, 0,47 m sous le point visé. La physique
ignore le sable : la page arrête simplement le vol. Les étapes ont été choisies pour que la progression se voie.

## Tolérance du test Python / WASM

Mêmes commandes, 2 000 pas (0,5 s, 5 battements), corps fixé puis libre (avec une petite rotation initiale), échantillonnés tous les 20 pas.

| Grandeur | Écart mesuré | Tolérance |
|---|---|---|
| `qpos` (m, rad) | 2·10⁻¹⁵ | 10⁻¹⁰ |
| `qvel` (m/s, rad/s) | 1·10⁻¹² | 10⁻⁸ |
| Portance (N) | 8·10⁻¹⁴ | 10⁻⁸ |

L'écart mesuré est celui de l'arrondi en double précision : compilateur et fonctions mathématiques diffèrent. La
tolérance laisse au moins quatre ordres de grandeur pour un autre processeur ou navigateur, et reste très en dessous de tout effet
physique : une différence de modèle, de version ou d'intégrateur la dépasse largement. Elle vaut sans contact ; avec
des contacts, l'écart peut croître beaucoup plus vite et il faudra la revoir.

## Export ONNX et tolérance de la politique

`training/export_onnx.py` exporte la politique de la graine 2, celle qui a le mieux réussi les examens, vers
`models/hover_policy.onnx` (26 ko, versionné : le site en a besoin). Le fichier contient le réseau et le bornage des
actions à [-1, 1]. La normalisation des observations n'y est pas : elle est faite de constantes fixes dans
`hover_env.py`, à reproduire à l'identique côté web.

Le test `web/tests/policy.test.ts` compare les actions de Python et d'onnxruntime-web sur 600 observations : 300 tirées de
5 vols avec vent, hors examen, et les mêmes multipliées par 10 pour exercer le bornage.

| Grandeur | Écart mesuré | Tolérance |
|---|---|---|
| Action (sans unité, dans [-1, 1]) | 6·10⁻⁷ | 10⁻⁵ |

Le réseau calcule en simple précision, dont l'arrondi est d'environ 10⁻⁷ : l'écart mesuré n'est que cet arrondi. La
tolérance laisse un facteur 17 pour un autre processeur ou navigateur. Elle correspond au plus à 10⁻⁵ Hz sur la
fréquence et à 10⁻⁴ degré sur l'angle d'aile, sans effet physique.

## Vol piloté dans le navigateur

`web/src/flight.ts` reproduit la boucle de `hover_env.py` : mêmes observations, même glissement des commandes, une
décision toutes les 20 ms. Un vol complet de 12 s avec vent, hors examen, est rejoué par le test et comparé à Python.

| Grandeur | Écart mesuré | Tolérance |
|---|---|---|
| Position (m) et quaternion du corps, sur 12 s | 4·10⁻⁸ | 10⁻⁶ |

L'écart vient de l'arrondi en simple précision du réseau. Il ne grandit pas, car le pilote corrige sans cesse. La tolérance
d'un micromètre laisse un facteur 20 et reste sans effet sur le vol.

**Critère atteint** : les 200 départs des deux examens, volés avec le code web (WASM, sous Node) et jugés par
`training/hover.py`, donnent 100 sur 100 à chacun, comme en Python. Mesure faite une fois, hors des tests. Sur 40 vols
au hasard de 60 s, aucun engin perdu ; un seul est sorti brièvement des limites après les 2 premières secondes.

La page tire un départ et un vent au hasard dans les bornes de l'examen « vent ». Elle vérifie position, vitesse,
inclinaison et cap toutes les 20 ms, mais pas la puissance. « Sur place depuis » repart de zéro à chaque écart.
Temps réel vérifié sur la machine de dev : 8,0 s simulées en 8,0 s.

### Vent réglable sur la page

On peut changer en plein vol la force (0 à 3 m/s) et la direction du vent horizontal ; le vent vertical du vol ne change
pas. L'IA s'est entraînée avec un vent constant de 1 m/s au plus : un vent plus fort, ou qui change, sort de ce qu'elle a
appris. Mesure faite une fois, sur 24 vols par force : calme pendant 3 s, vent d'un coup pendant 5 s, puis demi-tour
brutal du vent pendant 5 s.

| Vent (m/s) | Engins perdus sur 24 |
|---|---|
| 0,5 à 1,5 | 0 |
| 2 | 3 |
| 3 | 15 |

Dès 1 m/s, un changement aussi brutal fait toujours sortir un moment des limites du critère, ce qui remet « Sur place
depuis » à zéro.
