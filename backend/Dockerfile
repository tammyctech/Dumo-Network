FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends passwd tesseract-ocr \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN chmod +x start.sh \
    && mkdir -p uploads \
    && useradd --system --create-home --home-dir /home/dumo dumo \
    && chown -R dumo:dumo /app /home/dumo

USER dumo
EXPOSE 8000
CMD ["./start.sh"]
