"""Analyse de la requête : NLP léger et multilingue (en / fr / ar / derja), sans LLM.

Étapes :
  1. normalisation (minuscules, arabe unifié, diacritiques et tatweel retirés) ;
  2. détection de langue par règles (écriture arabe, marqueurs derja, arabizi, mots-outils) ;
  3. signaux indépendants de la langue (code, symboles mathématiques, longueur, image) ;
  4. classifieur de tâche : TF-IDF sur n-grammes de caractères (2-5) + signaux,
     Régression logistique comparée à un SVM linéaire ;
  5. règles déterministes (image -> vision, prompt très long -> contexte long) ;
  6. longueur de réponse attendue (défaut de la tâche, ajustée par mots-clés).
"""
from __future__ import annotations

import re
import time
import unicodedata
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import MaxAbsScaler
from sklearn.svm import LinearSVC

from . import config

# --------------------------------------------------------------------------- normalisation
ARABIC_RE = re.compile(r"[؀-ۿ]")
DIACRITICS_RE = re.compile(r"[ً-ْٰ]")
TATWEEL = "ـ"
ARABIC_MAP = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ة": "ه", "ى": "ي"})


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", str(text)).lower()
    text = DIACRITICS_RE.sub("", text).replace(TATWEEL, "")
    text = text.translate(ARABIC_MAP)
    return re.sub(r"\s+", " ", text).strip()


# --------------------------------------------------------------------------- langue
DERJA_ARABIC = {"شنوه", "شنوا", "باش", "برشا", "برشه", "كيفاش", "علاش", "توا", "موش", "مش", "هاذا", "هاذي",
                "فما", "نحب", "تنجم", "نجم", "ياسر", "بالله", "زاده", "متاع", "متع", "اكهو", "وقتاش", "قداش", "وين", "خاطر",
                "متاعي", "متاعك", "كي", "اللي", "غدوه", "ميساج", "الفوتو", "فوتو", "ريستو", "نلانسي", "كونجي", "هكا",
                "بش", "يعطيني", "شبيه", "علاه", "برا", "ايجا", "نعمل", "تعمل", "الكل", "حاجه", "كيما", "عاد", "فيسع"}
# Impératif derja + pronom suffixé : اكتبلي, صلحلي, لخصلي, احجزلي (hors mots en « ال »).
DERJA_ARABIC_RE = re.compile(r"(?:^|\s)(?!ال)[؀-ۿ]{3,}لي(?=\s|$)")
DERJA_LATIN = {"chnowa", "chnoua", "chniya", "kifech", "kifach", "barcha", "barsha", "mta3", "mte3", "famma", "fama",
               "bech", "bch", "tawa", "taw", "behi", "n7eb", "nheb", "n7ib", "t9ra", "3lech", "3lach", "9adech",
               "ya3tik", "sa7a", "mouch", "mich", "w9tech", "lezem", "lazem", "zeda", "akahaw", "nejjem", "tnajem",
               "ena", "inti", "enti", "3andi", "aandi", "chouf", "a3mel", "a3mal", "5ater", "khater", "kima",
               "hedhi", "hedha", "hadhi", "hadha", "elli", "illi", "fel", "lel", "mta3i", "fasarli", "tarjem", "lanci",
               "nlanci", "kif", "chbih", "a3tini", "9olli", "goulli", "ktebli", "a3melli", "sala7li", "yfaliw", "barra",
               "ama", "wala", "chwaya", "chouaya", "brabi", "ya5i", "yezzi", "mte3ek", "mta3ek", "taswira"}
FR_WORDS = {"le", "la", "les", "des", "une", "un", "est", "et", "pour", "dans", "avec", "que", "qui", "je", "mon",
            "ma", "mes", "sur", "du", "au", "aux", "ce", "cette", "comment", "pourquoi", "quel", "quelle", "écris",
            "explique", "résume", "donne", "moi", "pas", "ne", "en", "il", "elle", "nous", "vous", "fais", "calcule"}
EN_WORDS = {"the", "a", "an", "is", "and", "for", "in", "with", "that", "what", "how", "why", "my", "this", "of",
            "to", "write", "explain", "give", "me", "can", "you", "please", "it", "are", "do", "does", "from"}
ARABIZI_RE = re.compile(r"\b[a-z]*[a-z][3579][a-z]+\b|\b[3579][a-z]{2,}\b|\b[a-z]{2,}[3579]\b")
WORD_RE = re.compile(r"[\w']+", re.UNICODE)

