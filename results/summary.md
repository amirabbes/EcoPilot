# Résultats EcoPilot

Instantané : 2026-11-18 · 61 modèles · 164 lignes (modèle x longueur)

## Vérification des formules (Jegham et al.) — ratio médian formule / dataset
- energie_formule_vs_dataset : 0.951
- co2_formule_vs_dataset : 1.000
- eau_formule_vs_dataset : 1.000

## Gains par tâche — mode Équilibré
| tâche        | choix                             |   qualité_vs_meilleur |   gain_énergie_vs_A |   gain_co2_vs_A |   gain_eau_vs_A | réf_B                      |   gain_énergie_vs_B |
|:-------------|:----------------------------------|----------------------:|--------------------:|----------------:|----------------:|:---------------------------|--------------------:|
| code         | Gemini 2.5 Pro (AI Studio)        |                 0.930 |               0.917 |           0.943 |           0.975 | o4-mini (high)             |               0.468 |
| math         | Gemini 2.5 Pro (AI Studio)        |                 0.926 |               0.917 |           0.943 |           0.975 | Kimi K2 Thinking           |               0.637 |
| science      | Gemini 2.5 Flash (Vertex)         |                 0.929 |               0.926 |           0.950 |           0.978 | GPT-5 (high)               |               0.926 |
| instructions | GPT-5 mini (medium)               |                 0.947 |               0.865 |           0.865 |           0.865 | GPT-5 mini (high)          |               0.724 |
| long_context | o3                                |                 0.908 |               0.756 |           0.756 |           0.756 | GPT-5 (high)               |               0.756 |
| agentic      | Grok 3 mini Reasoning (high) Fast |                 0.968 |               0.872 |           0.855 |           0.906 | Kimi K2 Thinking           |               0.443 |
| vision       | Gemini 2.5 Flash (Vertex)         |                 0.920 |               0.902 |           0.934 |           0.971 | Gemini 2.5 Pro (AI Studio) |               0.086 |
| general      | Grok 3 mini Reasoning (high)      |                 0.711 |               0.983 |           0.980 |           0.987 | GPT-5 (high)               |               0.983 |

Moyenne vs A : énergie 89.2%, CO₂ 90.3%, eau 92.7%. Moyenne vs B : énergie 62.8%.

## Ablation (moyenne sur les tâches)
| étape                                         |   gain_énergie_vs_A |   gain_co2_vs_A |   gain_eau_vs_A |
|:----------------------------------------------|--------------------:|----------------:|----------------:|
| 1. Choix du modèle (variante max par famille) |               0.890 |           0.901 |           0.924 |
| 2. + niveau de raisonnement                   |               0.892 |           0.903 |           0.927 |
| 3. + mode concis (α = 0,75)                   |               0.903 |           0.913 |           0.935 |

## Classifieur de tâche (validation croisée 5 plis)
| modèle                |   f1_macro |   accuracy |   f1_en |   f1_fr |   f1_ar |   f1_derja |   ms_par_requête |
|:----------------------|-----------:|-----------:|--------:|--------:|--------:|-----------:|-----------------:|
| Régression logistique |      0.720 |      0.718 |   0.817 |   0.701 |   0.653 |      0.713 |            1.106 |
| SVM linéaire          |      0.686 |      0.687 |   0.791 |   0.714 |   0.610 |      0.632 |            2.831 |

Détection de langue : exactitude 100.0% sur 195 prompts (lexique conçu sur ces prompts : estimation optimiste).

## Bout en bout (tâche prédite -> routage)
Tâche correcte : 71.8%. Décisions qui respectent le seuil de qualité de la vraie tâche : 82.1% sans règle de prudence, 88.2% avec (déclenchée sur 55.4% des prompts).

| lang   |   correct |   prudence |   seuil_respecté_sans_prudence |   seuil_respecté_avec_prudence |   gain_énergie_vs_A_sans_prudence |   gain_énergie_vs_A_avec_prudence |
|:-------|----------:|-----------:|-------------------------------:|-------------------------------:|----------------------------------:|----------------------------------:|
| ar     |     0.646 |      0.604 |                          0.792 |                          0.833 |                             0.652 |                             0.615 |
| derja  |     0.714 |      0.612 |                          0.796 |                          0.837 |                             0.649 |                             0.640 |
| en     |     0.816 |      0.551 |                          0.857 |                          0.939 |                             0.894 |                             0.760 |
| fr     |     0.694 |      0.449 |                          0.837 |                          0.918 |                             0.889 |                             0.777 |
| global |     0.718 |      0.554 |                          0.821 |                          0.882 |                             0.772 |                             0.698 |

### Choix du seuil de confiance (compromis qualité / sobriété)
|   seuil_confiance |   prudence_déclenchée |   seuil_qualité_respecté |   gain_énergie_vs_A |
|------------------:|----------------------:|-------------------------:|--------------------:|
|             0.000 |                 0.000 |                    0.821 |               0.772 |
|             0.300 |                 0.159 |                    0.831 |               0.751 |
|             0.400 |                 0.379 |                    0.851 |               0.716 |
|             0.500 |                 0.554 |                    0.882 |               0.698 |
|             0.600 |                 0.692 |                    0.887 |               0.676 |
|             0.700 |                 0.759 |                    0.887 |               0.664 |
|             0.800 |                 0.836 |                    0.887 |               0.652 |

## Couverture des benchmarks (% des modèles)
|               |   couverture_% |
|:--------------|---------------:|
| gpqa          |           95.1 |
| livecodebench |           93.4 |
| tau2          |           86.9 |
| ifbench       |           86.9 |
| lcr           |           85.2 |
| intelligence  |           80.3 |
| aime2025      |           77   |
| mmmu          |           49.2 |