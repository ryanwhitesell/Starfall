FROM python:3.13-slim AS build
WORKDIR /game
COPY build.py .
COPY data data
COPY src src
RUN python build.py

FROM node:24-bookworm-slim
WORKDIR /game
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --from=build /game/dist dist
COPY server.cjs admin.cjs log.cjs ./
RUN mkdir /config && chown node:node /config
ENV STARFALL_CONFIG=/config/server.yaml
USER node
ENV HOST=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["node", "server.cjs"]
