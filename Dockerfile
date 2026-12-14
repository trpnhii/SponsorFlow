FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/ ./server/
COPY web/ ./web/
RUN mkdir -p /app/.sponsorflow-local && chown node:node /app/.sponsorflow-local
USER node
EXPOSE 5174
CMD ["node", "server/demo.mjs"]
