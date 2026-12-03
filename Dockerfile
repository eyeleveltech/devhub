FROM node:24-bookworm-slim

WORKDIR /app/dev-hub

RUN npm install -g pnpm@11.21.0

COPY design-tokens.json /app/design-tokens.json
COPY dev-hub/package.json dev-hub/pnpm-lock.yaml dev-hub/pnpm-workspace.yaml /app/dev-hub/

RUN pnpm install --frozen-lockfile

COPY dev-hub /app/dev-hub

RUN mkdir -p /app/dev-hub/data && pnpm build

ENV NODE_ENV=production
EXPOSE 3100

CMD ["node", "./node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3100"]