LANG_LABELS = {"en": "Anglais", "fr": "Français", "ar": "Arabe", "derja": "Derja (tunisien)"}


def detect_language(text: str) -> str:
    """Détection par règles : renvoie 'en', 'fr', 'ar' ou 'derja'."""
    norm = normalize(text)
    letters = [ch for ch in norm if ch.isalpha()]
    words = WORD_RE.findall(norm)
    if not letters:
        return "en"
    arabic_ratio = sum(bool(ARABIC_RE.match(ch)) for ch in letters) / len(letters)
    if arabic_ratio > 0.5:
        derja_hits = sum(w in DERJA_ARABIC for w in words) + len(DERJA_ARABIC_RE.findall(norm))
        return "derja" if derja_hits >= 1 else "ar"
    # Écriture latine : arabizi (chiffres 3/5/7/9 dans les mots) ou marqueurs derja.
    derja_score = sum(w in DERJA_LATIN for w in words) + len(ARABIZI_RE.findall(norm))
    if derja_score >= 1:
        return "derja"
    fr = sum(w in FR_WORDS for w in words) + len(re.findall(r"[éèêàçùôî]", norm))
    en = sum(w in EN_WORDS for w in words)
    return "fr" if fr > en else "en"


# --------------------------------------------------------------------------- signaux
CODE_RE = re.compile(r"(def |class |import |return |function|=>|\{|\}|;\s*$|\bsql\b|select .* from|python|java|"
                     r"c\+\+|javascript|bug|error|exception|api|regex|git\b|docker|html|css)", re.IGNORECASE | re.MULTILINE)
MATH_RE = re.compile(r"(\d\s*[+\-*/^=]\s*\d|∫|∑|√|π|\bx\^?2\b|équation|equation|integral|intégrale|dérivée|"
                     r"derivative|probab|matrice|matrix|prove|démontre|معادله|مشتقه|تكامل)", re.IGNORECASE)

SIGNAL_NAMES = ["n_chars_log", "n_words_log", "code", "math", "digits_ratio", "has_url", "has_question"]


def signals(text: str) -> np.ndarray:
    t = str(text)
    n_chars = len(t)
    return np.array([
        np.log1p(n_chars),
        np.log1p(len(t.split())),
        float(bool(CODE_RE.search(t))),
        float(bool(MATH_RE.search(t))),
        sum(ch.isdigit() for ch in t) / max(n_chars, 1),
        float("http" in t or "www." in t),
        float("?" in t or "؟" in t),
    ])


class SignalFeatures(BaseEstimator, TransformerMixin):
    """Signaux indépendants de la langue, en matrice dense."""

    def fit(self, X, y=None):
        return self

    def transform(self, X):
        return np.vstack([signals(x) for x in X])


# --------------------------------------------------------------------------- longueur attendue
SHORT_KW = re.compile(r"\b(bref|brève|court|courte|rapide|short|brief|quick|one line|en une phrase|résumé court)\b|باختصار|مختصر|بالقصير|\bfissa3\b", re.IGNORECASE)
LONG_KW = re.compile(r"\b(détaillé|détaillée|complet|complète|approfondi|exhaustif|detailed|in depth|comprehensive|"
                     r"step by step|étape par étape|rapport)\b|بالتفصيل|مفصل|بالتفاصيل", re.IGNORECASE)


def expected_length(text: str, task: str) -> str:
    if LONG_KW.search(text):
        return "Long"
    if SHORT_KW.search(text):
        return "Short"
    return config.TASKS[task]["length"]


# --------------------------------------------------------------------------- classifieur
LONG_PROMPT_CHARS = 6_000  # au-delà : le prompt lui-même est un contexte long


def build_pipeline(kind: str = "logreg") -> Pipeline:
    features = FeatureUnion([
        ("tfidf", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=1, sublinear_tf=True,
                                  preprocessor=normalize)),
        ("signals", Pipeline([("sig", SignalFeatures()), ("scale", MaxAbsScaler())])),
    ])
    if kind == "logreg":
        clf = LogisticRegression(C=10.0, max_iter=2000, class_weight="balanced")
    elif kind == "svm":
        # LinearSVC n'a pas de probabilités : calibration pour obtenir une confiance.
        clf = CalibratedClassifierCV(LinearSVC(C=1.0, class_weight="balanced"), cv=3)
    else:
        raise ValueError(kind)
    return Pipeline([("features", features), ("clf", clf)])


