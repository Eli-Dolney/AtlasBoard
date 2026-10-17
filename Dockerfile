FROM node:22-bookworm-slim@sha256:83f487e0a63425e5b4d146fb5e5be574bcbe1b7b843d3ebafdd95eaf7767a7e5 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run check:server

FROM node:22-bookworm-slim@sha256:83f487e0a63425e5b4d146fb5e5be574bcbe1b7b843d3ebafdd95eaf7767a7e5
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package*.json ./
# tsx runs the TypeScript server; development tools are excluded from this image.
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/src/features/shared/boardModel.ts ./src/features/shared/boardModel.ts
USER node
EXPOSE 8080
CMD ["node", "--import", "tsx", "server/index.ts"]
