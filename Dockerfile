FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      libpq5 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && groupadd --system cmpt \
    && useradd --system --gid cmpt --home-dir /app cmpt

COPY . .
RUN mkdir -p /data/evidence \
    && chown -R cmpt:cmpt /app /data/evidence

ENV EVIDENCE_DIR=/data/evidence
EXPOSE 8080
USER cmpt
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
