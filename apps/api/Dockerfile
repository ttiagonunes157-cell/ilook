FROM node:22-bookworm-slim

WORKDIR /workspace/apps/api

# Shared is imported directly by the API through apps/api/tsconfig.json, so the Docker
# build context must be the repository root (not apps/api).
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY apps/api ./
COPY packages/shared /workspace/packages/shared

ENV NODE_ENV=staging
EXPOSE 3333
USER node

CMD ["npm", "start"]
