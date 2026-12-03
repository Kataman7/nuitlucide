# Image de production : dépendances de prod seulement, utilisateur non-root.
FROM node:24-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY www ./www
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
