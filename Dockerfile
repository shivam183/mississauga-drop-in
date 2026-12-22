# The site as one small server, to run on any machine with Docker. See deploy/README.md.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The commit, so a page left open across an update (or a switch to the backup) reloads.
ARG COMMIT=local
ENV SELF_HOSTED=1 NEXT_TELEMETRY_DISABLED=1 NEXT_DEPLOYMENT_ID=$COMMIT
RUN npm run build

FROM node:22-alpine
WORKDIR /app
# SELF_HOSTED here too: pages are finished by the running server, and must match what the build made.
ENV NODE_ENV=production SELF_HOSTED=1 NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Last, so only these change when just the commit does.
ARG COMMIT=local
LABEL org.opencontainers.image.source=https://github.com/shivam183/mississauga-drop-in \
  org.opencontainers.image.revision=$COMMIT
USER node
EXPOSE 3000
# A static route: is the server up, not is the City's site up.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO /dev/null http://127.0.0.1:3000/api/centres || exit 1
CMD ["node", "server.js"]
