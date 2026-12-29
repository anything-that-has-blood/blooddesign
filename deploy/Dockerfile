# Runs what tools/build.sh made, from the folder release/.
FROM debian:trixie-slim
LABEL org.opencontainers.image.source=https://github.com/anything-that-has-blood/blooddesign org.opencontainers.image.licenses=MIT
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates chromium curl fonts-noto-color-emoji && rm -rf /var/lib/apt/lists/*
RUN useradd --system --home-dir /app app
WORKDIR /app
COPY . .
ENV DATA=/app/data PAGE=/app/page
EXPOSE 8080
VOLUME /app/data
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 CMD curl -fsS "http://127.0.0.1:${PORT:-8080}/health" || exit 1
# Begins as root to hand the volume to the user `app`, and goes on as `app`: see start.sh.
CMD ["bash", "start.sh"]
