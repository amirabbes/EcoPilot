# 🌱 EcoPilot 

**MindShift 3.0 · GDSC ENET'Com · 05-06 décembre 2026**

EcoPilot recommande, pour chaque requête, **le modèle d'IA le plus sobre qui garantit encore la qualité demandée**. Il
s'appuie sur le dataset environnemental fourni (61 modèles, énergie, CO₂, eau, latence et benchmarks).

**Application en ligne : https://ecopilot-39g7.onrender.com** (offre gratuite : le premier chargement peut prendre
environ une minute si le site était en veille).

## Démo vidéo (3 min)

Lien Google Drive : https://drive.google.com/file/d/1Hq71sPhBtdc5gzZ6pdRAC_GzWbDpJxL-/view?usp=sharing

Parcours complet : requête en derja (LLM), image + question avec question proposée automatiquement (VLM), comparaison
des modèles, choix de la région cloud, projection annuelle pour une organisation, puis bilan et plan d'action.

## Présentation (jury)

**▶ [Ouvrir la présentation](https://ecopilot-39g7.onrender.com/presentation/EcoPilot_Presentation.html)** :
présentation HTML animée de 7 minutes (contexte, problématique, utilisateurs cibles, solution, architecture, démo,
limites, conclusion), avec un QR code vers l'application sur la dernière slide.

Touches : → ou Espace pour avancer, ← pour revenir, F pour le plein écran, N pour les notes de l'orateur, V pour
lancer ou mettre en pause la vidéo de démo.

Le fichier est dans [frontend/public/presentation/](frontend/public/presentation/EcoPilot_Presentation.html). Pour
l'ouvrir hors ligne avec la vidéo intégrée, placez `EcoPilot_demo.mp4` (lien Google Drive ci-dessus) dans le même
dossier, puis ouvrez le fichier HTML dans un navigateur. Sans ce fichier vidéo, la slide de démo propose le lien
Google Drive.

**Sommaire** · [Présentation](#présentation-jury) · [Le problème](#le-problème) · [La solution](#la-solution) · [Résultats](#résultats) ·
[Lancer EcoPilot](#lancer-ecopilot-guide) · [Déploiement](#déploiement) · [Structure](#structure) ·
[Limites](#limites) · [Références](#références)

## Le problème

Les entreprises envoient la plupart de leurs requêtes vers un seul modèle haut de gamme « par défaut », souvent un
modèle de raisonnement. Une question simple consomme alors autant qu'un problème difficile. D'après le dataset, une
requête vers GPT-5 (high) consomme en moyenne **environ 9 fois plus d'énergie** que le modèle le plus sobre qui atteint
90 % du meilleur score de la même tâche.

## La solution

EcoPilot analyse d'abord la requête avec un NLP léger, sans LLM :

- il normalise le texte ;
- il détecte la langue (anglais, français, arabe ou derja tunisienne, y compris l'arabizi) ;
- il extrait des signaux indépendants de la langue (code, symboles mathématiques, longueur, image) ;
- il classe la tâche parmi 8 catégories avec un TF-IDF sur n-grammes de caractères et une régression logistique.

Chaque tâche est associée à un benchmark du dataset :

| Tâche | Benchmark |
|---|---|
| Code | LiveCodeBench |
| Mathématiques | AIME 2025 |
| Sciences | GPQA |
| Suivi d'instructions | IFBench |
| Contexte long | AA-LCR |
| Agentique | τ²-Bench |
| Vision | MMMU-Pro |
| Question générale | Intelligence Index |

Le **moteur d'impact** recalcule l'énergie, le CO₂ et l'eau avec les formules de Jegham et al. (2025), à l'origine du
dataset. Il estime aussi l'effet d'une consigne de concision (Hoxha et al., 2025).

Le **moteur de décision** résout une optimisation sous contraintes. Il retient le modèle à l'**impact relatif** minimal
(moyenne pondérée de l'énergie, du CO₂ et de l'eau rapportés à GPT-5 high) parmi ceux qui remplissent deux
conditions :

1. atteindre une fraction du meilleur score sur le benchmark de la tâche (Éco 80 %, Équilibré 90 %, Performance 97 %) ;
2. respecter le budget de latence au 95e percentile.

Deux règles complètent la décision :

- **Langue** : aucun benchmark ne mesure l'arabe ni la derja, donc le seuil de qualité est relevé de 5 points pour ces
  langues.
- **Prudence** : si le classifieur hésite (confiance < 50 %), le modèle doit atteindre le seuil sur **chaque tâche
  plausible**.

La frontière de Pareto qualité–impact sert à l'explication visuelle.

### Architecture de l'application web

| Couche | Technologie | Rôle |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Recharts | Parcours guidé en 5 étapes + 2 pages ressources, responsive, thème clair/sombre, graphiques interactifs |
| Backend | FastAPI | API REST qui réutilise le moteur `core/` (NLP, impact, décision, simulation) |
| Base de données | SQLite via SQLAlchemy | Historique des requêtes, corrections des utilisateurs, scénarios d'entreprise |

L'interface est un **parcours en 5 étapes** : chaque page répond à une question, reprend le résultat de la précédente (mémorisé dans le navigateur) et se termine par un lien vers la suivante. Les étapes se déverrouillent dans l'ordre (navigation horizontale en haut) ; on peut toujours revenir à une étape déjà faite.

| Page | Rôle |
|---|---|
| 1 · Analyser | Deux entrées côte à côte : **texte seul (LLM)** à gauche, **image + question (VLM)** à droite ; le côté non choisi se floute. On obtient le modèle recommandé, les économies contre les références A et B, l'analyse (langue, tâche, certitude, corrigeables d'un clic), la frontière de Pareto et les alternatives. Partie VLM : image importée (bouton, glisser-déposer, Ctrl+V) ou l'une des 5 images de test ; une **question adaptée à l'image** est proposée en FR / EN / AR / derja et reste modifiable. L'image impose la vision, la question ajoute sa propre tâche (code, maths…) : le modèle doit passer les deux seuils de qualité. EcoPilot explique la lecture de l'image (tuiles, tokens visuels lus avant ceux de la question) et conseille une résolution plus sobre. L'image n'est ni stockée ni envoyée à une IA. |
| 2 · Comparer | Pour une tâche : frontière de Pareto, plan carbone–eau et classement triable des 61 modèles |
| 3 · Localiser (réseau) | Routage façon télécom : graphe ville → région cloud → modèle. Plus court chemin sous contraintes (qualité, délai, zone de résidence des données), route de secours chez un autre fournisseur, carte du réseau animée et classement des chemins. |
| 4 · Projeter | Volume, répartition des tâches et des longueurs, impact annuel, équivalences, budget CO₂ et eau, politique de routage, CO₂ supplémentaire évité grâce au choix des régions. Les scénarios sont enregistrés en base. |
| 5 · Bilan & plan d'action | Synthèse des étapes (recommandation, justification, région conseillée, gains annuels et équivalences), répartition des requêtes entre modèles, plan d'action en 5 points, politique de routage par type de requête. Imprimable en PDF. |
| Historique | Requêtes routées, impact évité cumulé, avis des utilisateurs. Un bouton réentraîne le classifieur avec les corrections. |
| Résultats & méthode | Gains, ablation, métriques NLP, choix du seuil de confiance, formules, limites |

**Boucle d'apprentissage.** Quand un utilisateur corrige la tâche détectée, la correction est stockée en base. Le
bouton « Réentraîner » ajoute ces exemples au corpus et réentraîne le classifieur sans redémarrer le serveur.

## Résultats

Résultats en mode Équilibré, sur le dernier instantané du dataset. Ils sont reproductibles avec
`python -m scripts.evaluate`.

| Indicateur | Résultat |
|---|---|
| Énergie économisée vs **référence A** (GPT-5 high) | **89 %** (moyenne des 8 tâches) |
| CO₂ évité vs référence A | **90 %** |
| Eau économisée vs référence A | **93 %** |
| Énergie économisée vs **référence B** (meilleur modèle sur le benchmark de la tâche) | **63 %** |
| Qualité conservée | ≥ 90 % du meilleur score de chaque tâche (≥ 50 % pour les questions générales) |
| Classifieur de tâche (validation croisée 5 plis, 195 prompts) | F1 macro **0,72** (régression logistique) contre 0,69 (SVM linéaire) ; 2 ms par requête |
| Bout en bout (tâche prédite, puis routage) | **88 %** des décisions atteignent le seuil de qualité de la vraie tâche, contre 82 % sans règle de prudence |

**Ablation.** Les gains se décomposent ainsi :

- choix du modèle : 89,0 % ;
- avec le niveau de raisonnement en plus : 89,2 % ;
- avec le mode concis en plus : 90,3 %.

Le mode concis réduit l'énergie de **8 à 17 %** seulement par modèle, et non de 25 %. Chez les modèles de raisonnement,
le temps de réflexion (TTFT) domine la consommation.

**Pourquoi deux références ?**

- La référence A représente la pratique actuelle : un modèle phare pour tout.
- La référence B est plus exigeante : le meilleur modèle de la tâche, avec le moins d'énergie en cas d'égalité.

Battre B montre que le gain ne vient pas seulement d'un mauvais choix par défaut.

Le détail est dans [results/summary.md](results/summary.md).

## Lancer EcoPilot (guide)

Trois façons de tester, de la plus rapide à la plus complète. Toutes les commandes se lancent **depuis le dossier du
projet** (celui qui contient ce README).

| Option | Prérequis | Temps | Pour quoi |
|---|---|---|---|
| **0. En ligne** | Un navigateur | 1 min | Voir l'application sans rien installer |
| **1. Docker** | Docker Desktop | 5 min | Lancer l'application complète en une commande |
| **2. Installation manuelle** | Python 3.11+ et Node.js 20+ | 10 min | Lancer, tester et reproduire les résultats |

### Option 0 · En ligne

Ouvrez **https://ecopilot-39g7.onrender.com**. Si le site était en veille, le premier chargement prend environ une
minute, puis tout répond en moins d'une seconde.

### Option 1 · Docker (une commande, sans Python ni Node.js)

```bash
git clone https://github.com/amirabbes/EcoPilot.git
cd EcoPilot
docker build -t ecopilot .
docker run --rm -p 8000:7860 ecopilot
```

Ouvrez ensuite **http://localhost:8000**. L'image construit l'interface, installe Python et précalcule le catalogue et
le classifieur (environ 3 minutes la première fois). Arrêt : `Ctrl+C` dans le terminal.

### Option 2 · Installation manuelle

**Étape 1 · Récupérer le projet**

```bash
git clone https://github.com/amirabbes/EcoPilot.git
cd EcoPilot
```

**Étape 2 · Créer l'environnement Python et installer les dépendances**

Windows (PowerShell) :

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Linux / macOS :

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Vérification : `python --version` doit afficher 3.11 ou plus. Le préfixe `(.venv)` doit apparaître dans le terminal.

**Étape 3 · Construire l'interface web**

```bash
cd frontend
npm install
npm run build
cd ..
```

Vérification : le dossier `frontend/dist/` existe. Cette étape est nécessaire une seule fois (puis après chaque
modification de l'interface).

**Étape 4 · Lancer l'application**

```bash
python -m uvicorn backend.main:app --port 8000
```

Le serveur est prêt quand le terminal affiche `Application startup complete`. Ouvrez :

| Adresse | Contenu |
|---|---|
| http://localhost:8000 | L'application (parcours en 5 étapes) |
| http://localhost:8000/docs | La documentation interactive de l'API (chaque route peut être essayée) |

Arrêt : `Ctrl+C`. Pour relancer plus tard, il suffit de réactiver l'environnement (étape 2, ligne `Activate`) et de
refaire l'étape 4.

**Étape 5 (facultative) · Démarrage plus rapide**

```bash
python -m scripts.warm_cache
```

Précalcule le catalogue (lu dans les 75 Mo du dataset) et le classifieur : le serveur démarre ensuite en moins d'une
seconde au lieu d'environ 10 s. Les fichiers créés (`data/catalog.pkl`, `data/analyzer.pkl`) se régénèrent seuls si
le dataset change.

### Vérifier et reproduire les résultats

Dans l'environnement activé, depuis le dossier du projet :

```bash
python -m pytest -q                 # 42 tests : moteur, impact, NLP, vision, réseau, simulateur, API (≈ 15 s)
python -m scripts.evaluate          # recalcule results/*.csv et results/summary.md (≈ 1 min)
```

| Commande | Résultat attendu |
|---|---|
| `python -m pytest -q` | `42 passed` |
| `python -m scripts.evaluate` | Gains par tâche, ablation, métriques NLP et choix du seuil, écrits dans `results/` |
| `python -m core.data` | Date de l'instantané, nombre de modèles et couverture des benchmarks |
| `python -m scripts.make_samples` | Régénère les 5 images de test de la partie VLM (`frontend/public/samples/`) |

### Scénario de test en 5 minutes

1. **Analyser · LLM** : dans la partie gauche, cliquez sur l'exemple **TN · Derja** → langue détectée « derja »,
   tâche « Programmation », modèle recommandé et économies d'énergie, de CO₂ et d'eau par rapport à GPT-5 (high).
2. **Analyser · VLM** : dans la partie droite, cliquez sur la vignette **Image + code** → double contrainte
   « vision + programmation » et explication de la lecture de l'image en tokens. Importez ensuite une image de votre
   PC : une question adaptée est proposée (boutons FR / EN / AR / TN), modifiable avant l'envoi.
3. **Comparer** : frontière de Pareto qualité–impact et classement des modèles de la tâche.
4. **Localiser** : route de Tunis vers la région cloud la moins carbonée, route de secours, graphe du réseau.
5. **Projeter** puis **Bilan** : économies annuelles pour 50 000 requêtes par jour, puis plan d'action imprimable
   (bouton « Imprimer / PDF »).

Les étapes se déverrouillent dans l'ordre. Le bouton **Recommencer** de la page Bilan remet le parcours à zéro.

### Mode développement (facultatif)

Deux terminaux, environnement Python activé dans le premier :

```bash
python -m uvicorn backend.main:app --port 8000 --reload     # terminal 1 : API
cd frontend && npm run dev                                   # terminal 2 : interface sur http://localhost:5173
```

L'interface de développement se recharge à chaque modification et transmet les appels `/api` au port 8000.

### Dépannage

| Problème | Solution |
|---|---|
| `Activate.ps1 cannot be loaded` (Windows) | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, puis relancer l'activation |
| `python` introuvable ou version < 3.11 | Installer Python 3.11+ depuis python.org (cocher « Add to PATH ») ; sous Linux, utiliser `python3` |
| `npm` introuvable | Installer Node.js 20+ (LTS) depuis nodejs.org, puis rouvrir le terminal |
| Page blanche ou « Not Found » sur http://localhost:8000 | L'interface n'est pas construite : refaire l'étape 3 (`npm run build`) |
| Bandeau « Serveur injoignable » dans l'interface | Le serveur n'est pas lancé : étape 4 |
| `address already in use` / port 8000 occupé | Lancer sur un autre port : `--port 8010`, puis ouvrir http://localhost:8010 |
| Caractères mal affichés dans la console Windows | `$env:PYTHONIOENCODING="utf-8"` avant la commande |
| Repartir d'un historique vide | Arrêter le serveur et supprimer `data/ecopilot.db` (recréé au démarrage) |

### Fichiers de dépendances

| Fichier | Contenu | Usage |
|---|---|---|
| `requirements-deploy.txt` | Exécution seule : pandas, numpy, scikit-learn, Pillow, FastAPI, pydantic, Uvicorn, SQLAlchemy | Image Docker / serveur |
| `requirements.txt` | Exécution + évaluation (`tabulate`) + tests (`pytest`, `httpx`) | Installation complète |
| `requirements-streamlit.txt` | Streamlit et Plotly | Ancien prototype facultatif : `streamlit run app.py` |
| `frontend/package.json` | React, TypeScript, Vite, Recharts, lucide-react | Interface web (`npm install`) |

Les versions Python sont encadrées (`>=` version testée, `<` version majeure suivante) : les tests passent avec les
versions installées par défaut sous Windows et sous Linux (Docker).

## Déploiement

L'API FastAPI sert aussi l'interface construite : **un seul service** suffit. Le `Dockerfile` construit l'interface
(Node 22), puis lance l'API (Python 3.11) sur le port donné par la variable `PORT`. Le catalogue et le classifieur
sont précalculés pendant la construction : démarrage en moins d'une minute même avec 0,1 processeur, environ 150 Mo de
mémoire.

**Render (gratuit, depuis GitHub)**
1. Poussez le dépôt sur GitHub.
2. Sur render.com : *New* → *Web Service* → choisissez le dépôt. Render détecte le `Dockerfile`.
3. Choisissez l'offre *Free*, la région *Frankfurt*, et indiquez `/api/health` comme *Health Check Path*.
4. *Deploy* : l'URL publique est du type `https://ecopilot-xxxx.onrender.com`. Avec *Auto-Deploy* sur *On Commit*,
   chaque `git push` sur `main` redéploie le site.

**En local avec Docker**
```bash
docker build -t ecopilot .
docker run -p 8000:7860 ecopilot     # http://localhost:8000
```

Limites de l'offre gratuite : le service se met en veille après 15 minutes sans visite (premier chargement d'environ
une minute), et la base SQLite repart de zéro à chaque redéploiement. Pour garder l'historique, montez un disque
persistant et pointez `ECOPILOT_DB` dessus (par exemple `sqlite:////data/ecopilot.db`).

## Structure

```
backend/main.py            API FastAPI (routage, modèles, réseau, image, simulation, historique, réentraînement)
backend/db.py              Modèles SQLAlchemy (SQLite : data/ecopilot.db, créé au démarrage)
core/config.py             Tâches, benchmarks, modes, références, constantes
core/data.py               Chargement et nettoyage du dataset (dernier instantané), cache du catalogue
core/impact.py             Formules énergie / CO₂ / eau, mode concis, impact relatif
core/nlp.py                Normalisation, langue, signaux, classifieur, évaluation
core/router.py             Optimisation sous contraintes, Pareto, références A et B, double contrainte image + question
core/topology.py           Routage réseau : régions cloud, délai estimé, plus court chemin, route de secours
core/vision.py             Analyse locale d'image et tokens visuels par famille de VLM
core/simulator.py          Projection annuelle entreprise (avec cache par type de requête)
frontend/src/pages/        Les pages : Home, Assistant (étape 1), Models, Network, Simulator, Report, History, Method
frontend/src/components/   Composants (graphiques, graphe réseau, vision, navigation, aide)
frontend/src/autoPrompt.ts Questions proposées selon l'image (FR / EN / AR / derja)
frontend/public/samples/   5 images de test de la partie VLM
frontend/public/presentation/  Présentation HTML pour le jury (servie par le site à /presentation/)
dataset/                   Dataset MindShift 3.0, régions cloud, intensité carbone par région
data/prompts_labeled.csv   Requêtes étiquetées (8 tâches × 4 langues) pour entraîner le classifieur
scripts/evaluate.py        Gains, ablation, NLP, bout en bout, choix du seuil → results/
scripts/warm_cache.py      Précalcul du catalogue et du classifieur (démarrage rapide)
scripts/make_samples.py    Génération des images de test
tests/                     42 tests (pytest)
results/                   Résultats générés par scripts/evaluate.py
doc/architecture.mmd       Architecture (Mermaid)
Dockerfile                 Image unique : interface construite + API
app.py                     Ancien prototype Streamlit (analyse)
```

## Limites

- Les benchmarks mesurent surtout l'anglais. La qualité en arabe et en derja est approchée par un seuil plus strict.
- Les impacts excluent les GPU inactifs et la fabrication du matériel (Scope 3), et supposent un batch de 8, comme
  dans la méthodologie source.
- Le mode concis est une extrapolation par la formule. Son effet sur la qualité n'est pas mesuré dans le dataset.
- Le classifieur est entraîné sur 195 prompts rédigés par l'équipe. La détection de langue a été réglée sur ces mêmes
  prompts, donc son exactitude de 100 % est optimiste.
- Intensité carbone par région : moyenne annuelle 2024 d'émissions opérationnelles (Google Cloud). Les régions Azure
  et AWS reprennent la valeur de la région Google du même réseau électrique. L'eau et le PUE restent les moyennes du
  fournisseur, car ils ne sont pas publiés par région.
- La disponibilité d'un modèle dans une région n'est pas dans les données : elle doit être vérifiée chez le fournisseur.
- Le délai réseau est estimé par la distance (fibre ~200 km/ms, détour ×1,6), pas mesuré.
- EcoPilot **recommande** un modèle sans exécuter la requête.

## Perspectives

- Exécuter réellement la requête vers le modèle choisi (passerelle compatible avec les API des fournisseurs), avec
  bascule automatique sur la route de secours.
- Routage adaptatif par **bandit contextuel** (forme simple d'apprentissage par renforcement) : ajuster le choix avec
  les délais et pannes mesurés et les avis des utilisateurs, en n'explorant que les chemins admissibles. Le RL n'est
  pas utilisé aujourd'hui : les coûts sont connus et le calcul exact est optimal et explicable.
- Intensité carbone en temps réel pour décaler les traitements non urgents.
- Mener une analyse DEA par tâche.
- Optimiser l'allocation d'un budget CO₂ et eau par programmation linéaire.
- Propager l'incertitude (Monte Carlo et bootstrap).
- Imputer les benchmarks manquants.
- Enrichir le corpus de requêtes réelles en derja.

## Références

**Méthode et impact environnemental**
- Jegham, N. et al. (2025). *How Hungry is AI? Benchmarking Energy, Water, and Carbon Footprint of LLM Inference.*
  arXiv:2505.09598. https://arxiv.org/abs/2505.09598 : formules d'énergie, de CO₂ et d'eau par requête.
- Hoxha, Thanasi-Boçe et Khalifa (2025). *A Deployment-Aware Framework for Carbon- and Water-Efficient LLM Serving.*
  Sustainability, 17(23), 10473. https://doi.org/10.3390/su172310473 : facteur de concision α = 0,75, mélange de
  longueurs 70/25/5 et contrainte de latence au P95 (simulateur). L'article propose aussi un routage géographique
  selon le carbone et l'eau, idée proche de l'étape 3 ; le routage d'EcoPilot est notre propre implémentation.

**Données**
- Dataset environnemental MindShift 3.0 (`master_environmental_dataset.csv`), fourni par GDSC ENET'Com.
- Google Cloud, *region-carbon-info* (2024), intensité carbone du réseau par région, licence Apache 2.0 :
  https://github.com/GoogleCloudPlatform/region-carbon-info

**Benchmarks de qualité utilisés par tâche** (scores présents dans le dataset, agrégés par Artificial Analysis :
https://artificialanalysis.ai)
- Artificial Analysis Intelligence Index : indice général (questions générales).
- AIME 2025, *American Invitational Mathematics Examination* (Mathematical Association of America) : mathématiques.
- AA-LCR, *Long Context Reasoning* (Artificial Analysis) : contexte long.
- Barres, V. et al. (2025). *τ²-Bench: Evaluating Conversational Agents in a Dual-Control Environment.*
  arXiv:2506.07982 (domaine Telecom) : tâches agentiques.
- Rein, D. et al. (2023). *GPQA: A Graduate-Level Google-Proof Q&A Benchmark.* arXiv:2311.12022 (raisonnement scientifique).
- Jain, N. et al. (2024). *LiveCodeBench: Holistic and Contamination Free Evaluation of Large Language Models for Code.*
  arXiv:2403.07974, ICLR 2025 (programmation).
- Yue, X. et al. (2024). *MMMU-Pro: A More Robust Multi-discipline Multimodal Understanding Benchmark.* arXiv:2409.02813 (vision).
- Pyatkin, V. et al. (2025). *Generalizing Verifiable Instruction Following* (IFBench). arXiv:2507.02833, NeurIPS 2025 (suivi d'instructions).

**Vision : estimation des tokens d'image** (documentation publique des fournisseurs)
- OpenAI, *Images and vision* : tuiles de 512 px, 85 + 170 tokens par tuile.
- Anthropic, *Vision* : environ largeur × hauteur / 750 tokens.
- Google, *Gemini API : understand and count tokens* : 258 tokens par tuile de 768 px.
- Wang, P. et al. (2024). *Qwen2-VL.* arXiv:2409.12191 : patchs de 28 px pour les modèles ouverts.

**Outils et algorithmes**
- Pedregosa, F. et al. (2011). *Scikit-learn: Machine Learning in Python.* JMLR 12, 2825–2830 (classifieur de requêtes).
- Moy, J. (1998). *OSPF Version 2.* RFC 2328 : routage par plus court chemin (Dijkstra), analogie utilisée pour
  expliquer l'étape 3. Le graphe n'ayant que deux sauts, EcoPilot énumère tous les chemins : même optimum que Dijkstra.

Voir aussi la [déclaration d'usage](DECLARATION_USAGE.md) et la [licence MIT](LICENSE).
