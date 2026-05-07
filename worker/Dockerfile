# ── Stage 1: build ───────────────────────────────────────────────────────────
FROM python:3.12-slim AS build
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

# ── Stage 2: production ───────────────────────────────────────────────────────
FROM python:3.12-slim AS production
WORKDIR /app

# Create non-root user
RUN groupadd -g 1001 pygroup && useradd -u 1001 -g pygroup -s /bin/sh pyuser

# Copy installed packages from build stage
COPY --from=build /usr/local/lib/python3.12/site-packages /usr/local/lib/python3.12/site-packages
COPY --from=build /usr/local/bin /usr/local/bin

COPY --chown=pyuser:pygroup . .

USER pyuser

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD python -c "import redis, os; r=redis.Redis(host=os.getenv('REDIS_HOST','localhost')); r.ping()" || exit 1

CMD ["python", "-u", "worker.py"]
