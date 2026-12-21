# Build from the repository root:  docker build -f services/ai/Dockerfile -t desloop-ai .
FROM python:3.12-slim
WORKDIR /app
COPY services/ai/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY services/ai/app app
RUN useradd -m appuser
USER appuser
ENV PORT=8000 AI_HOST=0.0.0.0
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host ${AI_HOST} --port ${PORT}"]
