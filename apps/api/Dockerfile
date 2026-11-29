FROM node:22-bookworm-slim AS build
WORKDIR /app/apps/api
# Context build ở gốc repo để dùng hàm tính ETA dùng chung trong packages/types.
COPY packages/types/package.json packages/types/tsconfig.json /app/packages/types/
COPY packages/types/src /app/packages/types/src
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --workspaces=false
RUN ./node_modules/.bin/tsc -p /app/packages/types/tsconfig.json
COPY apps/api/tsconfig.json ./
COPY apps/api/src ./src
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app/apps/api
COPY --from=build /app/packages/types/package.json /app/packages/types/
COPY --from=build /app/packages/types/dist /app/packages/types/dist
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --omit=dev --workspaces=false && npm cache clean --force
COPY --from=build /app/apps/api/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
