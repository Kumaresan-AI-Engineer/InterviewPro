FROM python:3.12-slim
WORKDIR /srv
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    FASTEMBED_CACHE_PATH=/models \
    PLAYWRIGHT_NO_SANDBOX=1
# libatomic1: required by the Node runtime bundled with Playwright
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install -r requirements.txt
# Chromium (+ its system libs) for HTML/CSS -> PDF rendering via Playwright
RUN playwright install --with-deps chromium
COPY app ./app
EXPOSE 8000
# /models is a volume: the embedding + reranker models download once on first start and are reused afterwards
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
