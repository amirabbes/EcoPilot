"""Paramètres centraux d'EcoPilot : tâches, modes, références, constantes."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET_PATH = ROOT / "dataset" / "master_environmental_dataset.csv"
PROMPTS_PATH = ROOT / "data" / "prompts_labeled.csv"
RESULTS_DIR = ROOT / "results"

# Noms courts des colonnes de benchmarks (renommées au chargement).
BENCHMARK_COLUMNS = {
    "Artificial Analysis Intelligence Index": "intelligence",
    "LiveCodeBench (Coding)": "livecodebench",
    "SciCode (Coding)": "scicode",
    "AIME 2025 (Competition Math)": "aime2025",
    "GPQA Diamond (Scientific Reasoning)": "gpqa",
    "Humanity's Last Exam (Reasoning & Knowledge)": "hle",
    "IFBench (Instruction Following)": "ifbench",
    "AA-LCR (Long Context Reasoning)": "lcr",
    "Terminal-Bench Hard (Agentic Coding & Terminal Use)": "terminalbench",
    "MMMU-Pro (Visual Reasoning)": "mmmu",
}
# La colonne tau2-Bench contient un caractère Unicode : on la repère par sous-chaîne.
TAU2_SUBSTRING = "Bench Telecom"
TAU2_KEY = "tau2"

# Tâche -> benchmark de référence, longueur de réponse par défaut, échelle de qualité.
# quality_scale : multiplie le seuil du mode (les requêtes générales n'exigent pas
# 90 % du meilleur modèle du marché).
TASKS = {
    "code":         {"label": "Programmation",            "benchmark": "livecodebench", "length": "Medium", "quality_scale": 1.0},
    "math":         {"label": "Mathématiques",            "benchmark": "aime2025",      "length": "Medium", "quality_scale": 1.0},
    "science":      {"label": "Raisonnement scientifique", "benchmark": "gpqa",          "length": "Medium", "quality_scale": 1.0},
    "instructions": {"label": "Suivi d'instructions",     "benchmark": "ifbench",       "length": "Medium", "quality_scale": 1.0},
    "long_context": {"label": "Contexte long",            "benchmark": "lcr",           "length": "Long",   "quality_scale": 1.0},
    "agentic":      {"label": "Tâche agentique / outils", "benchmark": "tau2",          "length": "Medium", "quality_scale": 1.0},
    "vision":       {"label": "Vision",                   "benchmark": "mmmu",          "length": "Short",  "quality_scale": 1.0},
    "general":      {"label": "Question générale",        "benchmark": "intelligence",  "length": "Short",  "quality_scale": 0.5},
}

LENGTHS = ["Short", "Medium", "Long"]
OUTPUT_TOKENS = {"Short": 300, "Medium": 1000, "Long": 1500}
INPUT_TOKENS = {"Short": 100, "Medium": 1000, "Long": 10000}  # méthodologie Jegham et al.

# Modes : fraction du meilleur score benchmark exigée.
MODES = {
    "Éco": 0.80,
    "Équilibré": 0.90,
    "Performance": 0.97,
}
DEFAULT_MODE = "Équilibré"
DEFAULT_LATENCY_BUDGET_S = 90.0

# Priorités : poids (énergie, CO2, eau) dans l'impact relatif.
PRIORITIES = {
    "Équilibrée": (1 / 3, 1 / 3, 1 / 3),
    "Énergie": (1.0, 0.0, 0.0),
    "CO₂": (0.0, 1.0, 0.0),
    "Eau": (0.0, 0.0, 1.0),
}

# Langue : seuil relevé pour l'arabe et la derja (aucun benchmark ne mesure ces langues).
LANGUAGE_QUALITY_BONUS = {"en": 0.0, "fr": 0.0, "ar": 0.05, "derja": 0.05}
MAX_QUALITY_FRACTION = 0.99

# Règle de prudence quand le classifieur hésite (confiance < seuil) :
# le modèle choisi doit atteindre le seuil de qualité sur CHACUNE des tâches plausibles
# (tâches les plus probables jusqu'à couvrir PRUDENCE_COVERAGE de la probabilité).
# Seuil choisi par balayage (results/seuil_confiance.csv) : 0,50 = coude du compromis.
# Image + question : la tâche de la question est aussi exigée si le classifieur en est assez sûr.
MULTIMODAL_MIN_CONFIDENCE = 0.40
CONFIDENCE_THRESHOLD = 0.50
PRUDENCE_COVERAGE = 0.80
PRUDENCE_MAX_TASKS = 3
# Repli si les probabilités ne sont pas fournies : modèle polyvalent.
FALLBACK_BENCHMARK = "intelligence"
FALLBACK_QUALITY_FRACTION = 0.75

# Mode concis (Hoxha et al., 2025) : multiplicateur des tokens de sortie.
CONCISE_ALPHA = 0.75

# Référence A.
REFERENCE_MODEL = "GPT-5 (high)"

# Mélange de longueurs par défaut (Hoxha et al., 2025) : short / medium / long.
DEFAULT_LENGTH_MIX = {"Short": 0.70, "Medium": 0.25, "Long": 0.05}

# Équivalences (valeurs annuelles par unité).
# - foyer : 377 685 MWh / 35 000 foyers (Jegham et al., 2025) ≈ 10,79 MWh/an
#   (le facteur « Household » du dataset est ~10x plus élevé : anomalie documentée).
# - voiture essence : 4,6 tCO2/an (facteur du dataset).
# - piscine olympique : 2 500 m³ = 2 500 kL (facteur du dataset).
# - eau potable : 1,2 kL/personne/an (facteur du dataset).
EQUIV_HOUSEHOLD_MWH = 377_685 / 35_000
EQUIV_CAR_T = 4.6
EQUIV_POOL_KL = 2_500
EQUIV_DRINKING_KL = 1.2
