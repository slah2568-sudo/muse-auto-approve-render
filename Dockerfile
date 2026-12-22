FROM node:20-slim

# sodium-native 네이티브 빌드용 최소 패키지 + upstream 소스 fetch 도구
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# caichengle666/muse-auto-approve 고정 커밋 소스를 빌드 시점에 가져온다.
# 자격증명은 이미지에 넣지 않는다. Render 환경변수로만 주입한다.
ARG UPSTREAM_COMMIT=7759d387dd9c081017e53fb9b2b4d4ed81ab4a22
RUN curl -fsSL "https://github.com/caichengle666/muse-auto-approve/archive/${UPSTREAM_COMMIT}.tar.gz" \
 | tar -xz --strip-components=1 \
 && npm ci --omit=dev

COPY server.cjs ./server.cjs

ENV NODE_ENV=production \
    MUSE_DATA_DIR=/app/data \
    MUSE_LOG_DIR=/app/logs
RUN mkdir -p /app/data /app/logs && chown -R node:node /app
USER node

CMD ["node", "server.cjs"]
