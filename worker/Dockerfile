# PROD4ME worker image with pinned YouTube import tools.
# Railway: set the prod4me-worker service's builder to Dockerfile and path
# worker/Dockerfile. Keep YTDLP_VERSION in sync with DEPLOY.md and the smoke
# script test before rolling it out.
FROM node:26.15.0-bookworm-slim AS base

ARG YTDLP_VERSION=2026.12.12
ARG BGUTIL_VERSION=2.0.2

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg unzip \
    && rm -rf /var/lib/apt/lists/*

# Standalone yt-dlp binary: pinned; update only after running the smoke test.
RUN curl -fsSL -o /usr/local/bin/yt-dlp \
      "https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp_linux" \
    && chmod +x /usr/local/bin/yt-dlp \
    && /usr/local/bin/yt-dlp --version

# bgutil PO-token provider plugin (the provider HTTP service is the Railway
# service named bgutil-ytdlp-pot-provider; worker talks to its private URL).
RUN mkdir -p /opt/yt-dlp-plugins \
    && curl -fsSL -o /opt/yt-dlp-plugins/bgutil.zip \
      "https://github.com/Brainicism/bgutil-ytdlp-pot-provider/releases/download/${BGUTIL_VERSION}/bgutil-ytdlp-pot-provider.zip" \
    && test -s /opt/yt-dlp-plugins/bgutil.zip

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g pnpm@12.16.1 \
    && pnpm install --frozen-lockfile
COPY . .

ENV NODE_ENV=production
ENV YTDLP_PATH=/usr/local/bin/yt-dlp
ENV FFMPEG_PATH=/usr/bin/ffmpeg
ENV FFPROBE_PATH=/usr/bin/ffprobe
ENV YTDLP_PLUGIN_DIRS=/opt/yt-dlp-plugins

CMD ["node_modules/.bin/tsx", "worker/index.ts"]
