# Déclaration d'usage des données et sources externes

Conformément au cahier des charges MindShift 3.0, l'équipe EcoPilot déclare ci-dessous toutes les données, sources et
outils externes utilisés.

## 1. Données fournies par l'organisation

| Source | Usage |
|---|---|
| `dataset/master_environmental_dataset.csv` (dataset officiel du hackathon) | Unique source des impacts (énergie, CO₂, eau), des latences, des débits, des paramètres d'infrastructure (PUE, CIF, WUE) et des scores de benchmarks. Seul le dernier instantané (18/11/2026) sert au routage. |

Aucune autre donnée de mesure n'a été ajoutée au dataset.

## 2. Données créées par l'équipe

| Fichier | Contenu | Méthode |
|---|---|---|
| `data/prompts_labeled.csv` | 195 requêtes étiquetées (8 tâches × 4 langues : anglais, français, arabe, derja tunisienne en écriture arabe et arabizi) | Rédigées par l'équipe avec l'aide d'un assistant IA, puis relues et étiquetées à la main. Elles servent uniquement à entraîner et évaluer le classifieur de tâche. |

## 3. Publications scientifiques utilisées

| Référence | Ce qui en est repris |
|---|---|
| Jegham, N. et al. (2025). *How Hungry is AI? Benchmarking Energy, Water, and Carbon Footprint of LLM Inference.* arXiv:2505.09598. Méthodologie source du dataset. | Formules d'énergie, de CO₂ et d'eau par requête (équations 1, 2, 4 et 5) ; tailles de requêtes (100/300, 1 000/1 000, 10 000/1 500 tokens) ; facteur d'équivalence foyer (377 685 MWh / 35 000 foyers) ; étude de cas GPT-5 et paradoxe de Jevons (argumentation) ; limites (Scope 3, GPU inactifs, batch de 8). |
| Hoxha, Thanasi-Boçe et Khalifa (2025). *A Deployment-Aware Framework for Carbon- and Water-Efficient LLM Serving.* Sustainability, 17(23), 10473. https://doi.org/10.3390/su172310473 | Consigne de concision avec un facteur α = 0,75 sur les tokens de sortie ; mélange de longueurs 70 % courtes / 25 % moyennes / 5 % longues ; contrainte de latence au P95 ; lecture dans le plan carbone–eau. |

## 4. Paramètres et facteurs externes

| Paramètre | Valeur | Origine |
|---|---|---|
| Facteur de concision α | 0,75 | Hoxha et al. (2025) |
| Mélange de longueurs | 70 / 25 / 5 % | Hoxha et al. (2025) |
| Consommation d'un foyer | 10,79 MWh/an | Jegham et al. (2025). Le facteur « Household » du dataset est environ 10 fois plus élevé, donc nous ne l'utilisons pas. |
| Voiture essence | 4,6 t CO₂/an | Facteur présent dans le dataset |
| Piscine olympique | 2 500 m³ | Facteur présent dans le dataset |
| Eau potable | 1,2 kL/personne/an | Facteur présent dans le dataset |
| Modes de qualité (80 / 90 / 97 %), bonus langue (+5 points), seuil de confiance (0,50) | — | Choix de l'équipe. Le seuil de confiance a été choisi par balayage (`results/seuil_confiance.csv`). |

## 5. Outils et bibliothèques

Python, pandas, NumPy, scikit-learn, Streamlit, Plotly, pytest, tous open source. Un assistant IA de programmation a
aidé à écrire le code et la documentation. Toutes les sorties ont été relues, exécutées et testées par l'équipe.

**Aucun modèle de langage n'est appelé par EcoPilot à l'exécution.** L'analyse de la requête repose sur des règles et
sur un classifieur linéaire entraîné localement.
