FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-venv libglib2.0-0 \
    tesseract-ocr tesseract-ocr-eng tesseract-ocr-ara \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r requirements.txt
COPY . .

ENV PYTHON_EXECUTABLE=/opt/venv/bin/python
CMD ["sh", "-c", "$PYTHON_EXECUTABLE services/intelligence/server.py 8000 & exec node apps/api/src/server.js"]