def load_prompts() -> pd.DataFrame:
    return pd.read_csv(config.PROMPTS_PATH)


@dataclass
class Analysis:
    text: str
    lang: str
    task: str
    confidence: float
    length: str
    probas: dict
    rule: str | None = None
    # Avec une image : la tâche que demande la QUESTION (l'image, elle, impose la vision).
    text_task: str | None = None
    text_confidence: float | None = None

    @property
    def task_label(self) -> str:
        return config.TASKS[self.task]["label"]

    @property
    def lang_label(self) -> str:
        return LANG_LABELS.get(self.lang, self.lang)


class PromptAnalyzer:
    def __init__(self, kind: str = "logreg"):
        self.kind = kind
        self.pipeline = build_pipeline(kind)

    def fit(self, df: pd.DataFrame | None = None) -> "PromptAnalyzer":
        df = load_prompts() if df is None else df
        self.pipeline.fit(df["text"].tolist(), df["task"].tolist())
        return self

    def analyze(self, text: str, has_image: bool = False) -> Analysis:
        lang = detect_language(text)
        proba = self.pipeline.predict_proba([text])[0]
        classes = self.pipeline.classes_
        probas = dict(zip(classes, proba.round(3)))
        task = classes[int(np.argmax(proba))]
        confidence = float(proba.max())
        rule = None
        text_task = text_conf = None
        if has_image:
            text_task, text_conf = task, confidence
            task, confidence, rule = "vision", 1.0, "Image jointe : tâche « vision » imposée."
        elif len(text) > LONG_PROMPT_CHARS:
            task, confidence, rule = "long_context", 1.0, f"Prompt de plus de {LONG_PROMPT_CHARS} caractères : contexte long."
        length = "Long" if task == "long_context" else expected_length(text, task)
        return Analysis(text=text, lang=lang, task=task, confidence=confidence, length=length, probas=probas, rule=rule,
                        text_task=text_task, text_confidence=text_conf)


# --------------------------------------------------------------------------- évaluation
def evaluate_classifiers(df: pd.DataFrame | None = None, folds: int = 5, seed: int = 42) -> dict:
    """Validation croisée stratifiée : F1 macro global et par langue, exactitude du détecteur de langue."""
    df = load_prompts() if df is None else df
    X, y = df["text"].tolist(), df["task"].to_numpy()
    strat = df["task"] + "|" + df["lang"]
    cv = StratifiedKFold(n_splits=folds, shuffle=True, random_state=seed)
    splits = list(cv.split(X, strat))

    rows, preds, confs = [], {}, {}
    for kind in ("logreg", "svm"):
        proba = cross_val_predict(build_pipeline(kind), X, y, cv=splits, method="predict_proba")
        classes = np.array(sorted(set(y)))
        pred = classes[proba.argmax(axis=1)]
        preds[kind], confs[kind] = pred, proba.max(axis=1)
        if kind == "logreg":
            probas_logreg = [dict(zip(classes, p)) for p in proba]
        row = {"modèle": "Régression logistique" if kind == "logreg" else "SVM linéaire",
               "kind": kind,
               "f1_macro": f1_score(y, pred, average="macro"),
               "accuracy": accuracy_score(y, pred)}
        for lang in ["en", "fr", "ar", "derja"]:
            m = (df["lang"] == lang).to_numpy()
            row[f"f1_{lang}"] = f1_score(y[m], pred[m], average="macro")
        model = build_pipeline(kind).fit(X, y)
        t0 = time.perf_counter()
        for text in X[:50]:
            model.predict([text])
        row["ms_par_requête"] = (time.perf_counter() - t0) / 50 * 1000
        rows.append(row)

    lang_pred = df["text"].map(detect_language)
    return {
        "classifiers": pd.DataFrame(rows),
        "lang_accuracy": float((lang_pred == df["lang"]).mean()),
        "lang_confusion": pd.crosstab(df["lang"], lang_pred, rownames=["réel"], colnames=["prédit"]),
        "predictions": preds,
        "confidences": confs,
        "probas_logreg": probas_logreg,
        "n_prompts": len(df),
    }


if __name__ == "__main__":
    res = evaluate_classifiers()
    print(res["classifiers"].round(3).to_string(index=False))
    print("Détection de langue :", round(res["lang_accuracy"], 3))
    print(res["lang_confusion"])
