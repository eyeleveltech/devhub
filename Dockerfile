FROM node:24-bookworm-slim

WORKDIR /app

RUN npm install -g pnpm@11.21.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/package.json
COPY packages/design-tokens/package.json ./packages/design-tokens/package.json

RUN pnpm install --frozen-lockfile

COPY apps/web ./apps/web
COPY packages/design-tokens ./packages/design-tokens
COPY docs ./docs

RUN mkdir -p /app/apps/web/data && pnpm build

WORKDIR /app/apps/web

ENV NODE_ENV=production
EXPOSE 3100

CMD ["node", "./node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3100"]
