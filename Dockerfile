FROM node:22-bookworm-slim AS frontend
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/src/ ./src/
COPY database/schema.sql /app/database/schema.sql
COPY --from=frontend /app/client/dist /app/client/dist
ENV NODE_ENV=production TZ=Asia/Ho_Chi_Minh
USER node
CMD ["node", "src/index.js"]
