# EcoPilot : une seule image (interface React construite + API FastAPI).
# Étape 1 : construire l'interface
FROM node:22-slim AS front
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Étape 2 : API Python qui sert aussi l'interface
FROM python:3.11-slim
ENV PYTHONUNBUFFERED=1 PYTHONIOENCODING=utf-8 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements-deploy.txt ./
RUN pip install -r requirements-deploy.txt
COPY core/ core/
COPY backend/ backend/
COPY dataset/ dataset/
COPY data/prompts_labeled.csv data/
COPY results/ results/
COPY --from=front /app/frontend/dist frontend/dist
COPY scripts/__init__.py scripts/warm_cache.py scripts/
# Précalcul du catalogue et du classifieur + bytecode : démarrage rapide même avec peu de processeur.
RUN python -m scripts.warm_cache && python -m compileall -q core backend
# Render, Railway et Hugging Face fournissent la variable PORT (7860 par défaut sur Hugging Face).
ENV PORT=7860
EXPOSE 7860
CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT}"]
