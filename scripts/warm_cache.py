"""Précalcule ce qui ralentit le démarrage : catalogue (lu dans les 75 Mo du dataset) et classifieur entraîné.

Lancé pendant la construction de l'image Docker, pour un démarrage en quelques secondes sur un petit serveur.
Usage : python -m scripts.warm_cache
"""
import pickle

from backend.main import ANALYZER_CACHE, train_analyzer
from core.data import CATALOG_CACHE, build_catalog

cat = build_catalog()
cat.to_pickle(CATALOG_CACHE)
print(f"Catalogue : {CATALOG_CACHE} ({len(cat)} lignes)")

with open(ANALYZER_CACHE, "wb") as f:
    pickle.dump(train_analyzer(), f)
print(f"Classifieur : {ANALYZER_CACHE}")
