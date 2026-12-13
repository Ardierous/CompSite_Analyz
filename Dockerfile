# syntax=docker/dockerfile:1
# BuildKit: кэш apt/pip/playwright между сборками сильно ускоряет повторные билды.

FROM python:3.11-slim

LABEL maintainer="Company Analyzer"
LABEL description="Flask приложение для анализа компаний с использованием CrewAI"
LABEL version="1.0"

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    DEBIAN_FRONTEND=noninteractive \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    FLASK_APP=main.py \
    FLASK_ENV=production \
    FLASK_HOST=0.0.0.0 \
    FLASK_PORT=5000 \
    FLASK_DEBUG=False \
    PLAYWRIGHT_BROWSERS_PATH=/app/playwright-browsers

# Pandoc + LibreOffice (+ базовые сертификаты)
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        pandoc \
        libreoffice-writer-nogui \
        fonts-dejavu-core \
    && pandoc --version \
    && (soffice --version || libreoffice --version)

RUN groupadd -r appuser && \
    useradd -r -g appuser -m -d /home/appuser appuser && \
    mkdir -p /home/appuser && \
    chown -R appuser:appuser /home/appuser

WORKDIR /app

COPY requirements.txt .

# Python-зависимости (кэш pip между сборками)
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --upgrade pip && \
    pip install -r requirements.txt && \
    pip install --force-reinstall "numpy<2.0" && \
    python -c "import numpy, crewai; from crewai import Agent, Task, Crew, Process; print('deps ok')"

# Системные deps Playwright + Chromium.
# Браузеры ставятся в кэш BuildKit, затем копируются в слой образа —
# при повторной сборке скачивание почти не повторяется.
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    --mount=type=cache,target=/root/.cache/ms-playwright \
    mkdir -p /app/playwright-browsers /root/.cache/ms-playwright \
    && playwright install-deps chromium \
    && i=1 \
    && until PLAYWRIGHT_BROWSERS_PATH=/root/.cache/ms-playwright playwright install chromium; do \
         i=$((i + 1)); \
         if [ "$i" -gt 10 ]; then \
           echo "ERROR: не удалось скачать Chromium после 10 попыток"; \
           exit 1; \
         fi; \
         delay=$((i * 20)); \
         echo "Попытка $i/10 не удалась, повтор через ${delay}с..."; \
         sleep "$delay"; \
       done \
    && cp -a /root/.cache/ms-playwright/. /app/playwright-browsers/ \
    && chown -R appuser:appuser /app/playwright-browsers

# Код приложения — отдельный слой: правки кода не сбрасывают тяжёлые слои выше
COPY main.py Agents_crew.py logger.py cost_tracker.py check_crewai.py ./
COPY templates/ ./templates/
COPY static/ ./static/

RUN mkdir -p /app/logs && chown -R appuser:appuser /app

USER appuser

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD python -c "import requests; requests.get('http://localhost:5000/', timeout=5)" || exit 1

CMD ["python", "main.py"]
