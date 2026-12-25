# Build from the repository root (the build context copies the frontend/ folder;
# Vite serves runtime assets from frontend/public/, so no sibling assets/ folder is needed).
#   docker build -f frontend/Dockerfile -t undux-frontend .
# Firebase config is baked in at build time. With Compose, run:
#   docker compose --env-file frontend/.env.local up --build
# (nginx proxies /api to backend, so VITE_API_BASE_URL stays empty in this image.)

FROM node:22-alpine AS build

WORKDIR /src

COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN cd frontend && npm ci --no-audit --no-fund

COPY frontend ./frontend

ARG VITE_FIREBASE_API_KEY=
ARG VITE_FIREBASE_AUTH_DOMAIN=
ARG VITE_FIREBASE_PROJECT_ID=
ARG VITE_FIREBASE_STORAGE_BUCKET=
ARG VITE_FIREBASE_MESSAGING_SENDER_ID=
ARG VITE_FIREBASE_APP_ID=
ARG VITE_API_BASE_URL=

RUN cd frontend && npm run build

FROM nginx:1.27-alpine

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/frontend/dist /usr/share/nginx/html

EXPOSE 80
