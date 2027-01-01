# Multi-stage Dockerfile for TantraNMS (Frontend + Go Backend -> single minimal image)
FROM node:22-bookworm-slim AS frontend-builder
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM golang:1.24-bookworm AS backend-builder
ENV GOTOOLCHAIN=auto
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
COPY --from=frontend-builder /src/frontend/dist ./internal/web/dist
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/tantranms-server ./cmd/server

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates iputils-ping tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=backend-builder /out/tantranms-server /app/tantranms-server
EXPOSE 8081 80 162/udp 514/udp
ENV PORT=8081
ENTRYPOINT ["/app/tantranms-server"]
