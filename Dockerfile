FROM oven/bun:1.4.5-alpine
WORKDIR /app
COPY package.json tsconfig.json ./
COPY src ./src
COPY handoff/public ./handoff/public
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
USER bun
EXPOSE 3000
CMD ["bun", "src/server/index.ts"]
