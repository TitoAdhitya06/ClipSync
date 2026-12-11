# ClipSync server

Single-process Bun server for ClipSync. Serves the static web app, WebSocket sync, and temporary file uploads on one port.

## Features

- Unified HTTP, static SPA, and WebSocket server via `Bun.serve`.
- In-memory room store capped at 50 entries with a 24-hour TTL.
- File uploads up to 50 MB stored temporarily on disk.
- Automatic cleanup of expired files on startup and every hour.
- Local network IPv4 and hostname discovery endpoint.

## Endpoints

- `GET /health`: Health check returning `OK`.
- `GET /ip`: Returns `{ ip, hostname }` for LAN sharing.
- `POST /upload`: Multipart form upload with `roomId` and `file`.
- `GET /files/:roomId/:filename`: Downloads an uploaded file.
- `WS /ws`: Real-time room messages (`join`, `paste`, `sync`, `history`, `file-shared`, `error`, plus `ping`/`pong`).

## Scripts

```bash
bun run start
bun run dev
bun test --isolate
```

## Environment variables

- `PORT`: Server port, default `3000`.
- `UPLOAD_DIR`: Temporary directory for file uploads, default `apps/server/uploads`.
- `PUBLIC_DIR`: Directory containing the generated static frontend, default `apps/web/.output/public`.
