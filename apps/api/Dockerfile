FROM node:22-bookworm-slim

# Normaliza vídeos da loja em MP4, sem expor a mídia original ao cliente.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace/apps/api

# Shared is imported directly by the API through apps/api/tsconfig.json, so the Docker
# build context must be the repository root (not apps/api).
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY apps/api/tsconfig.json ./
COPY apps/api/src ./src
COPY packages/shared/package.json /workspace/packages/shared/package.json
COPY packages/shared/src /workspace/packages/shared/src

ENV NODE_ENV=staging
EXPOSE 3333
USER node

CMD ["npm", "start"]
